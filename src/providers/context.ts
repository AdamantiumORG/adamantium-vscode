export type CompletionContext = {
    kind: 'module' | 'type' | 'member' | 'general';
    prefix: string;
} | {
    kind: 'import';
    module: string;
    prefix: string;
};
export function completionContext(line: string): CompletionContext {
    const imported = /\buse\s+([\w/]+):\[?([\w,\s]*)$/.exec(line);
    if (imported)
        return { kind: 'import', module: imported[1], prefix: imported[2].split(',').pop()?.trim() ?? '' };
    const module = /\b(?:pack|use|mod)\s+([\w/]*)$/.exec(line);
    if (module)
        return { kind: 'module', prefix: module[1] };
    if (/:\s*\w*$/.test(line))
        return { kind: 'type', prefix: /\w*$/.exec(line)?.[0] ?? '' };
    const member = /\b([A-Za-z_]\w*\.\w*)$/.exec(line);
    if (member)
        return { kind: 'member', prefix: member[1] };
    return { kind: 'general', prefix: /\w*$/.exec(line)?.[0] ?? '' };
}
