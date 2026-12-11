import * as vscode from 'vscode';
import * as path from 'node:path';
import { locateCompiler } from '../compiler/compilerManager';
import { execute } from '../compiler/process';
import { parseTestResults, testArguments } from './model';
export interface TestMetadata {
    root: string;
    name?: string;
}
export interface TestSummary {
    passed: string[];
    failed: string[];
    skipped: string[];
    errored: string[];
}
export async function runTests(controller: vscode.TestController, metadata: WeakMap<vscode.TestItem, TestMetadata>, discover: (item: vscode.TestItem) => Promise<void>, request: vscode.TestRunRequest, token: vscode.CancellationToken, output: vscode.OutputChannel): Promise<TestSummary> {
    const run = controller.createTestRun(request);
    const summary: TestSummary = { passed: [], failed: [], skipped: [], errored: [] };
    const completed = new Set<vscode.TestItem>();
    const finish = (item: vscode.TestItem, status: keyof TestSummary, message = ''): void => {
        if (completed.has(item))
            return;
        completed.add(item);
        summary[status].push(item.label);
        switch (status) {
            case 'passed':
                run.passed(item);
                break;
            case 'failed':
                run.failed(item, new vscode.TestMessage(message));
                break;
            case 'skipped':
                run.skipped(item);
                break;
            case 'errored':
                run.errored(item, new vscode.TestMessage(message));
                break;
        }
    };
    const selected: vscode.TestItem[] = [];
    const excluded = new Set((request.exclude ?? []).map(item => item.id));
    const collect = async (item: vscode.TestItem): Promise<void> => {
        if (excluded.has(item.id))
            return;
        if (metadata.get(item)?.name)
            selected.push(item);
        else {
            if (item.children.size === 0)
                await discover(item);
            for (const [, child] of item.children)
                await collect(child);
        }
    };
    const runBatch = async (root: string, items: vscode.TestItem[], compiler: string): Promise<void> => {
        if (token.isCancellationRequested) {
            items.forEach(item => finish(item, 'skipped'));
            return;
        }
        items.forEach(item => run.started(item));
        const abort = new AbortController();
        const subscription = token.onCancellationRequested(() => abort.abort());
        try {
            const result = await execute(compiler, testArguments(root, items.length === 1 ? metadata.get(items[0])?.name : undefined), root, 120000, abort.signal);
            const text = result.stdout + result.stderr;
            output.append(text);
            run.appendOutput(text.replace(/\r?\n/g, '\r\n'));
            const reports = parseTestResults(result.stdout);
            for (const item of items) {
                const report = reports.find(report => report.name === metadata.get(item)?.name);
                if (report)
                    finish(item, report.passed ? 'passed' : 'failed', text);
                else if (result.code === 0 || reports.length)
                    finish(item, 'skipped');
                else
                    finish(item, 'errored', text || `Compiler exited with ${result.code}.`);
            }
        }
        catch (error) {
            for (const item of items)
                finish(item, token.isCancellationRequested ? 'skipped' : 'errored', String(error));
        }
        finally {
            subscription.dispose();
        }
    };
    try {
        if (!vscode.workspace.isTrusted)
            throw new Error('Trust this workspace to run tests.');
        for (const item of request.include ?? [...controller.items].map(([, item]) => item))
            await collect(item);
        selected.forEach(item => run.enqueued(item));
        const groups = new Map<string, vscode.TestItem[]>();
        for (const item of selected) {
            const info = metadata.get(item);
            if (!info)
                continue;
            const items = groups.get(info.root) ?? [];
            items.push(item);
            groups.set(info.root, items);
        }
        for (const [root, items] of groups) {
            if (token.isCancellationRequested) {
                items.forEach(item => finish(item, 'skipped'));
                continue;
            }
            for (const document of vscode.workspace.textDocuments)
                if (document.isDirty && document.uri.fsPath.startsWith(root + path.sep) && !await document.save())
                    throw new Error('Save project files before running tests.');
            const compiler = await locateCompiler(vscode.Uri.file(path.join(root, 'code/tests.ad')));
            const project = controller.items.get(vscode.Uri.file(root).toString());
            const batches = project && items.length === project.children.size ? [items] : items.map(item => [item]);
            for (const batch of batches)
                await runBatch(root, batch, compiler);
        }
    }
    catch (error) {
        output.appendLine(String(error));
        for (const item of selected)
            finish(item, 'errored', String(error));
    }
    finally {
        run.end();
    }
    return summary;
}
