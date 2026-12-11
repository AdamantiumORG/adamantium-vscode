export function debugArguments(root: string): string[] {
    return ['--no-color', 'build', root, '--profile', 'debug', '--target', 'native', '--emit', 'executable'];
}
export function builtArtifact(stdout: string): string {
    const artifact = /^Built ([^\r\n]+)\r?$/m.exec(stdout)?.[1];
    if (!artifact)
        throw new Error('Compiler did not report a built executable artifact.');
    return artifact;
}
export type NativeDebugger = 'lldb' | 'cppdbg' | 'cppvsdbg';
export function nativeLaunch(type: NativeDebugger, program: string, cwd: string, args: string[], stopOnEntry: boolean): {
    type: NativeDebugger;
    request: string;
    name: string;
    program: string;
    cwd: string;
    args: string[];
    stopOnEntry?: boolean;
    preRunCommands?: string[];
    stopAtEntry?: boolean;
    MIMode?: string;
} {
    const base = { name: 'Debug Adamantium (generated native code)', type, request: 'launch', program, cwd, args };
    if (type === 'lldb')
        return { ...base, stopOnEntry: false, ...(stopOnEntry ? { preRunCommands: ['breakpoint set --name main --one-shot true'] } : {}) };
    return { ...base, stopAtEntry: stopOnEntry, ...(type === 'cppdbg' ? { MIMode: process.platform === 'darwin' ? 'lldb' : 'gdb' } : {}) };
}
