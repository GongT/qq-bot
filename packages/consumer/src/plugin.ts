import { logger } from '@idlebox/cli';
import type { IPackageJson } from '@idlebox/common';
import { shutdown } from '@idlebox/node';
import { PluginContext } from './context-impl.js';
import type { Daemon } from './daemon.js';

export class Plugin {
	private readonly module: any;
	constructor(
		public readonly packageJson: IPackageJson,
		public readonly root: string,
	) {
		this.module = import(root);
	}

	async start(daemon: Daemon) {
		const context = new PluginContext(daemon);
		if (!this.module.activate) throw new Error(`没有导出activate函数(${this.root})`);
		try {
			await this.module.activate(context);
		} catch (e) {
			logger.error(`插件激活失败(${this.root}): ${e}`);
			shutdown(1);
		}
	}

	async stop() {
		try {
			await this.module.deactivate?.();
		} catch (e) {
			logger.warn(`插件停用失败(${this.root}): ${e}`);
		}
	}
}
