import { logger } from '@idlebox/cli';
import { convertCaughtError, EnhancedAsyncDisposable, parseExportsField, resolveExportPath, type IPackageJson } from '@idlebox/common';
import { shutdown } from '@idlebox/node';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PluginContext } from './context-impl.js';
import type { Daemon } from './daemon.js';

interface IPluginModule {
	activate(context: PluginContext): void | Promise<void>;
	deactivate?(): void | Promise<void>;
}

export class Plugin {
	private module: IPluginModule | undefined;
	private resources?: EnhancedAsyncDisposable;

	constructor(
		public readonly packageJson: IPackageJson,
		public readonly root: string,
	) {}

	async start(daemon: Daemon): Promise<void> {
		if (!this.module) await this.load();

		if (this.resources) {
			throw new Error(`插件已启动`);
		}

		this.resources = new EnhancedAsyncDisposable(`Plugin<${this.packageJson.name}@${this.packageJson.version}>`);

		const module = this.module;
		if (!module) throw new Error(`插件模块未加载(${this.root})`);

		const context = new PluginContext(daemon);
		if (typeof module.activate !== 'function') throw new Error(`插件没有导出 activate 函数(${this.root})`);
		try {
			await module.activate(context);
		} catch (error: unknown) {
			logger.error`插件激活失败(${this.root}): ${convertCaughtError(error)}`;
			shutdown(1);
		}

		this.resources._register({
			dispose: async () => {
				try {
					await this.module?.deactivate?.();
				} catch (error: unknown) {
					logger.warn`插件停用失败(${this.root}): ${convertCaughtError(error)}`;
				}
			},
		});

		daemon._register(this.resources, true);
	}

	stop(): Promise<void> {
		if (!this.module || !this.resources) return Promise.resolve();
		const res = this.resources;
		delete this.resources;
		return res.dispose();
	}

	private async load(): Promise<void> {
		const candidates = [];
		const condition = ['default'];
		const runningFromSource = import.meta.filename.endsWith('.ts');
		if (runningFromSource) {
			condition.unshift('source');
		}
		if (this.packageJson.main) candidates.push(this.packageJson.main);
		candidates.push('lib/index.js', 'src/index.ts');

		const exports = parseExportsField(this.packageJson.exports);
		const entry = resolveExportPath(exports['.'], condition);
		if (entry) {
			candidates.unshift(entry);
		} else {
			logger.warn`package.json中未正确指定入口文件`;
		}

		logger.verbose`consumer: 候选入口: ${candidates}`;
		for (const candidate of candidates) {
			const file = resolve(this.root, candidate);
			try {
				await access(file);
				logger.verbose`consumer: 找到入口 long<${file}>`;
				const loaded = (await import(pathToFileURL(file).href)) as Partial<IPluginModule>;
				this.module = loaded as IPluginModule;
				logger.debug`consumer: 已加载插件模块`;
				return;
			} catch {
				logger.verbose`consumer: 未找到 ${file}`;
				// 尝试下一个候选入口
			}
		}
		throw new Error(`无法找到插件入口(${this.root})`);
	}
}
