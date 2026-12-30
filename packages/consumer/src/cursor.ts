import { convertCaughtError } from '@idlebox/common';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const DIGITS = /^\d+$/;

/** 每个 consumer 实例独立的游标文本文件 */
export class CursorStore {
	private value: number | undefined;

	constructor(private readonly filePath: string) {}

	async load(): Promise<number> {
		if (this.value !== undefined) return this.value;
		try {
			const text = (await readFile(this.filePath, 'utf8')).trim();
			if (!DIGITS.test(text)) throw new Error(`游标文件内容无效(${this.filePath}): ${text.slice(0, 50)}`);
			this.value = Number.parseInt(text, 10);
		} catch (error: unknown) {
			const err = convertCaughtError(error) as NodeJS.ErrnoException;
			if (err.code !== 'ENOENT') throw err;
			this.value = 0;
		}
		return this.value;
	}

	async save(id: number): Promise<void> {
		this.value = id;
		await mkdir(dirname(this.filePath), { recursive: true });
		const temp = `${this.filePath}.${process.pid}.tmp`;
		await writeFile(temp, `${id}\n`, 'utf8');
		await rename(temp, this.filePath);
	}

	get current(): number | undefined {
		return this.value;
	}
}
