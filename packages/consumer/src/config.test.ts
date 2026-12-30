import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { configBoolean, configNumber, configString, configStringList, readConfigFile } from './config.js';

async function tempFile(name: string, content: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'qq-bot-config-'));
	const file = join(dir, name);
	await writeFile(file, content, 'utf8');
	return file;
}

describe('readConfigFile', () => {
	it('读取 YAML 配置', async () => {
		const file = await tempFile('config.yaml', 'worker-url: https://example.com\ninterval: 12\nplugin:\n  - ./a\n  - ./b\n');
		const config = await readConfigFile(file);
		expect(configString(config, 'worker-url')).toBe('https://example.com');
		expect(configNumber(config, 'interval')).toBe(12);
		expect(configStringList(config, 'plugin')).toEqual(['./a', './b']);
	});

	it('读取 JSON 配置并把驼峰键名转成命令行写法', async () => {
		const file = await tempFile('config.json', JSON.stringify({ workerUrl: 'https://example.com', noTunnel: true }));
		const config = await readConfigFile(file);
		expect(configString(config, 'worker-url')).toBe('https://example.com');
		expect(configBoolean(config, 'no-tunnel')).toBe(true);
	});

	it('空配置和空值视为没有配置', async () => {
		const file = await tempFile('config.yaml', 'worker-url:\nproxy: null\n');
		const config = await readConfigFile(file);
		expect(configString(config, 'worker-url')).toBeUndefined();
		expect(configString(config, 'proxy')).toBeUndefined();
	});

	it('单值 plugin 视为列表', async () => {
		const file = await tempFile('config.json', JSON.stringify({ plugin: './a' }));
		const config = await readConfigFile(file);
		expect(configStringList(config, 'plugin')).toEqual(['./a']);
	});

	it('拒绝未知配置项', async () => {
		const file = await tempFile('config.yaml', 'unknown-option: 1\n');
		await expect(readConfigFile(file, new Set(['worker-url']))).rejects.toThrow(/未知配置项/);
	});

	it('拒绝不支持的扩展名和错误的顶层类型', async () => {
		const txt = await tempFile('config.txt', 'worker-url: x\n');
		await expect(readConfigFile(txt)).rejects.toThrow(/不支持的配置文件类型/);

		const list = await tempFile('config.yaml', '- a\n- b\n');
		await expect(readConfigFile(list)).rejects.toThrow(/名称: 值/);
	});

	it('数值配置项拒绝非整数', async () => {
		const file = await tempFile('config.yaml', 'interval: abc\n');
		const config = await readConfigFile(file);
		expect(() => configNumber(config, 'interval')).toThrow(/必须是整数/);
	});
});
