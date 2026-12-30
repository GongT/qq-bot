import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CursorStore } from './cursor.js';

async function tempFile(name: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'qq-bot-cursor-'));
	return join(dir, name);
}

describe('CursorStore', () => {
	it('文件不存在时从 0 开始，保存后可被新实例读取', async () => {
		const file = await tempFile('cursor.txt');
		const store = new CursorStore(file);
		expect(await store.load()).toBe(0);
		await store.save(42);
		expect((await readFile(file, 'utf8')).trim()).toBe('42');
		expect(await new CursorStore(file).load()).toBe(42);
	});

	it('拒绝无效内容', async () => {
		const file = await tempFile('cursor.txt');
		await writeFile(file, 'abc\n', 'utf8');
		await expect(new CursorStore(file).load()).rejects.toThrow(/游标文件内容无效/);
	});
});
