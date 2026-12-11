import * as vscode from 'vscode';
import * as path from 'node:path';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { exists, findProject } from '../core';
export function configuration(uri?: vscode.Uri): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration('adamantium', uri);
}
export async function locateCompiler(uri?: vscode.Uri): Promise<string> {
    if (!vscode.workspace.isTrusted)
        throw new Error('Trust this workspace to execute the Adamantium compiler.');
    const folder = uri && vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath;
    const configured = configuration(uri).get<string>('compilerPath', '').trim();
    if (configured)
        return path.isAbsolute(configured) ? configured : configured.includes('/') || configured.includes('\\') ? path.resolve(folder ?? process.cwd(), configured) : configured;
    const executable = process.platform === 'win32' ? 'adamantium.exe' : 'adamantium';
    const folders = [...(vscode.workspace.workspaceFolders ?? [])].sort((a, b) => Number(b.uri.fsPath === folder) - Number(a.uri.fsPath === folder));
    for (const workspace of folders) {
        for (const candidate of ['compiler/target/debug', 'compiler/target/release', 'target/debug', 'target/release', 'bin']) {
            const file = path.join(workspace.uri.fsPath, candidate, executable);
            if (await exists(file))
                return file;
        }
    }
    for (const directory of (process.env.PATH ?? '').split(path.delimiter)) {
        if (!directory)
            continue;
        const candidate = path.join(directory, executable);
        try {
            await access(candidate, constants.X_OK);
            return candidate;
        }
        catch { /* Continue PATH search. */ }
    }
    throw new Error('Adamantium compiler not found. Use Adamantium: Select Compiler or set adamantium.compilerPath.');
}
export async function activeProject(): Promise<{
    root: string;
    uri: vscode.Uri;
}> {
    const uri = vscode.window.activeTextEditor?.document.uri;
    if (uri?.scheme === 'file') {
        const root = await findProject(uri.fsPath);
        if (root)
            return { root, uri };
    }
    const projects: {
        root: string;
        uri: vscode.Uri;
    }[] = [];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
        const root = await findProject(path.join(folder.uri.fsPath, 'code', 'main.ad'));
        if (root)
            projects.push({ root, uri: folder.uri });
    }
    if (projects.length === 1)
        return projects[0];
    if (projects.length > 1) {
        const choice = await vscode.window.showQuickPick(projects.map(project => ({ label: project.root, project })), { placeHolder: 'Select Adamantium project' });
        if (choice)
            return choice.project;
    }
    throw new Error('Open an Adamantium project containing settings.toml (or project.toml) and code/main.ad.');
}
