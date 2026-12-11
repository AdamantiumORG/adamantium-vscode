import * as vscode from 'vscode';
import { LanguageClient, TransportKind } from 'vscode-languageclient/node';
import { CompilerCommands } from './compiler/commands';
import { locateCompiler } from './compiler/compilerManager';
import { execute, ProcessResult } from './compiler/process';
import { registerTests } from './testing/testController';
import { registerDebugging } from './debug/debugger';
export async function activate(context: vscode.ExtensionContext): Promise<void> {
    const diagnostics = vscode.languages.createDiagnosticCollection('adamantium');
    const server = context.asAbsolutePath('dist/server/main.js');
    const client = new LanguageClient('adamantium', 'Adamantium Language Server', { run: { module: server, transport: TransportKind.ipc }, debug: { module: server, transport: TransportKind.ipc } }, {
        documentSelector: [{ language: 'adamantium', scheme: 'file' }],
        initializationOptions: { allowCompilerExecution: vscode.workspace.isTrusted, clientCompilerBridge: true },
        synchronize: { configurationSection: 'adamantium', fileEvents: vscode.workspace.createFileSystemWatcher('**/*.ad') },
        middleware: { handleDiagnostics: (uri, items) => { diagnostics.set(uri, items); } }
    });
    client.onRequest('adamantium/compilerPath', ({ uri }: {
        uri: string;
    }) => locateCompiler(vscode.Uri.parse(uri)));
    context.subscriptions.push(diagnostics, client, vscode.workspace.onDidGrantWorkspaceTrust(() => { void client.sendNotification('adamantium/trust', true); }));
    await client.start();
    const commands = new CompilerCommands((uri, action, mode, token) => client.sendRequest<ProcessResult>('adamantium/execute', { uri, action, mode }, token));
    context.subscriptions.push(commands);
    for (const action of ['build', 'buildRelease', 'check', 'run', 'formatProject'] as const)
        context.subscriptions.push(vscode.commands.registerCommand(`adamantium.${action}`, () => commands.perform(action)));
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.selectCompiler', async () => {
        const selected = await vscode.window.showOpenDialog({ canSelectMany: false, canSelectFiles: true, canSelectFolders: false, openLabel: 'Select Adamantium Compiler' });
        if (selected?.[0]) {
            const configuration = vscode.workspace.getConfiguration('adamantium', vscode.window.activeTextEditor?.document.uri);
            const current = configuration.inspect<string>('compilerPath');
            const target = current?.workspaceFolderValue !== undefined ? vscode.ConfigurationTarget.WorkspaceFolder : current?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
            await configuration.update('compilerPath', selected[0].fsPath, target);
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.version', async () => {
        try {
            const compiler = await locateCompiler(vscode.window.activeTextEditor?.document.uri);
            const result = await execute(compiler, ['--version'], vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? context.extensionPath, 10000);
            if (result.code !== 0)
                throw new Error(result.stderr || `Compiler exited with ${result.code}.`);
            void vscode.window.showInformationMessage(result.stdout.trim());
        }
        catch (error) {
            void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
        }
    }));
    registerTests(context, commands.output);
    registerDebugging(context, commands.output);
}
