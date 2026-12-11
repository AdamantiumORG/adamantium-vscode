import { createConnection, ProposedFeatures, TextDocuments, TextDocumentSyncKind, ResponseError, ErrorCodes, TextEdit, Range, CancellationToken } from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { SourceWorkspace } from './workspace';
import { LanguageFeatures } from './features';
import { CompilerService, ServerSettings } from './compiler';
import { formatDocument } from '../compiler/formatting';
import { Action } from '../core';

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
const workspace = new SourceWorkspace();
const features = new LanguageFeatures(workspace);
let trusted = false;
let bridge = false;
let configurations = false;
let initial: ServerSettings = {};

async function settings(uri: string): Promise<ServerSettings> {
    const configured = configurations ? await connection.workspace.getConfiguration({ scopeUri: uri, section: 'adamantium' }) : {};
    return { enableDiagnostics: true, enableCompletion: true, enableHover: true, ...initial, ...configured };
}
async function compiler(uri: string): Promise<string> {
    if (!trusted) throw new Error('Trust this workspace to execute the Adamantium compiler.');
    return bridge ? connection.sendRequest<string>('adamantium/compilerPath', { uri }) : (await settings(uri)).compilerPath || 'adamantium';
}
function cancellable<T>(token: CancellationToken, action: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const subscription = token.onCancellationRequested(() => controller.abort());
    if (token.isCancellationRequested) controller.abort();
    return action(controller.signal).finally(() => subscription.dispose());
}
const compilerService = new CompilerService(workspace, compiler, settings,
    (uri, diagnostics) => { void connection.sendDiagnostics({ uri, diagnostics }); },
    message => connection.console.error(message));
function logError(error: unknown): void { connection.console.error(String(error)); }
function checkOpenDocuments(): void {
    for (const document of documents.all()) void compilerService.opened(document.uri).catch(logError);
}
connection.onInitialize(params => {
    const options = params.initializationOptions as {
        allowCompilerExecution?: boolean;
        clientCompilerBridge?: boolean;
        compilerPath?: string;
        settings?: ServerSettings;
    } | undefined;
    trusted = options?.allowCompilerExecution === true;
    bridge = options?.clientCompilerBridge === true;
    initial = { ...options?.settings, ...(options?.compilerPath ? { compilerPath: options.compilerPath } : {}) };
    configurations = params.capabilities.workspace?.configuration === true;
    return {
        capabilities: {
            textDocumentSync: { openClose: true, change: TextDocumentSyncKind.Full, save: { includeText: true } },
            completionProvider: { triggerCharacters: ['.', ':', '/', '['] },
            hoverProvider: true,
            definitionProvider: true,
            referencesProvider: true,
            renameProvider: { prepareProvider: true },
            documentSymbolProvider: true,
            documentFormattingProvider: true
        },
        serverInfo: { name: 'Adamantium Language Server', version: '0.2.0' }
    };
});
connection.onCompletion(async params => (await settings(params.textDocument.uri)).enableCompletion ? features.completion(params.textDocument.uri, params.position) : []);
connection.onHover(async params => (await settings(params.textDocument.uri)).enableHover ? features.hover(params.textDocument.uri, params.position) : null);
connection.onDefinition(params => features.definition(params.textDocument.uri, params.position));
connection.onDocumentSymbol(params => features.symbols(params.textDocument.uri));
connection.onReferences(async params => {
    const source = await workspace.read(params.textDocument.uri);
    const refs = await workspace.references(params.textDocument.uri, source.document.offsetAt(params.position), params.context.includeDeclaration);
    return Promise.all(refs.map(ref => features.location(ref.uri, ref.start, ref.end)));
});
connection.onPrepareRename(async params => {
    const source = await workspace.read(params.textDocument.uri);
    const offset = source.document.offsetAt(params.position);
    const target = await workspace.definition(params.textDocument.uri, offset);
    if (target?.symbol.kind === 'function' && (target.symbol.name === 'main' || target.symbol.scopeStart > 0)) return null;
    const token = source.tokens.find(token => /^[A-Za-z_]\w*$/.test(token.text) && token.start <= offset && token.end >= offset);
    return target && token ? { range: Range.create(source.document.positionAt(token.start), source.document.positionAt(token.end)), placeholder: token.text } : null;
});
connection.onRenameRequest(async params => {
    try {
        const source = await workspace.read(params.textDocument.uri);
        const edits = await workspace.rename(params.textDocument.uri, source.document.offsetAt(params.position), params.newName);
        const changes = new Map<string, TextEdit[]>();
        for (const edit of edits) {
            const location = await features.location(edit.uri, edit.start, edit.end);
            const entries = changes.get(edit.uri) ?? [];
            entries.push({ range: location.range, newText: edit.newText });
            changes.set(edit.uri, entries);
        }
        return { documentChanges: [...changes].map(([uri, edits]) => ({ textDocument: { uri, version: documents.get(uri)?.version ?? null }, edits })) };
    } catch (error) {
        throw new ResponseError(ErrorCodes.InvalidParams, error instanceof Error ? error.message : String(error));
    }
});
connection.onDocumentFormatting((params, token) => cancellable(token, async signal => {
    const source = await workspace.read(params.textDocument.uri);
    const formatted = await formatDocument(await compiler(params.textDocument.uri), source.document.getText(), signal);
    if (documents.get(params.textDocument.uri)?.version !== source.document.version) return [];
    return [TextEdit.replace(Range.create(source.document.positionAt(0), source.document.positionAt(source.document.getText().length)), formatted)];
}));
connection.onRequest('adamantium/execute', (params: { uri: string; action: Action; mode?: string }, token) => {
    if (!['check', 'build', 'buildRelease', 'formatProject'].includes(params.action)) throw new ResponseError(ErrorCodes.InvalidParams, 'Unsupported compiler action.');
    return cancellable(token, signal => compilerService.run(params.uri, params.action, params.mode, signal));
});
connection.onNotification('adamantium/trust', (value: boolean) => { trusted = value; checkOpenDocuments(); });
connection.onDidChangeWatchedFiles(checkOpenDocuments);
connection.onDidChangeConfiguration(() => { compilerService.dispose(); checkOpenDocuments(); });
documents.onDidOpen(event => {
    workspace.open(event.document.uri, event.document.getText(), event.document.version);
    void compilerService.opened(event.document.uri).catch(logError);
});
documents.onDidChangeContent(event => {
    if (workspace.version(event.document.uri) === event.document.version) return;
    workspace.open(event.document.uri, event.document.getText(), event.document.version);
    void compilerService.changed(event.document.uri, true).catch(logError);
});
documents.onDidSave(event => { void compilerService.changed(event.document.uri, false).catch(logError); });
documents.onDidClose(event => { workspace.close(event.document.uri); compilerService.close(event.document.uri); });
connection.onShutdown(() => compilerService.dispose());
documents.listen(connection);
connection.listen();
