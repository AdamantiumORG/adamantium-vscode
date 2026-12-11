import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import { CompletionItem, CompletionItemKind, DocumentSymbol, Hover, Location, Position, Range, SymbolKind } from 'vscode-languageserver/node';
import { SourceWorkspace, sourceImports } from './workspace';
import { resolveSymbol, SourceSymbol, findProject } from '../core';
import { builtins, documentation, keywords, modules, types } from '../language';
import standardLibrary from '../stdlib.json';
import { completionContext } from '../providers/context';
const symbolKinds: Record<SourceSymbol['kind'], SymbolKind> = { function: SymbolKind.Function, variable: SymbolKind.Variable, parameter: SymbolKind.Variable, class: SymbolKind.Class, enum: SymbolKind.Enum, trait: SymbolKind.Interface, type: SymbolKind.TypeParameter, module: SymbolKind.Module };
const completionKinds: Record<SourceSymbol['kind'], CompletionItemKind> = { function: CompletionItemKind.Function, variable: CompletionItemKind.Variable, parameter: CompletionItemKind.Variable, class: CompletionItemKind.Class, enum: CompletionItemKind.Enum, trait: CompletionItemKind.Interface, type: CompletionItemKind.TypeParameter, module: CompletionItemKind.Module };
export function inTrivia(source: string, offset: number): boolean {
    const pattern = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*(?:"|$)/g;
    for (const match of source.matchAll(pattern)) {
        if (match.index < offset && match.index + match[0].length >= offset) {
            const closed = match[0].endsWith('*/') || (match[0].startsWith('"') && match[0].endsWith('"') && match[0].length > 1);
            return offset < match.index + match[0].length || !closed;
        }
    }
    return false;
}
export class LanguageFeatures {
    constructor(readonly workspace: SourceWorkspace) { }
    async location(uri: string, start: number, end: number): Promise<Location> {
        const { document } = await this.workspace.read(uri);
        return Location.create(uri, Range.create(document.positionAt(start), document.positionAt(end)));
    }
    async completion(uri: string, position: Position): Promise<CompletionItem[]> {
        const { document, symbols, tokens } = await this.workspace.read(uri);
        const offset = document.offsetAt(position), text = document.getText();
        if (inTrivia(text, offset))
            return [];
        const prefix = document.getText(Range.create(Position.create(position.line, 0), position));
        const context = completionContext(prefix);
        const range = Range.create(Position.create(position.line, position.character - context.prefix.length), position);
        const item = (label: string, kind: CompletionItemKind, detail?: string): CompletionItem => ({ label, kind, detail: detail ?? documentation[label], textEdit: { range, newText: label } });
        if (context.kind === 'module') {
            const local = (await this.workspace.files(uri)).map(file => fileURLToPath(file));
            // All project source files live under code/; module paths use forward slashes.
            const root = await findProject(fileURLToPath(uri));
            const names = root ? local.map(file => path.relative(path.join(root, 'code'), file).replace(/\\/g, '/').replace(/\.ad$/, '')) : [];
            return [...new Set([...modules, ...names])].map(name => item(name, CompletionItemKind.Module));
        }
        if (context.kind === 'import') {
            const standard = Object.entries(standardLibrary).find(([name]) => name === context.module)?.[1];
            if (standard)
                return standard.map(symbol => item(symbol.name, symbol.kind === 'class' ? CompletionItemKind.Class : CompletionItemKind.Function, symbol.detail));
            const target = await this.workspace.moduleUri(uri, context.module);
            if (!target)
                return [];
            try {
                return (await this.workspace.read(target)).symbols.filter(symbol => symbol.exported && symbol.scopeStart === 0).map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail));
            }
            catch {
                return [];
            }
        }
        if (context.kind === 'member')
            return Object.entries(builtins).filter(([name]) => name.startsWith(context.prefix.split('.')[0] + '.')).map(([name, detail]) => item(name, CompletionItemKind.Function, detail));
        const local = symbols.filter(symbol => resolveSymbol(symbols, symbol.name, offset) === symbol);
        if (context.kind === 'type')
            return [...types.map(name => item(name, CompletionItemKind.TypeParameter)), ...local.filter(symbol => ['class', 'enum', 'trait', 'type'].includes(symbol.kind)).map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail))];
        const result = [...keywords.filter(name => !builtins[name]).map(name => item(name, CompletionItemKind.Keyword)), ...types.map(name => item(name, CompletionItemKind.TypeParameter)), ...['true', 'false'].map(name => item(name, CompletionItemKind.Constant)), ...Object.entries(builtins).map(([name, detail]) => item(name, CompletionItemKind.Function, detail)), ...local.map(symbol => item(symbol.name, completionKinds[symbol.kind], symbol.detail))];
        const imported: CompletionItem[] = [];
        for (const entry of sourceImports(tokens)) {
            const standard = Object.entries(standardLibrary).find(([name])=>name===entry.module)?.[1];
            if(standard){for(const name of entry.names){const symbol=standard.find(symbol=>symbol.name===name.text);if(symbol)imported.push(item(symbol.name,symbol.kind==='class'?CompletionItemKind.Class:CompletionItemKind.Function,symbol.detail));}continue;}
            const target = await this.workspace.moduleUri(uri,entry.module);
            if(!target)continue;
            const declarations=(await this.workspace.read(target)).symbols;
            for(const name of entry.names){const symbol=declarations.find(symbol=>symbol.exported&&symbol.scopeStart===0&&symbol.name===name.text);if(symbol)imported.push(item(symbol.name,completionKinds[symbol.kind],symbol.detail));}
        }
        return [...new Map([...result,...imported,...local.map(symbol=>item(symbol.name,completionKinds[symbol.kind],symbol.detail))].map(item=>[item.label,item])).values()];
    }
    async hover(uri: string, position: Position): Promise<Hover | null> {
        const source = await this.workspace.read(uri), offset = source.document.offsetAt(position);
        if (inTrivia(source.document.getText(), offset))
            return null;
        const token = source.tokens.find(token => /^[A-Za-z_]\w*$/.test(token.text) && token.start <= offset && token.end >= offset);
        if (!token)
            return null;
        const target = await this.workspace.definition(uri, token.start, source);
        const index = source.tokens.indexOf(token);
        const previous = source.tokens[index - 2];
        const builtin = source.tokens[index - 1]?.text === '.' && previous ? `${previous.text}.${token.text}` : token.text;
        let standardDetail: string | undefined;
        for(const entry of sourceImports(source.tokens)){
            if(!entry.names.some(name=>name.text===token.text))continue;
            standardDetail=Object.entries(standardLibrary).find(([name])=>name===entry.module)?.[1].find(symbol=>symbol.name===token.text)?.detail;
        }
        const detail = target?.symbol.detail ?? standardDetail ?? documentation[builtin];
        return detail ? { contents: { kind: 'markdown', value: '```adamantium\n' + detail + '\n```' }, range: Range.create(source.document.positionAt(token.start), source.document.positionAt(token.end)) } : null;
    }
    async definition(uri: string, position: Position): Promise<Location | null> {
        const source = await this.workspace.read(uri), offset = source.document.offsetAt(position);
        const line = source.document.getText(Range.create(Position.create(position.line, 0), Position.create(position.line + 1, 0)));
        const module = /\b(?:pack|use)\s+([\w/]+)/.exec(line);
        if (module && position.character >= module.index && position.character <= module.index + module[0].length) {
            const target = await this.workspace.moduleUri(uri, module[1]);
            if (target) {
                try {
                    await this.workspace.read(target);
                    return Location.create(target, Range.create(0, 0, 0, 0));
                }
                catch {
                    return null;
                }
            }
        }
        const target = await this.workspace.definition(uri, offset, source);
        return target ? this.location(target.uri, target.symbol.start, target.symbol.start + target.symbol.name.length) : null;
    }
    async symbols(uri: string): Promise<DocumentSymbol[]> {
        const { document, symbols } = await this.workspace.read(uri);
        return symbols.filter(symbol => symbol.kind !== 'parameter').map(symbol => ({ name: symbol.name, detail: symbol.detail, kind: symbolKinds[symbol.kind], range: Range.create(document.positionAt(symbol.start), document.positionAt(symbol.end)), selectionRange: Range.create(document.positionAt(symbol.start), document.positionAt(symbol.start + symbol.name.length)) }));
    }
}
