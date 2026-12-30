#!/usr/bin/env node
import { app, argv, logger, makeApplication, type IArgsReaderApi } from '@idlebox/cli';
import { shutdown } from '@idlebox/node';
import process from 'node:process';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadServerConfig } from './config.js';
import { AdminNotifier } from './notifier.js';
import { createServer } from './server.js';

const ARGUMENTS: Record<string, { readonly flag: boolean; readonly description: string }> = {
	'--config': { flag: false, description: '配置文件路径(YAML 或 JSON)' },
	'--worker-url': { flag: false, description: '消息投递服务地址' },
	'--psk': { flag: false, description: '消息投递服务预共享密钥' },
};

makeApplication({
	name: 'admin-message-mcp',
	description: '向管理员发送消息的 MCP 服务器',
});

for (const [name, define] of Object.entries(ARGUMENTS)) {
	const names = name.split(' ');
	if (define.flag) argv.flag(names);
	else argv.multiple(names);
}

if (app.showHelp) {
	console.error('用法: admin-message-mcp [选项]...\n');
	for (const [name, define] of Object.entries(ARGUMENTS)) {
		console.error(`  ${name.padEnd(16)} ${define.description}`);
	}
	console.error('\n环境变量: NOTIFY_CONFIG、NOTIFY_WORKER_URL、NOTIFY_WORKER_PSK、NOTIFY_ADMINS');
	shutdown(0);
} else {
	await main(argv).catch((error: unknown) => {
		logger.error`mcp-server: 启动失败 ${error instanceof Error ? error.message : String(error)}`;
		shutdown(1);
	});
}

async function main(args: IArgsReaderApi): Promise<void> {
	const config = await loadServerConfig({
		configFile: args.single(['--config']),
		workerUrl: args.single(['--worker-url']),
		psk: args.single(['--psk']),
	});
	const sender = new AdminNotifier({
		workerUrl: config.workerUrl,
		psk: config.psk,
		admins: config.admins,
	});
	const server = createServer(sender);
	const transport = new StdioServerTransport();
	process.stdin.once('end', () => {
		process.exitCode = 0;
	});
	await server.connect(transport);
	logger.debug`mcp-server: 已连接 stdio 传输，管理员数量=${config.admins.size}`;
}
