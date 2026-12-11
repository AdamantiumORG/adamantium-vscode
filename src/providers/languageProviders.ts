import * as vscode from 'vscode';
import * as path from 'node:path';
import { findProject, indexSource, resolveSymbol, SourceSymbol } from '../core';
import { builtins, documentation, keywords, modules, types } from '../language';
import { configuration } from '../compiler/compilerManager';
import standardLibrary from '../stdlib.json';
import { completionContext } from './context';
const selector: vscode.DocumentSelector = { language: 'adamantium', scheme: 'file' };
const kinds: Record<SourceSymbol['kind'], vscode.SymbolKind> = { function: vscode.SymbolKind.Function, variable: vscode.SymbolKind.Variable, parameter: vscode.SymbolKind.Variable, class: vscode.SymbolKind.Class, enum: vscode.SymbolKind.Enum, trait: vscode.SymbolKind.Interface, type: vscode.SymbolKind.TypeParameter, module: vscode.SymbolKind.Module };
const completionKinds: Record<SourceSymbol['kind'], vscode.CompletionItemKind> = { function: vscode.CompletionItemKind.Function, variable: vscode.CompletionItemKind.Variable, parameter: vscode.CompletionItemKind.Variable, class: vscode.CompletionItemKind.Class, enum: vscode.CompletionItemKind.Enum, trait: vscode.CompletionItemKind.Interface, type: vscode.CompletionItemKind.TypeParameter, module: vscode.CompletionItemKind.Module };
class SourceIndex {
    private readonly cache = new Map<string, {
        version: number;
        symbols: SourceSymbol[];
    }>();
    get(document: vscode.TextDocument): SourceSymbol[] {
        const key = document.uri.toString();
        const cached = this.cache.get(key);
        if (cached?.version === document.version)
            return cached.symbols;
        const symbols = indexSource(document.getText());
        this.cache.set(key, { version: document.version, symbols });
        return symbols;
    }
    remove(document: vscode.TextDocument): void { this.cache.delete(document.uri.toString()); }
}
function wordAt(document: vscode.TextDocument, position: vscode.Position): {
    word: string;
    range: vscode.Range;
} | undefined {
    const range = document.getWordRangeAtPosition(position, /[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?/);
    return range ? { word: document.getText(range), range } : undefined;
}
function inCommentOrString(document: vscode.TextDocument, position: vscode.Position): boolean {
    const text = document.getText().slice(0, document.offsetAt(position));
    let state: 'code' | 'line' | 'block' | 'string' = 'code';
    for (let i = 0; i < text.length; i++) {
        const current = text[i], next = text[i + 1];
        if (state === 'line') {
            if (current === '\n')
                state = 'code';
        }
        else if (state === 'block') {
            if (current === '*' && next === '/') {
                state = 'code';
                i++;
            }
        }
        else if (state === 'string') {
            if (current === '\\')
                i++;
            else if (current === '"')
                state = 'code';
        }
        else if (current === '/' && next === '/') {
            state = 'line';
            i++;
        }
        else if (current === '/' && next === '*') {
            state = 'block';
            i++;
        }
        else if (current === '"')
            state = 'string';
    }
    return state !== 'code';
}
async function moduleFiles(document: vscode.TextDocument): Promise<{
    name: string;
    uri: vscode.Uri;
}[]> {
    const root = await findProject(document.uri.fsPath);
    if (!root)
        return [];
    const files = await vscode.workspace.findFiles(new vscode.RelativePattern(path.join(root, 'code'), '**/*.ad'), '**/target/**', 1000);
    return files.map(uri => ({ name: path.relative(path.join(root, 'code'), uri.fsPath).replace(/\\/g, '/').replace(/\.ad$/, ''), uri }));
}
export function registerLanguageProviders(context: vscode.ExtensionContext): void {
    const index = new SourceIndex();
    context.subscriptions.push(vscode.workspace.onDidCloseTextDocument(document => index.remove(document)));
    context.subscriptions.push(vscode.languages.registerCompletionItemProvider(selector, {
        async provideCompletionItems(document, position, token) {
            if (!configuration(document.uri).get('enableCompletion', true) || inCommentOrString(document, position))
                return [];
            const prefix = document.lineAt(position.line).text.slice(0, position.character);
            const scope = completionContext(prefix);
            const range = new vscode.Range(position.translate(0, -scope.prefix.length), position);
            const item = (label: string, kind: vscode.CompletionItemKind, detail?: string): vscode.CompletionItem => {
                const completion = new vscode.CompletionItem(label, kind);
                completion.range = range;
                completion.detail = detail ?? documentation[label];
                return completion;
            };
            if (scope.kind === 'module') {
                const local = await moduleFiles(document);
                if (token.isCancellationRequested)
                    return [];
                return [...new Set([...modules, ...local.map(module => module.name)])].map(name => item(name, vscode.CompletionItemKind.Module));
            }
            if (scope.kind === 'import') {
                const standard = Object.entries(standardLibrary).find(([name]) => name === scope.module)?.[1];
                if (standard)
                    return standard.map(symbol => item(symbol.name, symbol.kind === 'class' ? vscode.CompletionItemKind.Class : vscode.CompletionItemKind.Function, symbol.detail));
                const file = (await moduleFiles(document)).find(module => module.name === scope.module);
                if (!file || token.isCancellationRequested)
                    return [];
                const imported = await vscode.workspace.openTextDocument(file.uri);
                return index.get(imported).filter(symbol => symbol.exported)
                    .map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail));
            }
            const local = index.get(document).filter(symbol => resolveSymbol(index.get(document), symbol.name, document.offsetAt(position)) === symbol);
            if (scope.kind === 'type')
                return [...types.map(name => item(name, vscode.CompletionItemKind.TypeParameter)), ...local.filter(symbol => ['class', 'enum', 'trait', 'type'].includes(symbol.kind)).map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail))];
            if (scope.kind === 'member')
                return Object.entries(builtins).filter(([name]) => name.startsWith(scope.prefix.split('.')[0] + '.')).map(([name, detail]) => item(name, vscode.CompletionItemKind.Function, detail));
            return [...keywords.map(name => item(name, vscode.CompletionItemKind.Keyword)), ...types.map(name => item(name, vscode.CompletionItemKind.TypeParameter)), ...['true', 'false'].map(name => item(name, vscode.CompletionItemKind.Constant)), ...Object.entries(builtins).map(([name, detail]) => item(name, vscode.CompletionItemKind.Function, detail)), ...local.map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail))];
        }
    }, '.', ':', '/', '['));
    context.subscriptions.push(vscode.languages.registerHoverProvider(selector, {
        provideHover(document, position) {
            if (!configuration(document.uri).get('enableHover', true) || inCommentOrString(document, position))
                return undefined;
            const target = wordAt(document, position);
            if (!target)
                return undefined;
            const symbol = resolveSymbol(index.get(document), target.word, document.offsetAt(position));
            const content = symbol?.detail ?? documentation[target.word];
            if (!content)
                return undefined;
            const markdown = new vscode.MarkdownString();
            markdown.appendCodeblock(content, 'adamantium');
            return new vscode.Hover(markdown, target.range);
        }
    }));
    context.subscriptions.push(vscode.languages.registerDefinitionProvider(selector, {
        async provideDefinition(document, position) {
            if (inCommentOrString(document, position))
                return undefined;
            const target = wordAt(document, position);
            if (!target)
                return undefined;
            const prefix = document.lineAt(position.line).text;
            const module = /\b(?:pack|use)\s+([\w/]+)/.exec(prefix);
            if (module && position.character <= (module.index + module[0].length)) {
                const file = (await moduleFiles(document)).find(file => file.name === module[1]);
                return file ? new vscode.Location(file.uri, new vscode.Position(0, 0)) : undefined;
            }
            const symbol = resolveSymbol(index.get(document), target.word, document.offsetAt(position));
            return symbol ? new vscode.Location(document.uri, new vscode.Range(document.positionAt(symbol.start), document.positionAt(symbol.start + symbol.name.length))) : undefined;
        }
    }));
    context.subscriptions.push(vscode.languages.registerDocumentSymbolProvider(selector, {
        provideDocumentSymbols(document) {
            return index.get(document).filter(symbol => symbol.kind !== 'parameter').map(symbol => {
                const range = new vscode.Range(document.positionAt(symbol.start), document.positionAt(symbol.end));
                return new vscode.DocumentSymbol(symbol.name, symbol.detail, kinds[symbol.kind], range, new vscode.Range(range.start, document.positionAt(symbol.start + symbol.name.length)));
            });
        }
    }));
}
