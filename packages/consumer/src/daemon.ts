import { convertCaughtError, EnhancedAsyncDisposable, type IDisposable } from '@idlebox/common';
import { logger } from '@idlebox/cli';
import type { IEventHandler } from 'context';
import { CursorStore } from './cursor.js';
import { D1Client } from './d1.js';
import { createFetch, type FetchLike } from './fetch.js';
import { LeaseManager } from './lease.js';
import { EventPoller } from './poller.js';
import { CloudflaredTunnel } from './tunnel.js';
import { WorkerClient } from './worker-client.js';

export interface IDaemonOptions {
	readonly workerUrl: string;
	readonly psk: string;
	readonly accountId: string;
	readonly databaseId: string;
	readonly apiToken: string;
	readonly proxyUrl?: string;
	readonly cursorPath: string;
	readonly ownerId: string;
	readonly intervalMs: number;
	readonly batchSize: number;
	readonly leaseTtlMs: number;
	readonly tunnelEnabled: boolean;
	readonly tunnelPort: number;
	readonly cloudflaredPath?: string;
}

export class Daemon extends EnhancedAsyncDisposable {
	public readonly fetchImpl: FetchLike;
	public readonly workerClient: WorkerClient;
	public readonly d1: D1Client;
	private readonly handlers: IEventHandler[] = [];
	private readonly poller: EventPoller;
	private readonly tunnel: CloudflaredTunnel | undefined;
	private started = false;

	constructor(private readonly options: IDaemonOptions) {
		super('qq-bot-consumer');
		this.fetchImpl = createFetch(options.proxyUrl);
		this.workerClient = new WorkerClient({
			baseUrl: options.workerUrl,
			psk: options.psk,
			fetch: this.fetchImpl,
		});
		this.d1 = new D1Client({
			accountId: options.accountId,
			databaseId: options.databaseId,
			apiToken: options.apiToken,
			fetch: this.fetchImpl,
		});

		const leaseManager = new LeaseManager(this.d1);
		const cursor = new CursorStore(options.cursorPath);
		this.poller = new EventPoller({
			db: this.d1,
			leaseManager,
			cursor,
			getHandlers: () => this.handlers,
			ownerId: options.ownerId,
			pollIntervalMs: options.intervalMs,
			batchSize: options.batchSize,
			leaseTtlMs: options.leaseTtlMs,
		});
		this._register(this.poller);

		if (options.tunnelEnabled) {
			this.tunnel = new CloudflaredTunnel({
				port: options.tunnelPort,
				onNotify: () => this.poller.wake(),
				registerNotifyUrl: (url) => this.workerClient.registerConsumer(options.ownerId, url),
				unregister: () => this.workerClient.unregisterConsumer(options.ownerId),
				cloudflaredPath: options.cloudflaredPath,
			});
			this._register(this.tunnel);
		}
	}

	addEventHandler(handler: IEventHandler): IDisposable {
		this.handlers.push(handler);
		return {
			dispose: () => {
				const index = this.handlers.indexOf(handler);
				if (index >= 0) this.handlers.splice(index, 1);
			},
		};
	}

	async start(): Promise<void> {
		if (this.started) return;
		this.started = true;

		// 触发 Worker 初始化 D1 schema，再开始轮询
		await this.workerClient.health();
		this.poller.start();

		if (this.tunnel) {
			try {
				const notifyUrl = await this.tunnel.start();
				// Worker 只向最近活跃的 consumer 推送通知，这里定期续期注册
				const heartbeat = setInterval(
					() => {
						this.workerClient.registerConsumer(this.options.ownerId, notifyUrl).catch((error: unknown) => {
							logger.warn`consumer: 刷新通知地址注册失败 ${convertCaughtError(error)}`;
						});
					},
					5 * 60 * 1000,
				);
				this._register({ dispose: () => clearInterval(heartbeat) });
			} catch (error: unknown) {
				logger.warn`consumer: cloudflared 隧道启动失败，继续仅轮询 ${error instanceof Error ? error.message : String(error)}`;
			}
		}
		logger.info`consumer: 事件轮询已启动 owner<${this.options.ownerId}> interval<${this.options.intervalMs}ms>`;
	}
}
