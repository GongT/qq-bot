import type { IRecipientTarget } from './config.js';

export type FetchLike = (input: Parameters<typeof fetch>[0] | URL, init?: RequestInit) => Promise<Response>;

export interface IMessageSender {
	send(admin: string, message: string): Promise<void>;
}

const TRAILING_SLASHES = /\/+$/;
const REQUEST_TIMEOUT_MS = 30_000;

export interface IAdminNotifierOptions {
	readonly workerUrl: string;
	readonly psk: string;
	readonly admins: ReadonlyMap<string, IRecipientTarget>;
	readonly fetch?: FetchLike;
}

export class UnknownAdminError extends Error {
	constructor(admin: string) {
		super(`未找到管理员: ${admin}`);
		this.name = 'UnknownAdminError';
	}
}

export class MessageDeliveryError extends Error {
	public readonly status: number;
	public readonly detail: string;

	constructor(status: number, detail: string) {
		super(`消息发送失败(HTTP ${status})`);
		this.name = 'MessageDeliveryError';
		this.status = status;
		this.detail = detail;
	}
}

/** 将管理员名称转换为内部发送目标并调用投递接口 */
export class AdminNotifier implements IMessageSender {
	private readonly fetchImpl: FetchLike;
	private readonly baseUrl: string;

	constructor(private readonly options: IAdminNotifierOptions) {
		this.fetchImpl = options.fetch ?? fetch;
		this.baseUrl = options.workerUrl.replace(TRAILING_SLASHES, '');
	}

	async send(admin: string, message: string): Promise<void> {
		const target = this.options.admins.get(admin);
		if (!target) throw new UnknownAdminError(admin);

		const response = await this.fetchImpl(`${this.baseUrl}/api/send`, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${this.options.psk}`,
				'content-type': 'application/json',
			},
			body: JSON.stringify({ ...target, content: message }),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => '');
			throw new MessageDeliveryError(response.status, detail.slice(0, 500));
		}
		// 释放响应体
		await response.text().catch(() => '');
	}
}
