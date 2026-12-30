import { convertCaughtError, type IAsyncDisposable } from '@idlebox/common';
import { logger } from '@idlebox/cli';
import { execa, type ResultPromise } from 'execa';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createInterface } from 'node:readline';

const TUNNEL_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const TRAILING_SLASHES = /\/+$/;

export interface ICloudflaredTunnelOptions {
	readonly port: number;
	readonly onNotify: () => void;
	readonly registerNotifyUrl: (url: string) => Promise<void>;
	readonly unregister: () => Promise<void>;
	readonly cloudflaredPath?: string;
	readonly startupTimeoutMs?: number;
}

/**
 * 启动本地 HTTP 通知服务与 cloudflared 子进程
 * cloudflared quick tunnel 给出的公网地址会注册到 Worker，收到通知时提前触发轮询
 */
export class CloudflaredTunnel implements IAsyncDisposable {
	private server: Server | undefined;
	private process: ResultPromise<{ reject: false }> | undefined;
	private notifyUrl: string | undefined;
	private started = false;

	constructor(private readonly options: ICloudflaredTunnelOptions) {}

	/** 本地通知服务实际监听的端口 */
	get port(): number | undefined {
		const address = this.server?.address();
		return address && typeof address === 'object' ? address.port : undefined;
	}

	async start(): Promise<string> {
		if (this.started) throw new Error('隧道已经启动');
		this.started = true;
		await this.startLocalServer();
		const server = this.server;
		if (!server) throw new Error('本地通知服务未启动');
		const port = (server.address() as AddressInfo).port;
		const url = await this.startCloudflared(port);
		this.notifyUrl = `${url}/notify`;
		await this.options.registerNotifyUrl(this.notifyUrl);
		logger.info`consumer: cloudflared 隧道就绪 ${this.notifyUrl}`;
		return this.notifyUrl;
	}

	private async startLocalServer(): Promise<void> {
		const server = createServer((request, response) => {
			const path = new URL(request.url ?? '/', 'http://localhost').pathname;
			if (request.method !== 'POST' || (path !== '/notify' && path !== '/')) {
				response.writeHead(404).end();
				return;
			}
			request.resume();
			request.on('end', () => {
				this.options.onNotify();
				response.writeHead(204).end();
			});
		});
		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(this.options.port, '127.0.0.1', () => {
				server.off('error', reject);
				resolve();
			});
		});
		this.server = server;
	}

	private async startCloudflared(port: number): Promise<string> {
		const timeoutMs = this.options.startupTimeoutMs ?? 30_000;
		const child = execa(this.options.cloudflaredPath ?? 'cloudflared', ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
			reject: false,
			stderr: 'pipe',
			stdout: 'pipe',
		});
		this.process = child as ResultPromise<{ reject: false }>;
		// 及时消费 stdout，防止子进程阻塞
		child.stdout?.resume();
		const stderr = child.stderr;
		if (!stderr) throw new Error('cloudflared 未提供 stderr 管道');

		return new Promise<string>((resolve, reject) => {
			let settled = false;
			const finish = (error: Error | null, url?: string) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				if (error) reject(error);
				else if (url) resolve(url);
				else reject(new Error('cloudflared 未返回地址'));
			};
			const timer = setTimeout(() => finish(new Error(`等待 cloudflared 地址超时(${timeoutMs}ms)`)), timeoutMs);

			const lines = createInterface({ input: stderr });
			void (async () => {
				for await (const line of lines) {
					const match = TUNNEL_URL.exec(line);
					if (match && !settled) {
						finish(null, match[0].replace(TRAILING_SLASHES, ''));
					}
				}
			})();
			void child.then((result) => {
				if (!settled) {
					const detail = result.stderr ? String(result.stderr).slice(-300) : '';
					finish(new Error(`cloudflared 提前退出: ${detail}`));
				} else if (typeof result.exitCode === 'number' && result.exitCode !== 0) {
					logger.warn`consumer: cloudflared 退出 code<${result.exitCode}>`;
				}
			});
		});
	}

	async stop(): Promise<void> {
		if (!this.started) return;
		this.started = false;
		try {
			await this.options.unregister();
		} catch (error: unknown) {
			logger.warn`consumer: 注销隧道地址失败 ${convertCaughtError(error)}`;
		}
		if (this.process) {
			this.process.kill('SIGTERM');
			this.process = undefined;
		}
		if (this.server) {
			const server = this.server;
			this.server = undefined;
			await new Promise<void>((resolve) => server.close(() => resolve()));
		}
		this.notifyUrl = undefined;
	}

	async dispose(): Promise<void> {
		await this.stop();
	}
}
