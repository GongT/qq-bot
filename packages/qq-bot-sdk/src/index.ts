import type { IMyLogger } from '@idlebox/logger';
import { QQBotApiError } from './errors.js';
import { assertUploadResult, buildMarkdownMessage, buildMediaMessage, buildTextMessage, messageTargetPath, uploadBinaryBody, uploadUrlBody } from './media.js';
import { AccessTokenManager, defaultFetch, type FetchLike } from './token.js';
import type { IQQFileUploadResult, IQQMessage, IQQMessageCommon, IQQTarget, IQQUploadMediaOptions } from './types.js';
import { QQBotWebhook, type IQQWebhookOptions } from './webhook.js';

export interface IBotSdkOptions {
	readonly logger?: IMyLogger;
	/** QQ API 根地址，默认 https://api.sgroup.qq.com */
	readonly baseUrl?: string;
	/** access_token 获取地址，默认 https://bots.qq.com/app/getAppAccessToken */
	readonly tokenUrl?: string;
	readonly appId: string;
	readonly clientSecret: string;
	/** Webhook 签名密钥(BotSecret)，未填写时使用 clientSecret */
	readonly botSecret?: string;
	readonly fetch?: FetchLike;
	readonly now?: () => number;
	readonly tokenRefreshAheadMs?: number;
}

export interface IQQApiRequestOptions {
	readonly query?: Record<string, string | number | undefined>;
	/** JSON 请求体，发送时自动序列化 */
	readonly body?: unknown;
	/** 已序列化的请求体(multipart 或原始 JSON)，与 body 二选一 */
	readonly rawBody?: RequestInit['body'];
	readonly headers?: Record<string, string>;
}

const DEFAULT_BASE_URL = 'https://api.sgroup.qq.com';
const TRAILING_SLASHES = /\/+$/;

/** QQ 机器人开放接口客户端，所有配置由构造函数注入 */
export class QQBotSDK {
	public readonly tokenManager: AccessTokenManager;
	private readonly baseUrl: string;
	private readonly fetchImpl: FetchLike;
	private readonly logger: IMyLogger | undefined;

	constructor(private readonly options: IBotSdkOptions) {
		this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(TRAILING_SLASHES, '');
		this.fetchImpl = options.fetch ?? defaultFetch;
		this.logger = options.logger;
		this.tokenManager = new AccessTokenManager({
			appId: options.appId,
			clientSecret: options.clientSecret,
			tokenUrl: options.tokenUrl,
			fetch: this.fetchImpl,
			now: options.now,
			refreshAheadMs: options.tokenRefreshAheadMs,
		});
	}

	async request<T = unknown>(method: string, path: string, options: IQQApiRequestOptions = {}): Promise<T> {
		if (!path.startsWith('/')) throw new Error(`QQ API 路径必须以 / 开头: ${path}`);
		const url = new URL(this.baseUrl + path);
		if (options.query) {
			for (const [key, value] of Object.entries(options.query)) {
				if (value !== undefined) url.searchParams.set(key, String(value));
			}
		}

		const token = await this.tokenManager.getToken();
		const headers: Record<string, string> = {
			...options.headers,
			authorization: `QQBot ${token}`,
		};
		let body: RequestInit['body'] = options.rawBody;
		if (body === undefined && options.body !== undefined) {
			body = JSON.stringify(options.body);
			headers['content-type'] ??= 'application/json';
		}

		const response = await this.fetchImpl(url, { method, headers, body });
		const text = await response.text();
		if (!response.ok) {
			let code: number | undefined;
			try {
				const parsed = JSON.parse(text) as { code?: unknown };
				if (typeof parsed.code === 'number') code = parsed.code;
			} catch {
				code = undefined;
			}
			throw new QQBotApiError(`${method} ${path}`, response.status, text, code);
		}

		if (this.logger) this.logger.debug`QQ API 请求成功 ${method} ${path} (${response.status})`;
		if (!text) return undefined as T;
		return JSON.parse(text) as T;
	}

	async sendMessage(target: IQQTarget, message: IQQMessage): Promise<unknown> {
		return this.request('POST', messageTargetPath(target, '/messages'), { body: message });
	}

	async sendText(target: IQQTarget, content: string, common: IQQMessageCommon = {}): Promise<unknown> {
		return this.sendMessage(target, buildTextMessage(content, common));
	}

	async sendMedia(target: IQQTarget, fileInfo: string, common: IQQMessageCommon = {}): Promise<unknown> {
		return this.sendMessage(target, buildMediaMessage(fileInfo, common));
	}

	async sendMarkdown(target: IQQTarget, content: string, common: IQQMessageCommon = {}, media_verify?: boolean) {
		return this.sendMessage(target, buildMarkdownMessage(content, common, media_verify));
	}

	/** 上传本地二进制媒体到 QQ，返回可在消息中引用的 file_info */
	async uploadMedia(target: IQQTarget, blob: Blob, options: IQQUploadMediaOptions = {}): Promise<IQQFileUploadResult> {
		const upload = await uploadBinaryBody(blob, options);
		const result = await this.request<unknown>('POST', messageTargetPath(target, '/files'), {
			rawBody: upload.body,
			headers: upload.headers,
		});
		return assertUploadResult(result, '上传媒体');
	}

	/** 通过 URL 让 QQ 抓取并上传媒体 */
	async uploadMediaByUrl(target: IQQTarget, url: string, options: IQQUploadMediaOptions = {}): Promise<IQQFileUploadResult> {
		const upload = uploadUrlBody(url, options);
		const result = await this.request<unknown>('POST', messageTargetPath(target, '/files'), {
			rawBody: upload.body,
			headers: upload.headers,
		});
		return assertUploadResult(result, '通过 URL 上传媒体');
	}

	createWebhook<T = unknown>(options: Omit<IQQWebhookOptions<T>, 'secret'> = {}): QQBotWebhook<T> {
		const secret = this.options.botSecret ?? this.options.clientSecret;
		return new QQBotWebhook<T>({ ...options, secret });
	}

	/** Webhook 密钥，用于外部校验配置 */
	get botSecret(): string {
		return this.options.botSecret ?? this.options.clientSecret;
	}

	/** 创建并执行 Webhook 处理，便于 Workers 直接转发 Request */
	async handleWebhook<T = unknown>(request: Request, options: Omit<IQQWebhookOptions<T>, 'secret'> = {}): Promise<Response> {
		return this.createWebhook(options).handleRequest(request);
	}
}

export { QQBotApiError, QQBotTokenError } from './errors.js';
export {
	buildMarkdownMessage,
	buildMediaMessage,
	buildTextMessage,
	inferMediaFileKind,
	messageTargetPath,
} from './media.js';
export { AccessTokenManager } from './token.js';
export { QQBotSignature } from './tools/sign.js';
export type * from './types.js';
export { QQBotWebhook } from './webhook.js';
export type { IQQWebhookEvent, IQQWebhookOptions } from './webhook.js';
