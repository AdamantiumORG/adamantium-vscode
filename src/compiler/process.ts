import { spawn } from 'node:child_process';
export interface ProcessResult {
    code: number;
    stdout: string;
    stderr: string;
}
export function execute(executable: string, args: string[], cwd: string, timeout = 120000, signal?: AbortSignal): Promise<ProcessResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(executable, args, { cwd, shell: false, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, NO_COLOR: '1', ADAMANTIUM_QUIET: '0', ADAMANTIUM_VERBOSE: '0' } });
        let stdout = '', stderr = '', failure: Error | undefined, stopped = false;
        const stop = (): void => {
            if (!child.pid || stopped)
                return;
            stopped = true;
            if (process.platform === 'win32') {
                const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
                killer.on('error', () => child.kill());
            }
            else {
                try {
                    process.kill(-child.pid, 'SIGKILL');
                }
                catch (error) {
                    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH'))
                        failure = error instanceof Error ? error : new Error(String(error));
                }
            }
        };
        const abort = (): void => { failure = new Error('Compiler operation canceled.'); failure.name = 'AbortError'; stop(); };
        const timer = setTimeout(() => { failure = new Error('Compiler timed out.'); stop(); }, timeout);
        const cleanup = (): void => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        const append = (stream: 'stdout' | 'stderr', chunk: string): void => { if (stream === 'stdout')
            stdout += chunk;
        else
            stderr += chunk; if (stdout.length + stderr.length > 8 * 1024 * 1024) {
            failure = new Error('Compiler output exceeded 8 MiB.');
            stop();
        } };
        child.stdout.on('data', (chunk: string) => append('stdout', chunk));
        child.stderr.on('data', (chunk: string) => append('stderr', chunk));
        child.on('error', error => { cleanup(); reject(error); });
        child.on('close', (code, termination) => { cleanup(); if (failure)
            reject(failure);
        else if (termination)
            reject(new Error(`Compiler terminated by ${termination}.`));
        else
            resolve({ code: code ?? 1, stdout, stderr }); });
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted)
            abort();
    });
}
