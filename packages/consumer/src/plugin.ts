import { convertCaughtError } from '@idlebox/common';
import { logger } from '@idlebox/cli';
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

interface IPluginPackageJson {
	readonly name?: string;
	readonly main?: string;
	readonly exports?: unknown;
}

export class Plugin {
	private module: IPluginModule | undefined;

	constructor(
		public readonly packageJson: IPluginPackageJson,
		public readonly root: string,
	) {}

	async start(daemon: Daemon): Promise<void> {
		if (!this.module) await this.load();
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
	}

	async stop(): Promise<void> {
		try {
			await this.module?.deactivate?.();
		} catch (error: unknown) {
			logger.warn`插件停用失败(${this.root}): ${convertCaughtError(error)}`;
		}
	}

	private async load(): Promise<void> {
		const candidates: string[] = [];
		const exportsField = this.packageJson.exports;
		const entry = exportsField && typeof exportsField === 'object' ? (exportsField as Record<string, unknown>)['.'] : undefined;
		const runningFromSource = import.meta.filename.endsWith('.ts');
		const addEntry = (value: unknown) => {
			if (typeof value === 'string') candidates.push(value);
		};
		if (typeof entry === 'string') {
			addEntry(entry);
		} else if (entry && typeof entry === 'object') {
			const entryRecord = entry as { default?: unknown; source?: unknown };
			// vite-node 等源码运行环境优先加载 source；构建产物环境优先加载 default
			if (runningFromSource) {
				addEntry(entryRecord.source);
				addEntry(entryRecord.default);
			} else {
				addEntry(entryRecord.default);
				addEntry(entryRecord.source);
			}
		}
		if (this.packageJson.main) candidates.push(this.packageJson.main);
		candidates.push('lib/index.js', 'src/index.ts');

		for (const candidate of candidates) {
			const file = resolve(this.root, candidate);
			try {
				await access(file);
				const loaded = (await import(pathToFileURL(file).href)) as Partial<IPluginModule>;
				this.module = loaded as IPluginModule;
				logger.debug`consumer: 已加载插件模块 ${file}`;
				return;
			} catch {
				// 尝试下一个候选入口
			}
		}
		throw new Error(`无法找到插件入口(${this.root})`);
	}
}
