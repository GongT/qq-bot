import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { IWorkerEnv } from '../src/env.js';

interface IRunResult {
	success: boolean;
	meta: { changes: number; last_row_id: number; duration: number };
}

class SqliteStatement {
	constructor(
		private readonly db: DatabaseSync,
		private readonly sql: string,
		private readonly params: readonly unknown[] = [],
	) {}

	bind(...params: unknown[]): SqliteStatement {
		return new SqliteStatement(this.db, this.sql, params);
	}

	private prepare(): StatementSync {
		return this.db.prepare(this.sql);
	}

	async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: Record<string, number> }> {
		const rows = this.prepare().all(...(this.params as never[]));
		return { results: rows as T[], success: true, meta: { changes: 0 } };
	}

	async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
		const row = this.prepare().get(...(this.params as never[])) as Record<string, unknown> | undefined;
		if (!row) return null;
		if (column) return row[column] as T;
		return row as T;
	}

	async run(): Promise<IRunResult> {
		const result = this.prepare().run(...(this.params as never[]));
		return {
			success: true,
			meta: {
				changes: Number(result.changes),
				last_row_id: Number(result.lastInsertRowid),
				duration: 0,
			},
		};
	}

	async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
		const statement = this.prepare();
		statement.setReturnArrays(true);
		const rows = statement.all(...(this.params as never[])) as T[];
		if (options?.columnNames) return [statement.columns().map((c) => c.name) as T, ...rows];
		return rows;
	}
}

/** 使用 Node 内置 SQLite 模拟 D1 的最小实现，用于自动化测试 SQL 行为 */
export class SqliteD1 {
	public readonly raw: DatabaseSync;
	private readonly statements = new Set<SqliteStatement>();

	constructor() {
		this.raw = new DatabaseSync(':memory:');
	}

	prepare(sql: string): SqliteStatement {
		const statement = new SqliteStatement(this.raw, sql);
		this.statements.add(statement);
		return statement;
	}

	async exec(sql: string): Promise<{ count: number; duration: number }> {
		this.raw.exec(sql);
		return { count: 0, duration: 0 };
	}

	async batch(statements: SqliteStatement[]): Promise<unknown[]> {
		const results: unknown[] = [];
		for (const statement of statements) results.push(await statement.run());
		return results;
	}

	async dump(): Promise<ArrayBuffer> {
		throw new Error('未实现 dump');
	}

	async withSession(): Promise<never> {
		throw new Error('未实现 withSession');
	}
}

interface IStoredObject {
	readonly data: Uint8Array;
	readonly contentType: string;
}

class FakeR2Object {
	constructor(private readonly stored: IStoredObject) {}

	get body(): ReadableStream<Uint8Array> {
		const data = this.stored.data;
		return new ReadableStream({
			start(controller) {
				controller.enqueue(data);
				controller.close();
			},
		});
	}

	get size(): number {
		return this.stored.data.byteLength;
	}

	get httpMetadata(): { contentType: string } {
		return { contentType: this.stored.contentType };
	}

	async arrayBuffer(): Promise<ArrayBuffer> {
		return this.stored.data.slice().buffer;
	}

	async text(): Promise<string> {
		return new TextDecoder().decode(this.stored.data);
	}

	async blob(): Promise<Blob> {
		return new Blob([this.stored.data], { type: this.stored.contentType });
	}
}

/** 内存版 R2，只实现本 Worker 用到的接口 */
export class FakeR2 {
	public readonly objects = new Map<string, IStoredObject>();

	async put(key: string, value: Blob | ArrayBuffer | Uint8Array | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown> {
		let bytes: Uint8Array;
		if (typeof value === 'string') bytes = new TextEncoder().encode(value);
		else if (value instanceof Blob) bytes = new Uint8Array(await value.arrayBuffer());
		else if (value instanceof Uint8Array) bytes = value.slice();
		else bytes = new Uint8Array(value.slice(0));
		const contentType = options?.httpMetadata?.contentType ?? 'application/octet-stream';
		this.objects.set(key, { data: bytes, contentType });
		return { key };
	}

	async get(key: string): Promise<FakeR2Object | null> {
		const stored = this.objects.get(key);
		return stored ? new FakeR2Object(stored) : null;
	}

	async delete(key: string): Promise<void> {
		this.objects.delete(key);
	}
}

export interface ITestContext {
	waitUntil(promise: Promise<unknown>): void;
}

export function createTestEnv(overrides: Partial<IWorkerEnv> = {}): IWorkerEnv & { __db: SqliteD1; __bucket: FakeR2 } {
	const db = new SqliteD1();
	const bucket = new FakeR2();
	return {
		QQ_APP_ID: 'app-id',
		QQ_SECRET: '11'.repeat(32),
		QQ_BOT_SECRET: '11'.repeat(32),
		CF_DOMAIN: 'bot.example.com',
		HTTP_PSK: 'test-psk',
		WEB_UI_ENABLED: 'true',
		WEB_UI_AUTH: 'admin:secret',
		EVENTS_DB: db as unknown as D1Database,
		MEDIA_BUCKET: bucket as unknown as R2Bucket,
		...overrides,
		__db: db,
		__bucket: bucket,
	};
}

export function createTestContext(): ITestContext & { promises: Promise<unknown>[] } {
	const promises: Promise<unknown>[] = [];
	return {
		promises,
		waitUntil(promise: Promise<unknown>) {
			promises.push(promise);
		},
	};
}
