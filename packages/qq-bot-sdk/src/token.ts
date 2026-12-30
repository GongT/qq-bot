import { QQBotTokenError } from './errors.js';

export type FetchLike = (input: Parameters<typeof fetch>[0] | URL, init?: RequestInit) => Promise<Response>;

/** 以 globalThis 为调用者调用 fetch，兼容 Workers 的 this 检查 */
export const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input as never, init);

export interface IAccessTokenManagerOptions {
	readonly appId: string;
	readonly clientSecret: string;
	readonly tokenUrl?: string;
	readonly fetch?: FetchLike;
	readonly now?: () => number;
	/** 距离过期多少毫秒时提前刷新 */
	readonly refreshAheadMs?: number;
}

interface ICachedToken {
	readonly value: string;
	readonly expiresAt: number;
}

const DEFAULT_TOKEN_URL = 'https://bots.qq.com/app/getAppAccessToken';
const DEFAULT_REFRESH_AHEAD_MS = 60_000;

/** 管理 QQ 开放平台 access_token 的缓存、并发合并与刷新 */
export class AccessTokenManager {
	private cache: ICachedToken | undefined;
	private pending: Promise<ICachedToken> | undefined;
	private readonly fetchImpl: FetchLike;
	private readonly now: () => number;
	private readonly tokenUrl: string;
	private readonly refreshAheadMs: number;

	constructor(private readonly options: IAccessTokenManagerOptions) {
		this.fetchImpl = options.fetch ?? defaultFetch;
		this.now = options.now ?? Date.now;
		this.tokenUrl = options.tokenUrl ?? DEFAULT_TOKEN_URL;
		this.refreshAheadMs = options.refreshAheadMs ?? DEFAULT_REFRESH_AHEAD_MS;
	}

	async getToken(): Promise<string> {
		const cached = this.cache;
		if (cached && cached.expiresAt - this.refreshAheadMs > this.now()) {
			return cached.value;
		}
		return (await this.refresh()).value;
	}

	/** 强制获取新 token，并发调用共享同一个请求 */
	refresh(): Promise<ICachedToken> {
		if (this.pending) return this.pending;

		this.pending = this.fetchToken().then(
			(token) => {
				this.cache = token;
				this.pending = undefined;
				return token;
			},
			(error: unknown) => {
				this.pending = undefined;
				throw error;
			},
		);
		return this.pending;
	}

	invalidate(): void {
		this.cache = undefined;
	}

	private async fetchToken(): Promise<ICachedToken> {
		const response = await this.fetchImpl(this.tokenUrl, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ appId: this.options.appId, clientSecret: this.options.clientSecret }),
		});
		const text = await response.text();
		if (!response.ok) {
			throw new QQBotTokenError(`HTTP ${response.status} ${text}`);
		}

		let parsed: { access_token?: unknown; expires_in?: unknown } & Record<string, unknown>;
		try {
			parsed = JSON.parse(text);
		} catch {
			throw new QQBotTokenError(text);
		}

		const accessToken = parsed.access_token;
		const expiresIn = Number(parsed.expires_in);
		if (typeof accessToken !== 'string' || !accessToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
			throw new QQBotTokenError(text);
		}

		return {
			value: accessToken,
			expiresAt: this.now() + expiresIn * 1000,
		};
	}
}
