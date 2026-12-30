import { app, argv, logger, makeApplication, type IArgsReaderApi } from '@idlebox/cli';
import { registerGlobalLifecycle } from '@idlebox/common';
import { setExitCodeIfNot, shutdown } from '@idlebox/node';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { hostname } from 'node:os';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { Daemon, type IDaemonOptions } from './daemon.js';
import { Plugin } from './plugin.js';

const ARGUMENTS: Record<string, { readonly flag: boolean; readonly description: string }> = {
	'--no-tunnel': { flag: true, description: '不使用隧道(cloudflared)，仅轮询' },
	'--interval': { flag: false, description: '轮询间隔，单位秒' },
	'--plugin': { flag: false, description: '加载客户端实现（至少一个）' },
	'--worker-url': { flag: false, description: 'Worker 地址' },
	'--psk': { flag: false, description: 'Worker 预共享密钥' },
	'--d1-account-id': { flag: false, description: 'Cloudflare 账户 ID' },
	'--d1-database-id': { flag: false, description: 'D1 数据库 ID' },
	'--cf-api-token': { flag: false, description: 'Cloudflare API Token(D1 读写权限)' },
	'--proxy': { flag: false, description: '发往 Cloudflare 的代理地址' },
	'--cursor': { flag: false, description: '游标文本文件(每个实例独立)' },
	'--owner-id': { flag: false, description: '实例标识，默认自动生成' },
	'--batch-size': { flag: false, description: '每次读取的事件数，默认 50' },
	'--lease-seconds': { flag: false, description: '租约时长，单位秒，默认 60' },
	'--tunnel-port': { flag: false, description: '本地通知服务监听端口，0 表示随机' },
	'--cloudflared': { flag: false, description: 'cloudflared 可执行文件路径' },
};

makeApplication({
	name: 'consumer',
	description: 'QQ bot consumer',
});

const pluginRegistry: Plugin[] = [];

for (const [name, define] of Object.entries(ARGUMENTS)) {
	const names = name.split(' ');
	if (define.flag) argv.flag(names);
	else argv.multiple(names);
}

if (app.showHelp) {
	console.error('用法: consumer [选项]...\n');
	for (const [name, define] of Object.entries(ARGUMENTS)) {
		console.error(`  ${name.padEnd(20)} ${define.description}`);
	}
	shutdown(0);
} else {
	await main(argv).catch((error: unknown) => {
		logger.error`consumer: 启动失败 ${error instanceof Error ? error.message : String(error)}`;
		shutdown(1);
	});
}

async function main(args: IArgsReaderApi) {
	const disableTunnel = args.flag(['--no-tunnel']) > 0;
	const plugins = args.multiple(['--plugin']);
	const intervalSeconds = parseNumber(args.single(['--interval']), 30, '轮询间隔');
	const options = readOptions(args, disableTunnel, intervalSeconds);
	logger.debug`consumer: 配置 workerUrl=${options.workerUrl} interval=${intervalSeconds} plugins=${plugins}`;

	for (const p of plugins) {
		pluginRegistry.push(await loadPlugin(p));
	}

	const daemon = new Daemon(options);
	registerGlobalLifecycle(daemon);

	for (const plugin of pluginRegistry) {
		await plugin.start(daemon);
	}
	await daemon.start();
	setExitCodeIfNot(0);
}

function readOptions(args: IArgsReaderApi, disableTunnel: boolean, intervalSeconds: number): IDaemonOptions {
	const env = process.env;
	const ownerId = args.single(['--owner-id']) ?? `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
	const batchSize = parseNumber(args.single(['--batch-size']), 50, '批量大小', 1, 500);
	const leaseSeconds = parseNumber(args.single(['--lease-seconds']), 60, '租约时长', 5, 3600);
	const tunnelPort = parseNumber(args.single(['--tunnel-port']), 0, '通知端口', 0, 65535);
	return {
		workerUrl: requireValue(args.single(['--worker-url']) ?? env.WORKER_URL, '--worker-url / WORKER_URL'),
		psk: requireValue(args.single(['--psk']) ?? env.WORKER_PSK, '--psk / WORKER_PSK'),
		accountId: requireValue(args.single(['--d1-account-id']) ?? env.CLOUDFLARE_ACCOUNT_ID, '--d1-account-id / CLOUDFLARE_ACCOUNT_ID'),
		databaseId: requireValue(args.single(['--d1-database-id']) ?? env.CLOUDFLARE_DATABASE_ID, '--d1-database-id / CLOUDFLARE_DATABASE_ID'),
		apiToken: requireValue(args.single(['--cf-api-token']) ?? env.CLOUDFLARE_API_TOKEN, '--cf-api-token / CLOUDFLARE_API_TOKEN'),
		proxyUrl: args.single(['--proxy']) ?? env.QQ_BOT_PROXY,
		cursorPath: resolve(args.single(['--cursor']) ?? './consumer-cursor.txt'),
		ownerId,
		intervalMs: intervalSeconds * 1000,
		batchSize,
		leaseTtlMs: leaseSeconds * 1000,
		tunnelEnabled: !disableTunnel,
		tunnelPort,
		cloudflaredPath: args.single(['--cloudflared']),
	};
}

function requireValue(value: string | undefined, name: string): string {
	if (!value) {
		logger.error`consumer: 缺少配置 ${name}`;
		shutdown(1);
	}
	return value;
}

function parseNumber(raw: string | undefined, fallback: number, label: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
	if (!raw) return fallback;
	const parsed = Number.parseInt(raw, 10);
	if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
		throw new TypeError(`${label}必须是 ${min}~${max} 的整数`);
	}
	return parsed;
}

async function loadPlugin(name: string): Promise<Plugin> {
	const require = createRequire(import.meta.url);
	let packagePath: string;
	try {
		if (name.startsWith('.') || name.startsWith('/')) {
			packagePath = resolve(process.cwd(), name, 'package.json');
		} else {
			packagePath = require.resolve(`${name}/package.json`);
		}
		const packageJson = JSON.parse(await readFile(packagePath, 'utf8'));
		logger.debug`consumer: 加载插件 ${name} -> ${packagePath}`;
		return new Plugin(packageJson, dirname(packagePath));
	} catch (error: unknown) {
		logger.error`consumer: 加载插件 "${name}" 失败 ${error instanceof Error ? error.message : String(error)}`;
		shutdown(1);
	}
}
