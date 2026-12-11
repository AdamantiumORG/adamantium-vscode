import stringWidth from 'string-width';
import { access } from 'node:fs/promises';
import * as path from 'node:path';
export type Action = 'build' | 'buildRelease' | 'check' | 'run' | 'formatProject';
export function commandArguments(action: Action, root: string, mode: string): string[] {
    const command = action === 'buildRelease' ? 'build' : action === 'formatProject' ? 'fmt' : action;
    const args = ['--no-color', command, root];
    if (action === 'buildRelease' || (action === 'build' && mode === 'release'))
        args.push('--release');
    if (action === 'run' && mode === 'release')
        args.push('-O2');
    return args;
}
export async function exists(file: string): Promise<boolean> {
    try {
        await access(file);
        return true;
    }
    catch {
        return false;
    }
}
export async function findProject(file: string): Promise<string | undefined> {
    let directory = path.dirname(file);
    while (true) {
        if (await exists(path.join(directory, 'settings.toml')) || await exists(path.join(directory, 'project.toml')))
            return directory;
        const parent = path.dirname(directory);
        if (parent === directory)
            return undefined;
        directory = parent;
    }
}
export interface CompilerDiagnostic {
    severity: 'error' | 'warning';
    code: string;
    message: string;
    file?: string;
    line: number;
    column: number;
    length: number;
}
export function parseDiagnostics(output: string): CompilerDiagnostic[] {
    const diagnostics: CompilerDiagnostic[] = [];
    const plain = output.replace(/\x1b\[[0-9;]*m/g, '');
    for (const block of plain.split(/(?=^(?:error|warning)\[)/m)) {
        const header = /^(error|warning)\[([^\]]+)\]: (.*)/.exec(block);
        if (!header)
            continue;
        const location = /^\s*--> (.*):(\d+):(\d+)\s*$/m.exec(block);
        const notes = block.split('\n').filter(line => /^\s*= /.test(line));
        diagnostics.push({ severity: header[1] as 'error' | 'warning', code: header[2],
            message: [header[3], ...notes].join('\n'), file: location?.[1],
            line: Math.max(0, Number(location?.[2] ?? 1) - 1), column: Math.max(0, Number(location?.[3] ?? 1) - 1),
            length: /\|\s*(\^+)/.exec(block)?.[1].length ?? 1 });
    }
    return diagnostics;
}
export interface Token {
    text: string;
    start: number;
    end: number;
}
export function tokens(source: string): Token[] {
    const pattern = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*(?:"|$)|[A-Za-z_][A-Za-z_0-9]*|\d+(?:_?\d)*|[^\s]/g;
    return [...source.matchAll(pattern)].filter(m => !m[0].startsWith('//') && !m[0].startsWith('/*') && !m[0].startsWith('"'))
        .map(m => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
}
export interface SourceSymbol {
    exported: boolean;
    name: string;
    kind: 'function' | 'variable' | 'parameter' | 'class' | 'enum' | 'trait' | 'type' | 'module';
    start: number;
    end: number;
    scopeStart: number;
    scopeEnd: number;
    detail: string;
}
export function indexSource(source: string): SourceSymbol[] {
    const input = tokens(source);
    const pairs = new Map<number, number>();
    const stack: number[] = [];
    input.forEach((token, index) => {
        if (token.text === '{')
            stack.push(index);
        if (token.text === '}') {
            const open = stack.pop();
            if (open !== undefined)
                pairs.set(open, index);
        }
    });
    const symbols: SourceSymbol[] = [];
    const enclosing = (offset: number): [
        number,
        number
    ] => {
        let scope: [
            number,
            number
        ] = [0, source.length];
        for (const [open, close] of pairs)
            if (input[open].start < offset && input[close].end >= offset && input[open].start >= scope[0])
                scope = [input[open].start, input[close].end];
        return scope;
    };
    const declarations: Record<string, SourceSymbol['kind']> = { fun: 'function', var: 'variable', variable: 'variable', class: 'class', enum: 'enum', trait: 'trait', define: 'type', pack: 'module', mod: 'module' };
    input.forEach((token, index) => {
        const kind = declarations[token.text];
        if (!kind)
            return;
        let next = index + 1;
        while (['static', 'stc', 'ch', 'changeable'].includes(input[next]?.text))
            next++;
        const name = input[next];
        if (!name || !/^[A-Za-z_]\w*$/.test(name.text))
            return;
        let body = next + 1;
        while (body < input.length && !['{', ';'].includes(input[body].text))
            body++;
        const close = pairs.get(body);
        const end = input[close ?? body]?.end ?? name.end;
        const scope = enclosing(token.start);
        symbols.push({ exported: input[index - 1]?.text === 'pub' || kind === 'trait' || kind === 'type', name: kind === 'module' ? source.slice(name.start, input[body]?.start ?? name.end).trim() : name.text, kind, start: name.start, end: kind === 'variable' ? name.end : end, scopeStart: scope[0], scopeEnd: scope[1], detail: source.slice(token.start, input[body]?.start ?? name.end).trim() });
        if (kind === 'function') {
            let parameters = next + 1;
            while (parameters < body && input[parameters].text !== '(')
                parameters++;
            for (let cursor = parameters + 1; cursor < body; cursor++) {
                const parameter = input[cursor];
                if (/^[A-Za-z_]\w*$/.test(parameter.text) && input[cursor + 1]?.text === ':') {
                    symbols.push({ exported: false, name: parameter.text, kind: 'parameter', start: parameter.start, end: parameter.end, scopeStart: token.start, scopeEnd: end, detail: source.slice(parameter.start, input[cursor + 2]?.end ?? parameter.end) });
                }
            }
        }
    });
    return symbols.sort((a, b) => a.start - b.start);
}
export function resolveSymbol(symbols: SourceSymbol[], name: string, offset: number): SourceSymbol | undefined {
    return symbols.filter(symbol => symbol.name === name && symbol.scopeStart <= offset && symbol.scopeEnd >= offset && (!['variable', 'parameter'].includes(symbol.kind) || symbol.start <= offset))
        .sort((a, b) => b.scopeStart - a.scopeStart || b.start - a.start)[0];
}
// Renderer::display expands tabs at four-column stops and measures terminal width.
export function displayColumnToUtf16(line: string, column: number): number {
    let width = 0;
    for (const { segment, index } of new Intl.Segmenter().segment(line)) {
        const next = width + (segment === '\t' ? 4 - width % 4 : stringWidth(segment.replace(/[\x00-\x1f\x7f-\x9f]/g, '�')));
        if (next > column)
            return index;
        width = next;
    }
    return line.length;
}
