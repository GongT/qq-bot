import type { IArgsReaderApi } from '@idlebox/cli';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { resolve } from 'node:path';
import process from 'node:process';
import { configBoolean, configNumber, configString, configStringList, type IConfigData } from './config.js';
import type { IDaemonOptions } from './daemon.js';

type EnvSource = Readonly<Record<string, string | undefined>>;

/**
 * 命令行上的 --plugin 会覆盖配置文件里的 plugin 列表
 */
export function resolvePlugins(args: IArgsReaderApi, config: IConfigData): string[] {
	const fromCommandLine = args.multiple(['--plugin']);
	if (fromCommandLine.length > 0) return fromCommandLine;
	return configStringList(config, 'plugin') ?? [];
}

/**
 * 优先级: 命令行参数 > 环境变量 > 配置文件 > 默认值
 */
export function readOptions(args: IArgsReaderApi, config: IConfigData, env: EnvSource = process.env): IDaemonOptions {
	const intervalSeconds = parseNumber(pick<string | number>(args.single(['--interval']), configNumber(config, 'interval')), 30, '轮询间隔');
	const ownerId = pick(args.single(['--owner-id']), configString(config, 'owner-id')) ?? `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
	const batchSize = parseNumber(pick<string | number>(args.single(['--batch-size']), configNumber(config, 'batch-size')), 50, '批量大小', 1, 500);
	const leaseSeconds = parseNumber(pick<string | number>(args.single(['--lease-seconds']), configNumber(config, 'lease-seconds')), 60, '租约时长', 5, 3600);
	const tunnelPort = parseNumber(pick<string | number>(args.single(['--tunnel-port']), configNumber(config, 'tunnel-port')), 0, '通知端口', 0, 65535);
	const disableTunnel = args.flag(['--no-tunnel']) > 0 || (configBoolean(config, 'no-tunnel') ?? false);

	return {
		workerUrl: requireValue(pick(args.single(['--worker-url']), env.WORKER_URL, configString(config, 'worker-url')), '--worker-url / WORKER_URL / 配置 worker-url'),
		psk: requireValue(pick(args.single(['--psk']), env.WORKER_PSK, configString(config, 'psk')), '--psk / WORKER_PSK / 配置 psk'),
		accountId: requireValue(
			pick(args.single(['--d1-account-id']), env.CLOUDFLARE_ACCOUNT_ID, configString(config, 'd1-account-id')),
			'--d1-account-id / CLOUDFLARE_ACCOUNT_ID / 配置 d1-account-id',
		),
		databaseId: requireValue(
			pick(args.single(['--d1-database-id']), env.CLOUDFLARE_DATABASE_ID, configString(config, 'd1-database-id')),
			'--d1-database-id / CLOUDFLARE_DATABASE_ID / 配置 d1-database-id',
		),
		apiToken: requireValue(
			pick(args.single(['--cf-api-token']), env.CLOUDFLARE_API_TOKEN, configString(config, 'cf-api-token')),
			'--cf-api-token / CLOUDFLARE_API_TOKEN / 配置 cf-api-token',
		),
		proxyUrl: pick(args.single(['--proxy']), env.QQ_BOT_PROXY, configString(config, 'proxy')),
		cursorPath: resolve(pick(args.single(['--cursor']), configString(config, 'cursor')) ?? './consumer-cursor.txt'),
		ownerId,
		intervalMs: intervalSeconds * 1000,
		batchSize,
		leaseTtlMs: leaseSeconds * 1000,
		tunnelEnabled: !disableTunnel,
		tunnelPort,
		cloudflaredPath: pick(args.single(['--cloudflared']), configString(config, 'cloudflared')),
	};
}

function pick<T>(...values: readonly (T | undefined)[]): T | undefined {
	for (const value of values) {
		if (value !== undefined) return value;
	}
	return undefined;
}

function requireValue(value: string | undefined, name: string): string {
	if (!value) {
		throw new TypeError(`缺少配置 ${name}`);
	}
	return value;
}

function parseNumber(raw: string | number | undefined, fallback: number, label: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
	if (raw === undefined || raw === '') return fallback;
	const parsed = typeof raw === 'number' ? raw : Number.parseInt(raw, 10);
	if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
		throw new TypeError(`${label}必须是 ${min}~${max} 的整数`);
	}
	return parsed;
}
