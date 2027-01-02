import type { IMediaReference, IMessageMarkdownOptions, IMessageOptions, IMessageTarget, IUploadedMedia, IUploadMediaOptions } from 'context';
import type { FetchLike } from './fetch.js';

const TRAILING_SLASHES = /\/+$/;

export interface IWorkerClientOptions {
	readonly baseUrl: string;
	readonly psk: string;
	readonly fetch: FetchLike;
}

export interface IWorkerSendMessage extends IMessageMarkdownOptions {
	readonly target: IMessageTarget;

	// 消息内容字段必须有一个，且只能有一个

	readonly content?: string;
	readonly markdown?: string;
	readonly media?: IMediaReference;

	readonly msgId?: string;
	readonly msgSeq?: number;
}

export class WorkerClientError extends Error {
	public readonly status: number | undefined;

	constructor(message: string, status?: number) {
		super(message);
		this.name = 'WorkerClientError';
		this.status = status;
	}
}

/** Consumer 与 Worker 之间的 HTTP 客户端，所有 QQ API 交互都经由 Worker */
export class WorkerClient {
	private readonly baseUrl: string;

	constructor(private readonly options: IWorkerClientOptions) {
		this.baseUrl = options.baseUrl.replace(TRAILING_SLASHES, '');
	}

	async health(): Promise<void> {
		await this.requestJson('/api/health', { method: 'GET' }).catch(() => undefined);
	}

	async sendMessage(message: IWorkerSendMessage): Promise<Record<string, unknown>> {
		const { target, ...fields } = message;
		return this.requestJson('/api/send', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ ...target, ...fields }),
		});
	}

	async sendText(target: IMessageTarget, content: string, options: IMessageOptions = {}): Promise<Record<string, unknown>> {
		return this.sendMessage({ target, content, ...options });
	}

	async sendMedia(target: IMessageTarget, media: IMediaReference, options: IMessageOptions = {}): Promise<Record<string, unknown>> {
		return this.sendMessage({ target, media, ...options });
	}

	async sendMarkdown(target: IMessageTarget, content: string, options: IMessageOptions & IMessageMarkdownOptions = {}): Promise<Record<string, unknown>> {
		return this.sendMessage({ target, markdown: content, ...options });
	}

	async uploadMedia(data: Blob, options: IUploadMediaOptions = {}): Promise<IUploadedMedia> {
		const form = new FormData();
		const contentType = options.contentType ?? data.type;
		const blob = contentType ? new Blob([data], { type: contentType }) : data;
		form.append('file', blob, options.filename ?? 'media');
		const result = await this.requestJson<IUploadedMedia>('/api/media', { method: 'POST', body: form });
		if (!result || typeof result.id !== 'string') throw new WorkerClientError('Worker 上传媒体响应无效');
		return result;
	}

	async downloadMedia(id: string): Promise<Response> {
		const response = await this.options.fetch(`${this.baseUrl}/media/${encodeURIComponent(id)}`, { method: 'GET' });
		if (!response.ok) throw new WorkerClientError(`下载媒体失败: HTTP ${response.status}`, response.status);
		return response;
	}

	private async requestJson<T = Record<string, unknown>>(path: string, init: RequestInit): Promise<T> {
		const headers = new Headers(init.headers);
		headers.set('authorization', `Bearer ${this.options.psk}`);
		const response = await this.options.fetch(`${this.baseUrl}${path}`, { ...init, headers });
		const text = await response.text();
		let payload: unknown;
		try {
			payload = text ? JSON.parse(text) : undefined;
		} catch {
			payload = undefined;
		}
		if (!response.ok) {
			const message = typeof payload === 'object' && payload !== null && 'error' in payload ? String((payload as { error: unknown }).error) : text.slice(0, 300);
			throw new WorkerClientError(`Worker 请求失败(${path}): HTTP ${response.status} ${message}`, response.status);
		}
		if (payload && typeof payload === 'object' && 'data' in payload) {
			return (payload as { data: T }).data;
		}
		return payload as T;
	}
}
