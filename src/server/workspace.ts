import { readFile, readdir, realpath } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { findProject, indexSource, resolveSymbol, SourceSymbol, Token, tokens } from '../core';
import { builtins, keywords, types } from '../language';
export interface SourceUnit {
    document: TextDocument;
    symbols: SourceSymbol[];
    tokens: Token[];
}
export interface Declaration {
    uri: string;
    symbol: SourceSymbol;
}
export interface Occurrence {
    uri: string;
    start: number;
    end: number;
}
export interface RenameEdit extends Occurrence {
    newText: string;
}
interface Import {
    module: string;
    names: Token[];
}
export function sourceImports(input: Token[]): Import[] {
    const result: Import[] = [];
    for (let cursor = 0; cursor < input.length; cursor++) {
        if (input[cursor].text !== 'use')
            continue;
        let end = cursor + 1;
        while (end < input.length && ![';', ':'].includes(input[end].text))
            end++;
        const module = input.slice(cursor + 1, end).map(token => token.text).join('');
        const names: Token[] = [];
        if (input[end]?.text === ':') {
            for (end++; end < input.length && input[end].text !== ';'; end++) {
                if (/^[A-Za-z_]\w*$/.test(input[end].text))
                    names.push(input[end]);
            }
        }
        result.push({ module, names });
        cursor = end;
    }
    return result;
}
function sameDeclaration(left: Declaration | undefined, right: Declaration): boolean {
    return left?.uri === right.uri && left.symbol.start === right.symbol.start;
}
export class SourceWorkspace {
    private readonly openDocuments = new Map<string, SourceUnit>();
    open(uri: string, text: string, version: number): void {
        this.openDocuments.set(uri, this.unit(TextDocument.create(uri, 'adamantium', version, text)));
    }
    version(uri: string): number | undefined { return this.openDocuments.get(uri)?.document.version; }
    close(uri: string): void { this.openDocuments.delete(uri); }
    private unit(document: TextDocument): SourceUnit {
        return { document, symbols: indexSource(document.getText()), tokens: tokens(document.getText()) };
    }
    async read(uri: string): Promise<SourceUnit> {
        const open = this.openDocuments.get(uri);
        if (open)
            return open;
        return this.unit(TextDocument.create(uri, 'adamantium', 0, await readFile(fileURLToPath(uri), 'utf8')));
    }
    async files(uri: string): Promise<string[]> {
        const root = await findProject(fileURLToPath(uri));
        if (!root)
            return [uri];
        const files: string[] = [];
        const visit = async (directory: string): Promise<void> => {
            for (const entry of await readdir(directory, { withFileTypes: true })) {
                const file = path.join(directory, entry.name);
                if (entry.isDirectory())
                    await visit(file);
                else if (entry.isFile() && entry.name.endsWith('.ad'))
                    files.push(pathToFileURL(file).href);
                if (files.length > 10000)
                    throw new Error('Project exceeds the 10,000-source-file navigation limit.');
            }
        };
        await visit(path.join(root, 'code'));
        for (const opened of this.openDocuments.keys()) {
            const file = fileURLToPath(opened);
            if (file.startsWith(path.join(root, 'code') + path.sep) && !files.includes(opened))
                files.push(opened);
        }
        return files;
    }
    async moduleUri(uri: string, module: string): Promise<string | undefined> {
        if (!/^[A-Za-z_]\w*(?:\/[A-Za-z_]\w*)*$/.test(module))
            return undefined;
        const root = await findProject(fileURLToPath(uri));
        if (!root)
            return undefined;
        const code = path.join(await realpath(root), 'code');
        const candidate = path.join(code, module + '.ad');
        try {
            const canonical = await realpath(candidate);
            if (!canonical.startsWith(code + path.sep))
                return undefined;
            return pathToFileURL(candidate).href;
        }
        catch {
            return undefined;
        }
    }
    private async exported(uri: string, module: string, name: string): Promise<Declaration | undefined> {
        const target = await this.moduleUri(uri, module);
        if (!target)
            return undefined;
        let source: SourceUnit;
        try {
            source = await this.read(target);
        }
        catch {
            return undefined;
        }
        const symbol = source.symbols.find(symbol => symbol.name === name && symbol.exported && symbol.scopeStart === 0);
        return symbol ? { uri: target, symbol } : undefined;
    }
    async definition(uri: string, offset: number, unit?: SourceUnit): Promise<Declaration | undefined> {
        const source = unit ?? await this.read(uri);
        const index = source.tokens.findIndex(token => /^[A-Za-z_]\w*$/.test(token.text) && token.start <= offset && token.end >= offset);
        if (index < 0)
            return undefined;
        const token = source.tokens[index];
        let statementStart = index;
        while (statementStart > 0 && ![';', '{', '}'].includes(source.tokens[statementStart - 1].text))
            statementStart--;
        const statementKeyword = source.tokens[statementStart]?.text;
        if (['pack', 'mod'].includes(statementKeyword))
            return undefined;
        if (statementKeyword === 'use' && !source.tokens.slice(statementStart, index).some(token => token.text === ':'))
            return undefined;
        if (!/^[A-Za-z_]\w*$/.test(token.text))
            return undefined;
        const declared = source.symbols.find(symbol => symbol.start === token.start);
        if (declared && declared.kind !== 'module')
            return { uri, symbol: declared };
        if (source.tokens[index - 1]?.text === '.')
            return undefined;
        // Class constructor keyword arguments are field names, not local bindings.
        if (['(', ','].includes(source.tokens[index - 1]?.text) && source.tokens[index + 1]?.text === '=')
            return undefined;
        for (const imported of sourceImports(source.tokens)) {
            if (imported.names.some(name => name.start === token.start))
                return this.exported(uri, imported.module, token.text);
        }
        if (source.tokens[index - 1]?.text === ':') {
            let start = index - 2;
            while (start > 0 && (source.tokens[start - 1].text === '/' || source.tokens[start].text === '/'))
                start--;
            const module = source.tokens.slice(start, index - 1).map(token => token.text).join('');
            const qualified = source.symbols.some(symbol => symbol.kind === 'module' && symbol.name === module) ? await this.exported(uri, module, token.text) : undefined;
            if (qualified)
                return qualified;
        }
        const symbol = resolveSymbol(source.symbols, token.text, offset);
        if (symbol && symbol.kind !== 'module')
            return { uri, symbol };
        for (const imported of sourceImports(source.tokens)) {
            if (imported.names.some(name => name.text === token.text))
                return this.exported(uri, imported.module, token.text);
        }
        return undefined;
    }
    async references(uri: string, offset: number, includeDeclaration: boolean): Promise<Occurrence[]> {
        const target = await this.definition(uri, offset);
        if (!target)
            return [];
        const files = target.symbol.scopeStart === 0 && target.symbol.exported ? await this.files(uri) : [target.uri];
        const references: Occurrence[] = [];
        for (const file of files) {
            const source = await this.read(file);
            for (const token of source.tokens) {
                if (token.text !== target.symbol.name)
                    continue;
                if (!includeDeclaration && file === target.uri && token.start === target.symbol.start)
                    continue;
                if (sameDeclaration(await this.definition(file, token.start, source), target))
                    references.push({ uri: file, start: token.start, end: token.end });
            }
        }
        return references;
    }
    async rename(uri: string, offset: number, newName: string): Promise<RenameEdit[]> {
        if (!/^[A-Za-z_]\w*$/.test(newName) || [...keywords, ...types, 'true', 'false', ...Object.keys(builtins)].includes(newName))
            throw new Error('New name must be an unreserved Adamantium identifier.');
        const target = await this.definition(uri, offset);
        if (!target || target.symbol.kind === 'module')
            throw new Error('No supported source declaration at this position.');
        if (target.symbol.kind === 'function' && target.symbol.name === 'main' && target.symbol.scopeStart === 0)
            throw new Error('The compiler entry point main cannot be renamed.');
        if (target.symbol.kind === 'function' && target.symbol.scopeStart > 0)
            throw new Error('Method renaming requires member type resolution and is not supported.');
        const references = await this.references(uri, offset, true);
        for (const reference of references) {
            const source = await this.read(reference.uri);
            const conflict = resolveSymbol(source.symbols, newName, reference.start);
            if (conflict && !sameDeclaration({ uri: reference.uri, symbol: conflict }, target))
                throw new Error(`Rename conflicts with or captures '${newName}'.`);
            if (sourceImports(source.tokens).some(imported => imported.names.some(token => token.text === newName)))
                throw new Error(`Rename conflicts with imported '${newName}'.`);
        }
        const defining = await this.read(target.uri);
        if (defining.symbols.some(symbol => symbol.name === newName && symbol.start !== target.symbol.start && symbol.scopeStart <= target.symbol.scopeEnd && symbol.scopeEnd >= target.symbol.scopeStart))
            throw new Error(`Rename conflicts with '${newName}' in an overlapping scope.`);
        return references.map(reference => ({ ...reference, newText: newName }));
    }
}
