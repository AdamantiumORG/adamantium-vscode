import * as vscode from 'vscode';
import * as path from 'node:path';
import { Action, commandArguments, findProject } from '../core';
import { activeProject, configuration, locateCompiler } from './compilerManager';
import { Diagnostics } from './diagnostics';
import { execute } from './process';
export class CompilerCommands implements vscode.Disposable {
    readonly output = vscode.window.createOutputChannel('Adamantium');
    private readonly running = new Map<string, AbortController>();
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
    constructor(private readonly diagnostics: Diagnostics) { }
    async perform(action: Action): Promise<void> {
        try {
            const { root, uri } = await activeProject();
            if (!await this.saveProject(root))
                return;
            const compiler = await locateCompiler(uri);
            if (action === 'run') {
                const task = new vscode.Task({ type: 'adamantium', project: root }, vscode.workspace.getWorkspaceFolder(uri) ?? vscode.TaskScope.Workspace, 'Run', 'Adamantium', new vscode.ProcessExecution(compiler, commandArguments(action, root, configuration(uri).get('defaultBuildMode', 'dev')), { cwd: root }), ['$adamantium']);
                task.presentationOptions = { reveal: vscode.TaskRevealKind.Always };
                await vscode.tasks.executeTask(task);
                return;
            }
            await this.invoke(root, uri, action, compiler, true);
        }
        catch (error) {
            this.error(error, true);
        }
    }
    private async saveProject(root: string): Promise<boolean> {
        const prefix = root + path.sep;
        for (const document of vscode.workspace.textDocuments) {
            if (document.isDirty && document.uri.scheme === 'file' && document.uri.fsPath.startsWith(prefix) && !await document.save())
                return false;
        }
        return true;
    }
    private async invoke(root: string, uri: vscode.Uri, action: Action, compiler: string, explicit: boolean): Promise<void> {
        if (!explicit && (!configuration(uri).get('enableDiagnostics', true) || this.projectDirty(root)))
            return;
        this.running.get(root)?.abort();
        const pending = this.timers.get(root);
        if (pending)
            clearTimeout(pending);
        this.timers.delete(root);
        const controller = new AbortController();
        this.running.set(root, controller);
        try {
            const args = commandArguments(action, root, configuration(uri).get('defaultBuildMode', 'dev'));
            if (explicit)
                this.output.show(true);
            this.output.appendLine(`> ${compiler} ${args.join(' ')}`);
            const result = await execute(compiler, args, root, 120000, controller.signal);
            if (controller.signal.aborted || this.projectDirty(root))
                return;
            this.output.append(result.stdout + result.stderr);
            await this.diagnostics.update(root, result.stdout + '\n' + result.stderr, () => !controller.signal.aborted);
            if (result.code !== 0 && explicit)
                void vscode.window.showErrorMessage(`Adamantium ${action} failed (exit ${result.code}). See Adamantium output and Problems.`);
            if (result.code === 0 && explicit)
                void vscode.window.showInformationMessage(`Adamantium ${action} completed.`);
        }
        catch (error) {
            if (!controller.signal.aborted) {
                this.diagnostics.clearProject(root);
                this.error(error, explicit);
            }
        }
        finally {
            if (this.running.get(root) === controller)
                this.running.delete(root);
        }
    }
    async schedule(document: vscode.TextDocument): Promise<void> {
        if (document.uri.scheme !== 'file' || document.languageId !== 'adamantium' || document.isDirty || !vscode.workspace.isTrusted || !configuration(document.uri).get('enableDiagnostics', true))
            return;
        const root = await findProject(document.uri.fsPath);
        if (!root)
            return;
        if (document.isDirty || this.projectDirty(root))
            return;
        const previous = this.timers.get(root);
        if (previous)
            clearTimeout(previous);
        this.running.get(root)?.abort();
        this.timers.set(root, setTimeout(() => {
            this.timers.delete(root);
            if (this.projectDirty(root))
                return;
            void locateCompiler(document.uri).then(compiler => this.invoke(root, document.uri, 'check', compiler, false)).catch(error => this.error(error, false));
        }, 400));
    }
    private projectDirty(root: string): boolean {
        return vscode.workspace.textDocuments.some(document => document.isDirty && document.uri.fsPath.startsWith(root + path.sep));
    }
    invalidate(file: string): void {
        for (const [root, controller] of this.running)
            if (file.startsWith(root + path.sep))
                controller.abort();
        for (const [root, timer] of this.timers)
            if (file.startsWith(root + path.sep)) {
                clearTimeout(timer);
                this.timers.delete(root);
            }
        this.diagnostics.invalidate(file);
    }
    cancel(): void {
        for (const timer of this.timers.values())
            clearTimeout(timer);
        this.timers.clear();
        for (const controller of this.running.values())
            controller.abort();
        this.running.clear();
    }
    private error(error: unknown, notify: boolean): void {
        const detail = error instanceof Error ? error.message : String(error);
        const message = detail.includes('ENOENT') ? `${detail} Use Adamantium: Select Compiler to configure an installed executable.` : detail;
        this.output.appendLine(message);
        if (notify)
            void vscode.window.showErrorMessage(message);
    }
    dispose(): void { this.cancel(); this.output.dispose(); }
}
