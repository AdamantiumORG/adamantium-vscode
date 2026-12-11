import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { execute } from './process';
export async function formatDocument(compiler: string, source: string, signal?: AbortSignal): Promise<string> {
    const root = await mkdtemp(path.join(tmpdir(), 'adamantium-format-'));
    try {
        await mkdir(path.join(root, 'code'));
        await writeFile(path.join(root, 'settings.toml'), '[heading]\nname="EditorFormat"\nversion="0.1.0"\ndescription="Editor formatting"\nauthors=[]\n');
        const file = path.join(root, 'code/main.ad');
        await writeFile(file, source);
        const result = await execute(compiler, ['--no-color', 'fmt', root], root, 30000, signal);
        if (result.code !== 0)
            throw new Error(result.stderr || 'Compiler formatting failed.');
        return await readFile(file, 'utf8');
    }
    finally {
        await rm(root, { recursive: true, force: true });
    }
}
