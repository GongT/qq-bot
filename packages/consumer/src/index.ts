import { app, argv, logger, makeApplication, type IArgsReaderApi } from '@idlebox/cli';
import { registerGlobalLifecycle } from '@idlebox/common';
import { setExitCodeIfNot, shutdown } from '@idlebox/node';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { EMPTY_CONFIG, readConfigFile } from './config.js';
import { Daemon } from './daemon.js';
import { readOptions, resolvePlugins } from './options.js';
import { Plugin } from './plugin.js';

const ARGUMENTS: Record<string, { readonly flag: boolean; readonly description: string }> = {
	'--config': { flag: false, description: '配置文件路径(YAML 或 JSON)，命令行参数优先级最高' },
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

const CONFIG_KEYS = new Set(
	Object.keys(ARGUMENTS)
		.map((name) => name.slice(2))
		.filter((name) => name !== 'config'),
);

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
	const configPath = args.single(['--config']);
	const config = configPath ? await readConfigFile(configPath, CONFIG_KEYS) : EMPTY_CONFIG;
	const plugins = resolvePlugins(args, config);
	const options = readOptions(args, config);
	logger.debug`consumer: 配置文件 ${config.file || '(无)'} workerUrl=${options.workerUrl} interval=${options.intervalMs} plugins=${plugins}`;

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
