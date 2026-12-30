import { createArgsReader } from '@idlebox/cli';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IConfigData } from './config.js';
import { readOptions, resolvePlugins } from './options.js';

const BASE_CONFIG: IConfigData = {
	file: '/tmp/config.yaml',
	values: new Map<string, unknown>([
		['worker-url', 'https://config.example.com'],
		['psk', 'config-psk'],
		['d1-account-id', 'config-account'],
		['d1-database-id', 'config-db'],
		['cf-api-token', 'config-token'],
		['interval', 12],
		['batch-size', 20],
		['lease-seconds', 90],
		['no-tunnel', true],
		['plugin', ['./config-plugin']],
	]),
};

const BASE_ENV = {
	WORKER_URL: 'https://env.example.com',
	WORKER_PSK: 'env-psk',
	CLOUDFLARE_ACCOUNT_ID: 'env-account',
	CLOUDFLARE_DATABASE_ID: 'env-db',
	CLOUDFLARE_API_TOKEN: 'env-token',
};

describe('readOptions', () => {
	it('命令行参数高于环境变量和配置文件', () => {
		const args = createArgsReader(['--worker-url', 'https://cli.example.com', '--psk', 'cli-psk', '--interval', '7']);
		const options = readOptions(args, BASE_CONFIG, BASE_ENV);
		expect(options.workerUrl).toBe('https://cli.example.com');
		expect(options.psk).toBe('cli-psk');
		expect(options.intervalMs).toBe(7000);
	});

	it('环境变量高于配置文件', () => {
		const args = createArgsReader([]);
		const options = readOptions(args, BASE_CONFIG, BASE_ENV);
		expect(options.workerUrl).toBe('https://env.example.com');
		expect(options.accountId).toBe('env-account');
	});

	it('没有命令行参数和环境变量时使用配置文件', () => {
		const args = createArgsReader([]);
		const options = readOptions(args, BASE_CONFIG, {});
		expect(options.workerUrl).toBe('https://config.example.com');
		expect(options.apiToken).toBe('config-token');
		expect(options.intervalMs).toBe(12000);
		expect(options.batchSize).toBe(20);
		expect(options.leaseTtlMs).toBe(90000);
		expect(options.tunnelEnabled).toBe(false);
	});

	it('配置文件也没有时使用默认值', () => {
		const args = createArgsReader([
			'--worker-url',
			'https://cli.example.com',
			'--psk',
			'cli-psk',
			'--d1-account-id',
			'cli-account',
			'--d1-database-id',
			'cli-db',
			'--cf-api-token',
			'cli-token',
		]);
		const options = readOptions(args, { file: '', values: new Map() }, {});
		expect(options.intervalMs).toBe(30000);
		expect(options.batchSize).toBe(50);
		expect(options.leaseTtlMs).toBe(60000);
		expect(options.tunnelEnabled).toBe(true);
		expect(options.tunnelPort).toBe(0);
		expect(options.cursorPath).toBe(resolve('./consumer-cursor.txt'));
	});

	it('缺少必填项时报告名称', () => {
		const args = createArgsReader([]);
		expect(() => readOptions(args, { file: '', values: new Map() }, {})).toThrow(/缺少配置/);
	});
});

describe('resolvePlugins', () => {
	it('命令行 --plugin 覆盖配置文件', () => {
		const args = createArgsReader(['--plugin', './cli-plugin']);
		expect(resolvePlugins(args, BASE_CONFIG)).toEqual(['./cli-plugin']);
	});

	it('没有命令行参数时使用配置文件', () => {
		const args = createArgsReader([]);
		expect(resolvePlugins(args, BASE_CONFIG)).toEqual(['./config-plugin']);
	});
});
