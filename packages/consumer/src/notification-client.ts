import { logger } from '@idlebox/cli';
import { convertCaughtError, type IAsyncDisposable } from '@idlebox/common';
import { ProxyAgent, WebSocket } from 'undici';

const TRAILING_SLASHES = /\/+$/;
const HEARTBEAT_INTERVAL_MS = 25_000;
const CONNECTION_TIMEOUT_MS = 15_000;
const HEARTBEAT_TIMEOUT_MS = 10_000;
const MAX_RETRY_MS = 30_000;

export class NotificationClient implements IAsyncDisposable {
	private readonly url: URL;
	private readonly proxy: ProxyAgent | undefined;
	private socket: WebSocket | undefined;
	private retryTimer: ReturnType<typeof setTimeout> | undefined;
	private heartbeatTimer: ReturnType<typeof setTimeout> | undefined;
	private timeoutTimer: ReturnType<typeof setTimeout> | undefined;
	private retryDelay = 1000;
	private active = false;

	constructor(
		workerUrl: string,
		private readonly psk: string,
		proxyUrl: string | undefined,
		private readonly wake: () => void,
	) {
		this.url = new URL(workerUrl);
		if (this.url.protocol !== 'https:') throw new TypeError('consumer: Worker 通知地址必须使用 HTTPS');
		this.url.protocol = 'wss:';
		this.url.pathname = `${this.url.pathname.replace(TRAILING_SLASHES, '')}/api/notifications`;
		this.url.search = '';
		this.url.hash = '';
		this.proxy = proxyUrl ? new ProxyAgent(proxyUrl) : undefined;
	}

	start(): void {
		if (this.active) return;
		this.active = true;
		this.connect();
	}

	async dispose(): Promise<void> {
		this.active = false;
		this.clearTimers();
		const socket = this.socket;
		this.socket = undefined;
		socket?.close();
		await this.proxy?.destroy();
	}

	private connect(): void {
		if (!this.active) return;
		let socket: WebSocket;
		try {
			socket = new WebSocket(this.url, {
				headers: { authorization: `Bearer ${this.psk}` },
				dispatcher: this.proxy,
			});
		} catch (error: unknown) {
			logger.warn`consumer: 建立通知连接失败 ${convertCaughtError(error)}`;
			this.scheduleRetry();
			return;
		}
		this.socket = socket;
		this.timeoutTimer = setTimeout(() => this.disconnect(socket, '连接超时'), CONNECTION_TIMEOUT_MS);
		socket.addEventListener('open', () => {
			if (socket !== this.socket) return;
			this.clearTimers();
			this.retryDelay = 1000;
			logger.info`consumer: 通知连接已建立`;
			this.wake();
			this.scheduleHeartbeat(socket);
		});
		socket.addEventListener('message', (event) => {
			if (socket !== this.socket) return;
			if (event.data === '') {
				this.wake();
			} else if (event.data === 'pong' && this.timeoutTimer) {
				clearTimeout(this.timeoutTimer);
				this.timeoutTimer = undefined;
				this.scheduleHeartbeat(socket);
			} else {
				logger.warn`consumer: 收到无效的通知消息`;
			}
		});
		socket.addEventListener('error', (event) => {
			this.disconnect(socket, `连接错误: ${event.message || '未知错误'}`);
		});
		socket.addEventListener('close', (event) => {
			this.disconnect(socket, `连接关闭: ${event.code} ${event.reason}`);
		});
	}

	private scheduleHeartbeat(socket: WebSocket): void {
		this.heartbeatTimer = setTimeout(() => {
			this.heartbeatTimer = undefined;
			if (socket !== this.socket) return;
			try {
				socket.send('ping');
				this.timeoutTimer = setTimeout(() => this.disconnect(socket, '心跳超时'), HEARTBEAT_TIMEOUT_MS);
			} catch (error: unknown) {
				this.disconnect(socket, `心跳发送失败: ${convertCaughtError(error).message}`);
			}
		}, HEARTBEAT_INTERVAL_MS);
	}

	private disconnect(socket: WebSocket, reason: string): void {
		if (socket !== this.socket) return;
		logger.warn`consumer: 通知${reason}`;
		this.socket = undefined;
		this.clearTimers();
		socket.close();
		this.scheduleRetry();
	}

	private scheduleRetry(): void {
		if (!this.active) return;
		const delay = this.retryDelay * (0.5 + Math.random() * 0.5);
		this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
		this.retryTimer = setTimeout(() => {
			this.retryTimer = undefined;
			this.connect();
		}, delay);
	}

	private clearTimers(): void {
		if (this.retryTimer) clearTimeout(this.retryTimer);
		if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
		if (this.timeoutTimer) clearTimeout(this.timeoutTimer);
		this.retryTimer = undefined;
		this.heartbeatTimer = undefined;
		this.timeoutTimer = undefined;
	}
}
