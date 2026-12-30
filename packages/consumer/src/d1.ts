import type { FetchLike } from './fetch.js';

export interface ID1ClientOptions {
	readonly accountId: string;
	readonly databaseId: string;
	readonly apiToken: string;
	readonly fetch: FetchLike;
	readonly baseUrl?: string;
}

export class D1ApiError extends Error {
	public readonly errors: string;

	constructor(message: string, errors: string) {
		super(message);
		this.name = 'D1ApiError';
		this.errors = errors;
	}
}

interface ID1HttpResult {
	readonly success: boolean;
	readonly result?: Array<{
		readonly results?: unknown[];
		readonly success?: boolean;
		readonly meta?: { readonly changes?: number; readonly last_row_id?: number };
	}>;
	readonly errors?: Array<{ readonly message?: string }>;
}

export interface IDatabaseClient {
	query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
	run(sql: string, params?: readonly unknown[]): Promise<{ changes: number; lastRowId: number | undefined }>;
}

/** 通过 Cloudflare D1 HTTP API 直接读写事件队列与租约 */
export class D1Client implements IDatabaseClient {
	private readonly baseUrl: string;

	constructor(private readonly options: ID1ClientOptions) {
		const account = encodeURIComponent(options.accountId);
		const database = encodeURIComponent(options.databaseId);
		this.baseUrl = options.baseUrl ?? `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}`;
	}

	async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
		const payload = await this.request(sql, params);
		return (payload.result?.[0]?.results ?? []) as T[];
	}

	async run(sql: string, params: readonly unknown[] = []): Promise<{ changes: number; lastRowId: number | undefined }> {
		const payload = await this.request(sql, params);
		const result = payload.result?.[0];
		return {
			changes: result?.meta?.changes ?? 0,
			lastRowId: result?.meta?.last_row_id,
		};
	}

	private async request(sql: string, params: readonly unknown[]): Promise<ID1HttpResult> {
		const response = await this.options.fetch(`${this.baseUrl}/query`, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${this.options.apiToken}`,
				'content-type': 'application/json',
			},
			body: JSON.stringify({ sql, params }),
		});
		const text = await response.text();
		let payload: ID1HttpResult;
		try {
			payload = JSON.parse(text) as ID1HttpResult;
		} catch {
			throw new D1ApiError(`D1 HTTP API 响应不是 JSON(HTTP ${response.status}): ${text.slice(0, 300)}`, text);
		}
		if (!response.ok || payload.success === false || !payload.result || payload.result.length === 0) {
			const errors = (payload.errors ?? []).map((item) => item.message ?? JSON.stringify(item)).join('; ');
			throw new D1ApiError(`D1 查询失败(HTTP ${response.status}): ${errors || text.slice(0, 300)}`, errors || text);
		}
		return payload;
	}
}
