import * as vscode from 'vscode';
import { CompilerCommands } from './compiler/commands';
import { Diagnostics } from './compiler/diagnostics';
import { locateCompiler } from './compiler/compilerManager';
import { execute } from './compiler/process';
import { registerLanguageProviders } from './providers/languageProviders';
import { Action } from './core';
export function activate(context: vscode.ExtensionContext): void {
    const diagnostics = new Diagnostics();
    const commands = new CompilerCommands(diagnostics);
    context.subscriptions.push(diagnostics, commands);
    registerLanguageProviders(context);
    for (const action of ['build', 'buildRelease', 'check', 'run', 'formatProject'] as const satisfies readonly Action[]) {
        context.subscriptions.push(vscode.commands.registerCommand(`adamantium.${action}`, () => commands.perform(action)));
    }
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.selectCompiler', async () => {
        const selected = await vscode.window.showOpenDialog({ canSelectMany: false, canSelectFiles: true, canSelectFolders: false, openLabel: 'Select Adamantium Compiler' });
        if (selected?.[0]) {
            const configuration = vscode.workspace.getConfiguration('adamantium', vscode.window.activeTextEditor?.document.uri);
            const current = configuration.inspect<string>('compilerPath');
            const target = current?.workspaceFolderValue !== undefined ? vscode.ConfigurationTarget.WorkspaceFolder : current?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
            await configuration.update('compilerPath', selected[0].fsPath, target);
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.version', async () => {
        try {
            const uri = vscode.window.activeTextEditor?.document.uri;
            const compiler = await locateCompiler(uri);
            const result = await execute(compiler, ['--version'], vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? context.extensionPath, 10000);
            if (result.code !== 0)
                throw new Error(result.stderr || `Compiler exited with ${result.code}.`);
            void vscode.window.showInformationMessage(result.stdout.trim());
        }
        catch (error) {
            void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
        }
    }));
    const schedule = (document: vscode.TextDocument): void => { void commands.schedule(document).catch(error => commands.output.appendLine(String(error))); };
    context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(schedule), vscode.workspace.onDidSaveTextDocument(schedule));
    context.subscriptions.push(vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.languageId === 'adamantium') {
            commands.invalidate(event.document.uri.fsPath);
        }
    }));
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('adamantium')) {
            commands.cancel();
            diagnostics.clear();
            vscode.workspace.textDocuments.forEach(schedule);
        }
    }), vscode.workspace.onDidGrantWorkspaceTrust(() => vscode.workspace.textDocuments.forEach(schedule)));
    vscode.workspace.textDocuments.forEach(schedule);
}
