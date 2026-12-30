import { EVENT_TTL_MS, HANDSHAKE_TTL_MS } from './env.js';

export type EventStatus = 'pending' | 'processing' | 'done' | 'failed';

/** 逐条执行的 D1 schema：D1 的 exec 按行拆分多语句，不能直接执行多行 CREATE TABLE */
export const SCHEMA_STATEMENTS: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS events (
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
	)`,
	'CREATE INDEX IF NOT EXISTS idx_events_status ON events(status)',
	'CREATE INDEX IF NOT EXISTS idx_events_received_at ON events(received_at)',
	`CREATE TABLE IF NOT EXISTS leases (
		name TEXT PRIMARY KEY,
		owner TEXT NOT NULL,
		expires_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS idx_leases_expires_at ON leases(expires_at)',
	`CREATE TABLE IF NOT EXISTS media (
		id TEXT PRIMARY KEY,
		filename TEXT NOT NULL,
		content_type TEXT NOT NULL,
		size INTEGER NOT NULL,
		created_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL,
		r2_key TEXT NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS idx_media_expires_at ON media(expires_at)',
	`CREATE TABLE IF NOT EXISTS consumers (
		id TEXT PRIMARY KEY,
		notify_url TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS webhook_handshakes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		received_at INTEGER NOT NULL,
		method TEXT NOT NULL,
		path TEXT NOT NULL,
		user_agent TEXT,
		bot_appid TEXT,
		signature TEXT,
		signature_timestamp TEXT,
		op INTEGER,
		event_kind TEXT,
		plain_token TEXT,
		event_ts TEXT,
		request_body TEXT,
		response_status INTEGER NOT NULL,
		outcome TEXT NOT NULL,
		reason TEXT,
		response_body TEXT
	)`,
	'CREATE INDEX IF NOT EXISTS idx_webhook_handshakes_received_at ON webhook_handshakes(received_at)',
];

export interface IEventRow {
	readonly id: number;
	readonly received_at: number;
	readonly event_kind: string;
	readonly payload: string;
	readonly status: EventStatus;
	readonly attempts: number;
	readonly lease_owner: string | null;
	readonly lease_until: number | null;
	readonly processed_at: number | null;
	readonly result: string | null;
}

export interface IMediaRow {
	readonly id: string;
	readonly filename: string;
	readonly content_type: string;
	readonly size: number;
	readonly created_at: number;
	readonly expires_at: number;
	readonly r2_key: string;
}

export interface IWebhookHandshakeRow {
	readonly id: number;
	readonly received_at: number;
	readonly method: string;
	readonly path: string;
	readonly user_agent: string | null;
	readonly bot_appid: string | null;
	readonly signature: string | null;
	readonly signature_timestamp: string | null;
	readonly op: number | null;
	readonly event_kind: string | null;
	readonly plain_token: string | null;
	readonly event_ts: string | null;
	readonly request_body: string | null;
	readonly response_status: number;
	readonly outcome: string;
	readonly reason: string | null;
	readonly response_body: string | null;
}

export type IWebhookHandshakeInput = Omit<IWebhookHandshakeRow, 'id' | 'received_at'>;

const schemaReady = new WeakMap<D1Database, Promise<void>>();

export function ensureSchema(db: D1Database): Promise<void> {
	const existing = schemaReady.get(db);
	if (existing) return existing;

	const pending = (async () => {
		try {
			for (const statement of SCHEMA_STATEMENTS) {
				await db.prepare(statement).run();
			}
		} catch (error: unknown) {
			schemaReady.delete(db);
			throw error;
		}
	})();
	schemaReady.set(db, pending);
	return pending;
}

export async function insertEvent(db: D1Database, kind: string, data: unknown, now = Date.now()): Promise<number> {
	const result = await db.prepare('INSERT INTO events (received_at, event_kind, payload) VALUES (?, ?, ?)').bind(now, kind, JSON.stringify(data)).run();
	const id = result.meta.last_row_id;
	if (typeof id !== 'number') throw new Error('写入事件后缺少自增 ID');
	return id;
}

export interface IListEventsOptions {
	readonly page: number;
	readonly limit: number;
	readonly status?: string;
	readonly query?: string;
}

export interface IEventListResult {
	readonly items: IEventRow[];
	readonly total: number;
	readonly page: number;
	readonly limit: number;
}

export interface IWebhookHandshakeListResult {
	readonly items: IWebhookHandshakeRow[];
	readonly total: number;
	readonly page: number;
	readonly limit: number;
}

export async function insertWebhookHandshake(db: D1Database, row: IWebhookHandshakeInput, now = Date.now()): Promise<void> {
	await db
		.prepare(
			`INSERT INTO webhook_handshakes (
				received_at, method, path, user_agent, bot_appid, signature, signature_timestamp,
				op, event_kind, plain_token, event_ts, request_body, response_status, outcome, reason, response_body
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			now,
			row.method,
			row.path,
			row.user_agent,
			row.bot_appid,
			row.signature,
			row.signature_timestamp,
			row.op,
			row.event_kind,
			row.plain_token,
			row.event_ts,
			row.request_body,
			row.response_status,
			row.outcome,
			row.reason,
			row.response_body,
		)
		.run();
}

export async function listWebhookHandshakes(db: D1Database, options: { page: number; limit: number }): Promise<IWebhookHandshakeListResult> {
	const totalRow = await db.prepare('SELECT COUNT(*) AS total FROM webhook_handshakes').first<{ total: number }>();
	const offset = (options.page - 1) * options.limit;
	const items = await db.prepare('SELECT * FROM webhook_handshakes ORDER BY id DESC LIMIT ? OFFSET ?').bind(options.limit, offset).all<IWebhookHandshakeRow>();
	return { items: items.results, total: totalRow?.total ?? 0, page: options.page, limit: options.limit };
}

export async function cleanupExpiredHandshakes(db: D1Database, now = Date.now()): Promise<number> {
	const result = await db
		.prepare('DELETE FROM webhook_handshakes WHERE received_at < ?')
		.bind(now - HANDSHAKE_TTL_MS)
		.run();
	return result.meta.changes;
}

export async function listEvents(db: D1Database, options: IListEventsOptions): Promise<IEventListResult> {
	const where: string[] = [];
	const args: unknown[] = [];
	if (options.status) {
		where.push('status = ?');
		args.push(options.status);
	}
	if (options.query) {
		where.push('(payload LIKE ? OR event_kind LIKE ? OR result LIKE ?)');
		const pattern = `%${options.query.replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
		args.push(pattern, pattern, pattern);
	}
	const whereSql = where.length > 0 ? ` WHERE ${where.join(' AND ')}` : '';

	const totalRow = await db
		.prepare(`SELECT COUNT(*) AS total FROM events${whereSql}`)
		.bind(...args)
		.first<{ total: number }>();
	const offset = (options.page - 1) * options.limit;
	const items = await db
		.prepare(`SELECT * FROM events${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
		.bind(...args, options.limit, offset)
		.all<IEventRow>();

	return {
		items: items.results,
		total: totalRow?.total ?? 0,
		page: options.page,
		limit: options.limit,
	};
}

export async function deleteEvent(db: D1Database, id: number): Promise<boolean> {
	const result = await db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
	return result.meta.changes > 0;
}

export async function retryEvent(db: D1Database, id: number): Promise<boolean> {
	const result = await db
		.prepare(`UPDATE events SET status = 'pending', result = NULL, processed_at = NULL, lease_owner = NULL, lease_until = NULL WHERE id = ?`)
		.bind(id)
		.run();
	return result.meta.changes > 0;
}

export async function cleanupExpired(db: D1Database, now = Date.now()): Promise<{ events: number; leases: number }> {
	const events = await db
		.prepare('DELETE FROM events WHERE received_at < ?')
		.bind(now - EVENT_TTL_MS)
		.run();
	const leases = await db.prepare('DELETE FROM leases WHERE expires_at < ?').bind(now).run();
	return { events: events.meta.changes, leases: leases.meta.changes };
}

export async function upsertConsumer(db: D1Database, id: string, notifyUrl: string, now = Date.now()): Promise<void> {
	await db
		.prepare(
			`INSERT INTO consumers (id, notify_url, updated_at) VALUES (?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET notify_url = excluded.notify_url, updated_at = excluded.updated_at`,
		)
		.bind(id, notifyUrl, now)
		.run();
}

export async function removeConsumer(db: D1Database, id: string): Promise<boolean> {
	const result = await db.prepare('DELETE FROM consumers WHERE id = ?').bind(id).run();
	return result.meta.changes > 0;
}

export async function listActiveConsumers(db: D1Database, minUpdatedAt: number): Promise<Array<{ id: string; notify_url: string }>> {
	const result = await db.prepare('SELECT id, notify_url FROM consumers WHERE updated_at > ?').bind(minUpdatedAt).all<{ id: string; notify_url: string }>();
	return result.results;
}

export async function insertMedia(db: D1Database, row: IMediaRow): Promise<void> {
	await db
		.prepare('INSERT INTO media (id, filename, content_type, size, created_at, expires_at, r2_key) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(row.id, row.filename, row.content_type, row.size, row.created_at, row.expires_at, row.r2_key)
		.run();
}

export async function getMedia(db: D1Database, id: string): Promise<IMediaRow | null> {
	return (await db.prepare('SELECT * FROM media WHERE id = ?').bind(id).first<IMediaRow>()) ?? null;
}

export async function deleteMedia(db: D1Database, id: string): Promise<IMediaRow | null> {
	const row = await getMedia(db, id);
	if (!row) return null;
	await db.prepare('DELETE FROM media WHERE id = ?').bind(id).run();
	return row;
}

export async function listExpiredMedia(db: D1Database, now = Date.now()): Promise<IMediaRow[]> {
	const result = await db.prepare('SELECT * FROM media WHERE expires_at < ?').bind(now).all<IMediaRow>();
	return result.results;
}
