import * as vscode from 'vscode';
import * as path from 'node:path';
import { Action, commandArguments } from '../core';
import { activeProject, configuration, locateCompiler } from './compilerManager';
import { ProcessResult } from './process';
export type ProjectExecutor = (uri: string, action: Action, mode: string, token: vscode.CancellationToken) => Promise<ProcessResult>;
export class CompilerCommands implements vscode.Disposable {
    readonly output = vscode.window.createOutputChannel('Adamantium');
    private readonly running = new Map<string, vscode.CancellationTokenSource>();
    constructor(private readonly execute: ProjectExecutor) { }
    async perform(action: Action): Promise<void> {
        try {
            const { root, uri } = await activeProject();
            for (const document of vscode.workspace.textDocuments) {
                if (document.isDirty && document.uri.fsPath.startsWith(root + path.sep) && !await document.save())
                    return;
            }
            const compiler = await locateCompiler(uri);
            const mode = configuration(uri).get('defaultBuildMode', 'dev');
            if (action === 'run') {
                const task = new vscode.Task({ type: 'adamantium', project: root }, vscode.workspace.getWorkspaceFolder(uri) ?? vscode.TaskScope.Workspace, 'Run', 'Adamantium', new vscode.ProcessExecution(compiler, commandArguments(action, root, mode), { cwd: root }), ['$adamantium']);
                task.presentationOptions = { reveal: vscode.TaskRevealKind.Always };
                await vscode.tasks.executeTask(task);
                return;
            }
            this.running.get(root)?.cancel();
            const cancellation = new vscode.CancellationTokenSource();
            this.running.set(root, cancellation);
            try {
                this.output.show(true);
                this.output.appendLine(`> ${compiler} ${commandArguments(action, root, mode).join(' ')}`);
                const result = await this.execute(uri.toString(), action, mode, cancellation.token);
                if (cancellation.token.isCancellationRequested)
                    return;
                this.output.append(result.stdout + result.stderr);
                if (result.code !== 0)
                    void vscode.window.showErrorMessage(`Adamantium ${action} failed (exit ${result.code}). See Adamantium output and Problems.`);
                else
                    void vscode.window.showInformationMessage(`Adamantium ${action} completed.`);
            }
            finally {
                if (this.running.get(root) === cancellation)
                    this.running.delete(root);
                cancellation.dispose();
            }
        }
        catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            this.output.appendLine(detail);
            void vscode.window.showErrorMessage(detail);
        }
    }
    dispose(): void { for (const cancellation of this.running.values()) {
        cancellation.cancel();
        cancellation.dispose();
    } this.output.dispose(); }
}
