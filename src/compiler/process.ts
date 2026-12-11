import { spawn } from 'node:child_process';
export interface ProcessResult {
    code: number;
    stdout: string;
    stderr: string;
}
export function execute(executable: string, args: string[], cwd: string, timeout = 120000, signal?: AbortSignal): Promise<ProcessResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(executable, args, { cwd, shell: false, windowsHide: true, signal, env: { ...process.env, NO_COLOR: '1', ADAMANTIUM_QUIET: '0', ADAMANTIUM_VERBOSE: '0' } });
        let stdout = '', stderr = '', failure: Error | undefined;
        const timer = setTimeout(() => { failure = new Error('Compiler timed out.'); child.kill(); }, timeout);
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        const append = (stream: 'stdout' | 'stderr', chunk: string): void => {
            if (stream === 'stdout')
                stdout += chunk;
            else
                stderr += chunk;
            if (stdout.length + stderr.length > 8 * 1024 * 1024) {
                failure = new Error('Compiler output exceeded 8 MiB.');
                child.kill();
            }
        };
        child.stdout.on('data', (chunk: string) => append('stdout', chunk));
        child.stderr.on('data', (chunk: string) => append('stderr', chunk));
        child.on('error', error => { clearTimeout(timer); reject(error); });
        child.on('close', (code, termination) => {
            clearTimeout(timer);
            if (failure)
                reject(failure);
            else if (termination)
                reject(new Error(`Compiler terminated by ${termination}.`));
            else
                resolve({ code: code ?? 1, stdout, stderr });
        });
    });
}
