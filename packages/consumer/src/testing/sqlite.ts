import { DatabaseSync } from 'node:sqlite';
import type { IDatabaseClient } from '../d1.js';

class SqliteStatement {
	constructor(
		private readonly db: DatabaseSync,
		private readonly sql: string,
		private readonly params: readonly unknown[] = [],
	) {}

	bind(...params: unknown[]): SqliteStatement {
		return new SqliteStatement(this.db, this.sql, params);
	}

	async all<T>(): Promise<T[]> {
		return this.db.prepare(this.sql).all(...(this.params as never[])) as T[];
	}

	async run(): Promise<{ changes: number; last_row_id: number }> {
		const result = this.db.prepare(this.sql).run(...(this.params as never[]));
		return { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) };
	}
}

/** 测试用 SQLite D1 替身 */
export class SqliteD1 {
	private readonly db = new DatabaseSync(':memory:');

	prepare(sql: string): SqliteStatement {
		return new SqliteStatement(this.db, sql);
	}

	exec(sql: string): void {
		this.db.exec(sql);
	}
}

/** 将 SQLite 适配成 Consumer 使用的数据库客户端接口 */
export class SqliteD1Client implements IDatabaseClient {
	constructor(readonly raw: SqliteD1) {}

	async query<T = Record<string, unknown>>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
		return this.raw
			.prepare(sql)
			.bind(...params)
			.all<T>();
	}

	async run(sql: string, params: readonly unknown[] = []): Promise<{ changes: number; lastRowId: number | undefined }> {
		const result = await this.raw
			.prepare(sql)
			.bind(...params)
			.run();
		return { changes: result.changes, lastRowId: result.last_row_id };
	}
}

export const TEST_SCHEMA = `
CREATE TABLE events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	received_at INTEGER NOT NULL,
	event_kind TEXT NOT NULL,
	payload TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending',
	attempts INTEGER NOT NULL DEFAULT 0,
	lease_owner TEXT,
	lease_until INTEGER,
	processed_at INTEGER,
	result TEXT
);
CREATE TABLE leases (
	name TEXT PRIMARY KEY,
	owner TEXT NOT NULL,
	expires_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
`;
