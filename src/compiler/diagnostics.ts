import * as vscode from 'vscode';
import * as path from 'node:path';
import { parseDiagnostics, displayColumnToUtf16 } from '../core';
export class Diagnostics implements vscode.Disposable {
    readonly collection = vscode.languages.createDiagnosticCollection('adamantium');
    private readonly projects = new Map<string, vscode.Uri[]>();
    async update(root: string, output: string, isCurrent: () => boolean = () => true): Promise<void> {
        const groups = new Map<string, vscode.Diagnostic[]>();
        for (const report of parseDiagnostics(output)) {
            const file = report.file ? path.resolve(root, report.file) : path.join(root, 'settings.toml');
            let start = new vscode.Position(report.line, report.column);
            let end = new vscode.Position(report.line, report.column + report.length);
            try {
                const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
                // Compiler rendering uses terminal columns; VS Code uses UTF-16 code units.
                const text = document.lineAt(Math.min(report.line, document.lineCount - 1)).text;
                const column = displayColumnToUtf16(text,report.column);
                const endColumn = displayColumnToUtf16(text,report.column+report.length);
                start = document.validatePosition(new vscode.Position(report.line, column));
                end = document.validatePosition(new vscode.Position(report.line, endColumn));
            }
            catch { /* A project diagnostic can refer to a missing source file. */ }
            const diagnostic = new vscode.Diagnostic(new vscode.Range(start, end), report.message, report.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
            diagnostic.code = report.code;
            diagnostic.source = 'Adamantium';
            const entries = groups.get(file) ?? [];
            entries.push(diagnostic);
            groups.set(file, entries);
        }
        if (!isCurrent())
            return;
        this.clearProject(root);
        const uris: vscode.Uri[] = [];
        for (const [file, entries] of groups) {
            const uri = vscode.Uri.file(file);
            uris.push(uri);
            this.collection.set(uri, entries);
        }
        this.projects.set(root, uris);
    }
    clearProject(root: string): void {
        for (const uri of this.projects.get(root) ?? [])
            this.collection.delete(uri);
        this.projects.delete(root);
    }
    invalidate(file: string): void {
        for (const root of this.projects.keys())
            if (file.startsWith(root + path.sep))
                this.clearProject(root);
    }
    clear(): void { this.collection.clear(); this.projects.clear(); }
    dispose(): void { this.collection.dispose(); }
}
