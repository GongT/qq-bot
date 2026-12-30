import { logger, makeApplication, type IArgsReaderApi } from '@idlebox/cli';
import { registerGlobalLifecycle, type IPackageJson } from '@idlebox/common';
import { setExitCodeIfNot, shutdown } from '@idlebox/node';
import { dirname, resolve } from 'node:path';
import { Daemon } from './daemon.js';
import { Plugin } from './plugin.js';

makeApplication({
	name: 'consumer',
	description: 'QQ bot consumer',
}).simple(
	{
		usage: '',
		help: '启动消息处理服务器',
		args: {
			'--no-tunnel': {
				description: '不使用隧道(cloudflared)，仅轮询',
				flag: true,
			},
			'--interval': {
				description: '轮询间隔，单位秒',
				flag: false,
			},
			'--plugin': {
				description: '加载客户端实现（至少一个）',
				flag: false,
			},
		},
	},
	main,
);

const pluginRegistry: Plugin[] = [];

async function main(args: IArgsReaderApi) {
	// console.log(args);
	const disableTunnel = args.flag(['--no-tunnel']) > 0;
	const interval = parseInterval(args.single(['--interval']));
	const plugins = args.multiple(['--plugin']);
	logger.debug(`disableTunnel=${disableTunnel}, interval=${interval}, plugins=list<${plugins}>`);

	for (const p of plugins) {
		logger.debug(`读取 ${p}`);
		let pkgJson: IPackageJson, root: string;
		try {
			root = dirname(import.meta.resolve(`${p}/package.json`));
			pkgJson = await import(`${root}/package.json`);
		} catch (e1: any) {
			const path = resolve('.', p, 'package.json');
			try {
				root = dirname(import.meta.resolve(path));
				pkgJson = await import(`${root}/package.json`);
			} catch (e2: any) {
				logger.error(`加载插件 "${p}" 失败`);
				logger.warn(e1.message);
				logger.warn(e2.message);
				shutdown(1);
			}
		}

		pluginRegistry.push(new Plugin(pkgJson, root));
		logger.debug(` - 加载 ${p} 成功`);
	}

	// 1. 启动准备
	const daemon = new Daemon();
	registerGlobalLifecycle(daemon);

	// 2. 启动插件
	for (const p of pluginRegistry) {
		p.start(daemon);
	}

	setExitCodeIfNot(0);
}

function parseInterval(val: string | undefined) {
	if (!val) return 30;

	const r = Number.parseInt(val, 10);
	if (Number.isNaN(r)) {
		throw new TypeError('轮询时间必须是整数');
	}
	return r;
}
