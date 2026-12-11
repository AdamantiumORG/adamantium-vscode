export function testArguments(root: string, name?: string): string[] {
    return ['--no-color', 'test', 'run', root, ...(name ? [name] : []), '--verbose'];
}
export function parseTestResults(output: string): {
    name: string;
    passed: boolean;
}[] {
    return [...output.matchAll(/^test ([A-Za-z_]\w*) \.\.\. (ok|FAILED)\r?$/gm)].map(match => ({ name: match[1], passed: match[2] === 'ok' }));
}
