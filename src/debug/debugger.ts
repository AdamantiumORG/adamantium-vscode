import * as vscode from 'vscode';
import * as path from 'node:path';
import { activeProject, configuration, locateCompiler } from '../compiler/compilerManager';
import { execute } from '../compiler/process';
import { debugArguments, builtArtifact, nativeLaunch, NativeDebugger } from './model';
interface LaunchConfiguration extends vscode.DebugConfiguration {
    project?: string;
    args?: string[];
    stopOnEntry?: boolean;
}
export function registerDebugging(context: vscode.ExtensionContext, output: vscode.OutputChannel): void {
    context.subscriptions.push(vscode.debug.registerDebugConfigurationProvider('adamantium', {
        provideDebugConfigurations: () => [{ type: 'adamantium', request: 'launch', name: 'Debug Adamantium (generated native code)', stopOnEntry: true }],
        async resolveDebugConfiguration(folder, configuration: LaunchConfiguration) {
            try {
                const project = configuration.project ? { root: path.resolve(folder?.uri.fsPath ?? process.cwd(), configuration.project), uri: folder?.uri ?? vscode.Uri.file(configuration.project) } : await activeProject();
                const selected = chooseDebugger(project.uri);
                for (const document of vscode.workspace.textDocuments) {
                    if (document.isDirty && document.uri.fsPath.startsWith(project.root + path.sep) && !await document.save())
                        return undefined;
                }
                const compiler = await locateCompiler(project.uri);
                const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Building Adamantium native debug executable', cancellable: true }, async (_progress, token) => {
                    const controller = new AbortController();
                    const subscription = token.onCancellationRequested(() => controller.abort());
                    try {
                        return await execute(compiler, debugArguments(project.root), project.root, 120000, controller.signal);
                    }
                    finally {
                        subscription.dispose();
                    }
                });
                output.append(result.stdout + result.stderr);
                if (result.code !== 0)
                    throw new Error('Debug build failed. See the Adamantium Output channel.');
                const program = builtArtifact(result.stdout);
                const source = program.replace(/\.exe$/i, '') + '.c';
                await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(source), { preview: true });
                output.appendLine('Native debugging uses generated C source. The compiler does not emit .ad source maps.');
                const args = configuration.args ?? [];
                if (!Array.isArray(args) || !args.every(argument => typeof argument === 'string'))
                    throw new Error('Debug args must be an array of strings.');
                const native = nativeLaunch(selected, program, project.root, args, configuration.stopOnEntry ?? true);
                native.name = configuration.name || native.name;
                const debuggerPath = vscode.workspace.getConfiguration('adamantium', project.uri).get<string>('debuggerPath');
                return { ...native, ...(selected === 'cppdbg' && debuggerPath ? { miDebuggerPath: debuggerPath } : {}) };
            }
            catch (error) {
                void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
                return undefined;
            }
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.debug', async () => {
        try {
            const project = await activeProject();
            await vscode.debug.startDebugging(vscode.workspace.getWorkspaceFolder(project.uri), { type: 'adamantium', request: 'launch', name: 'Debug Adamantium (generated native code)', stopOnEntry: true });
        }
        catch (error) {
            void vscode.window.showErrorMessage(String(error));
        }
    }));
}
function chooseDebugger(uri: vscode.Uri): NativeDebugger {
    const preference = configuration(uri).get<'auto' | NativeDebugger>('debugger', 'auto');
    if ((preference === 'auto' || preference === 'lldb') && vscode.extensions.getExtension('vadimcn.vscode-lldb'))
        return 'lldb';
    if ((preference === 'auto' || preference === 'cppdbg' || preference === 'cppvsdbg') && vscode.extensions.getExtension('ms-vscode.cpptools'))
        return preference === 'auto' ? (process.platform === 'win32' ? 'cppvsdbg' : 'cppdbg') : preference;
    throw new Error('Install CodeLLDB (vadimcn.vscode-lldb) or Microsoft C/C++ (ms-vscode.cpptools) to debug native Adamantium programs.');
}
