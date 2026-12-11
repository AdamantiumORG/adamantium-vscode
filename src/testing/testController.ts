import * as vscode from 'vscode';
import * as path from 'node:path';
import { readFile } from 'node:fs/promises';
import { indexSource } from '../core';
import { locateCompiler } from '../compiler/compilerManager';
import { execute } from '../compiler/process';
import { runTests, TestMetadata, TestSummary } from './testRunner';
export function registerTests(context: vscode.ExtensionContext, output: vscode.OutputChannel): vscode.TestController {
    const controller = vscode.tests.createTestController('adamantium.tests', 'Adamantium Tests');
    const metadata = new WeakMap<vscode.TestItem, TestMetadata>();
    const discover = async (item: vscode.TestItem): Promise<void> => {
        const info = metadata.get(item);
        if (!info)
            return;
        if (!vscode.workspace.isTrusted) {
            item.error = 'Trust this workspace to discover compiler tests.';
            return;
        }
        try {
            const uri = vscode.Uri.file(path.join(info.root, 'code/tests.ad'));
            const compiler = await locateCompiler(uri);
            const result = await execute(compiler, ['--no-color', 'test', 'list', info.root], info.root, 120000);
            output.append(result.stderr);
            if (result.code !== 0)
                throw new Error(result.stderr || 'Compiler test discovery failed.');
            const document = await vscode.workspace.openTextDocument(uri);
            const symbols = indexSource(await readFile(uri.fsPath, 'utf8'));
            const names = result.stdout.split(/\r?\n/).filter(name => /^[A-Za-z_]\w*$/.test(name));
            const children = names.map(name => {
                const child = controller.createTestItem(item.id + '#' + name, name, uri);
                metadata.set(child, { root: info.root, name });
                const symbol = symbols.find(symbol => symbol.kind === 'function' && symbol.name === name);
                if (symbol)
                    child.range = new vscode.Range(document.positionAt(symbol.start), document.positionAt(symbol.end));
                return child;
            });
            item.children.replace(children);
            item.error = undefined;
        }
        catch (error) {
            item.error = String(error);
            item.children.replace([]);
        }
    };
    const refresh = async (): Promise<void> => {
        const manifests = await vscode.workspace.findFiles('**/{settings,project}.toml', '**/{target,node_modules,.git}/**');
        const roots = new Set(manifests.map(uri => path.dirname(uri.fsPath)));
        const projects: vscode.TestItem[] = [];
        for (const root of roots) {
            const uri = vscode.Uri.file(path.join(root, 'code/tests.ad'));
            try {
                await vscode.workspace.fs.stat(uri);
            }
            catch {
                continue;
            }
            const project = controller.createTestItem(vscode.Uri.file(root).toString(), path.basename(root), uri);
            project.canResolveChildren = true;
            metadata.set(project, { root });
            projects.push(project);
        }
        controller.items.replace(projects);
        await Promise.all(projects.map(discover));
    };
    controller.resolveHandler = async (item) => item ? discover(item) : refresh();
    controller.refreshHandler = refresh;
    let queue = Promise.resolve();
    const schedule = (request: vscode.TestRunRequest, token: vscode.CancellationToken): Promise<TestSummary> => {
        const operation = queue.then(() => runTests(controller, metadata, discover, request, token, output));
        queue = operation.then(() => { }, () => { });
        return operation;
    };
    const profile = controller.createRunProfile('Run Adamantium Tests', vscode.TestRunProfileKind.Run, async (request, token) => { await schedule(request, token); }, true);
    context.subscriptions.push(controller, profile, vscode.workspace.onDidSaveTextDocument(document => { if (['tests.ad', 'settings.toml', 'project.toml'].includes(path.basename(document.uri.fsPath)))
        void refresh().catch(error => output.appendLine(String(error))); }), vscode.workspace.onDidGrantWorkspaceTrust(() => { void refresh(); }));
    context.subscriptions.push(vscode.commands.registerCommand('adamantium.refreshTests', async () => {
        await refresh();
        return [...controller.items].map(([, project]) => ({ project: project.label, tests: [...project.children].map(([, test]) => test.label), error: project.error?.toString() }));
    }), vscode.commands.registerCommand('adamantium.runTests', async () => {
        await refresh();
        return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Running Adamantium tests', cancellable: true }, (_progress, token) => schedule(new vscode.TestRunRequest(), token));
    }));
    const watcher = vscode.workspace.createFileSystemWatcher('**/code/tests.ad');
    context.subscriptions.push(watcher, watcher.onDidCreate(() => { void refresh(); }), watcher.onDidDelete(() => { void refresh(); }), vscode.workspace.onDidChangeWorkspaceFolders(() => { void refresh(); }));
    void refresh().catch(error => output.appendLine(String(error)));
    return controller;
}
