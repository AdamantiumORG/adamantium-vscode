import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Diagnostic, DiagnosticSeverity, Range } from 'vscode-languageserver/node';
import { Action, commandArguments, displayColumnToUtf16, findProject, parseDiagnostics } from '../core';
import { execute, ProcessResult } from '../compiler/process';
import { SourceWorkspace } from './workspace';
export interface ServerSettings {
    enableDiagnostics?: boolean;
    enableCompletion?: boolean;
    enableHover?: boolean;
    defaultBuildMode?: string;
    compilerPath?: string;
}
export class CompilerService {
    private readonly running = new Map<string, AbortController>();
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
    private readonly published = new Map<string, Set<string>>();
    private readonly dirty = new Set<string>();
    private readonly revisions = new Map<string, number>();
    constructor(private readonly workspace: SourceWorkspace, private readonly compiler: (uri: string) => Promise<string>, private readonly settings: (uri: string) => Promise<ServerSettings>, private readonly publish: (uri: string, diagnostics: Diagnostic[]) => void, private readonly log: (message: string) => void) { }
    async changed(uri: string, dirty: boolean): Promise<void> {
        const revision = (this.revisions.get(uri) ?? 0) + 1;
        this.revisions.set(uri, revision);
        if (dirty)
            this.dirty.add(uri);
        else
            this.dirty.delete(uri);
        const root = await findProject(fileURLToPath(uri));
        if (!root || this.revisions.get(uri) !== revision)
            return;
        this.cancel(root, dirty);
        this.clear(root);
        if (!dirty)
            await this.schedule(uri, revision);
    }
    private projectDirty(root: string): boolean { return [...this.dirty].some(uri => fileURLToPath(uri).startsWith(root + path.sep)); }
    async schedule(uri: string, revision = this.revisions.get(uri)): Promise<void> {
        const root = await findProject(fileURLToPath(uri));
        if (!root || this.projectDirty(root) || !(await this.settings(uri)).enableDiagnostics)
            return;
        if (this.revisions.get(uri) !== revision || this.projectDirty(root) || this.running.has(root))
            return;
        this.cancel(root);
        this.timers.set(root, setTimeout(() => { this.timers.delete(root); void this.run(uri, 'check').catch(error => { if (!(error instanceof Error && error.name === 'AbortError'))
            this.log(String(error)); }); }, 400));
    }
    private clear(root: string): void { for (const uri of this.published.get(root) ?? [])
        this.publish(uri, []); this.published.delete(root); }
    private cancel(root: string, includeRunning = true): void { const timer = this.timers.get(root); if (timer)
        clearTimeout(timer); this.timers.delete(root); if (includeRunning)
        this.running.get(root)?.abort(); }
    async run(uri: string, action: Action, mode?: string, signal?: AbortSignal): Promise<ProcessResult> {
        const root = await findProject(fileURLToPath(uri));
        if (!root)
            throw new Error('No Adamantium project manifest found.');
        this.cancel(root);
        if (this.projectDirty(root))
            throw new Error('Save project source documents before compiling.');
        const controller = new AbortController();
        this.running.set(root, controller);
        const abort = () => controller.abort();
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted)
            controller.abort();
        try {
            const compiler = await this.compiler(uri);
            const result = await execute(compiler, commandArguments(action, root, mode ?? (await this.settings(uri)).defaultBuildMode ?? 'dev'), root, 120000, controller.signal);
            const groups = new Map<string, Diagnostic[]>();
            for (const report of parseDiagnostics(result.stdout + '\n' + result.stderr)) {
                const target = pathToFileURL(report.file ? path.resolve(root, report.file) : path.join(root, 'settings.toml')).href;
                let column = report.column, end = column + report.length;
                try {
                    const source = await this.workspace.read(target);
                    const line = source.document.getText().split(/\r?\n/)[report.line] ?? '';
                    column = displayColumnToUtf16(line, report.column);
                    end = displayColumnToUtf16(line, report.column + report.length);
                }
                catch { /* Missing source is itself a valid compiler diagnostic. */ }
                const diagnostics = groups.get(target) ?? [];
                diagnostics.push({ range: Range.create(report.line, column, report.line, end), message: report.message, code: report.code, severity: report.severity === 'error' ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning, source: 'Adamantium' });
                groups.set(target, diagnostics);
            }
            if (!controller.signal.aborted && !this.projectDirty(root)) {
                this.clear(root);
                for (const [target, diagnostics] of groups)
                    this.publish(target, diagnostics);
                this.published.set(root, new Set(groups.keys()));
            }
            return result;
        }
        finally {
            signal?.removeEventListener('abort', abort);
            if (this.running.get(root) === controller)
                this.running.delete(root);
        }
    }
    async opened(uri: string): Promise<void> { const revision = this.revisions.get(uri); const source = await this.workspace.read(uri); let saved = ''; try {
        saved = await readFile(fileURLToPath(uri), 'utf8');
    }
    catch { } if (this.revisions.get(uri) !== revision)
        return; if (this.workspace.version(uri) !== undefined && this.workspace.version(uri) !== source.document.version)
        return; await this.changed(uri, saved !== source.document.getText()); }
    close(uri: string): void { this.dirty.delete(uri); this.revisions.set(uri, (this.revisions.get(uri) ?? 0) + 1); }
    dispose(): void { for (const root of this.timers.keys())
        this.cancel(root); for (const controller of this.running.values())
        controller.abort(); for (const root of this.published.keys())
        this.clear(root); }
}
