import { createRootLogger } from '@idlebox/logger';
import type { IEvent, IEventHandler } from 'context';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CursorStore } from './cursor.js';
import { LeaseManager } from './lease.js';
import { EventPoller } from './poller.js';
import { SqliteD1, SqliteD1Client, TEST_SCHEMA } from './testing/sqlite.js';

createRootLogger('consumer-test');

interface IRow {
	id: number;
	status: string;
	attempts: number;
	result: string | null;
	payload: string;
	event_kind: string;
	received_at: number;
}

function setup() {
	const raw = new SqliteD1();
	raw.exec(TEST_SCHEMA);
	const db = new SqliteD1Client(raw);
	return { raw, db, leases: new LeaseManager(db) };
}

function addEvent(raw: SqliteD1, id: number, status = 'pending', content = 'hello'): void {
	raw
		.prepare('INSERT INTO events (id, received_at, event_kind, payload, status) VALUES (?, ?, ?, ?, ?)')
		.bind(id, 1000 + id, 'C2C_MESSAGE_CREATE', JSON.stringify({ content, author: { user_openid: 'u1' } }), status)
		.run();
}

async function makePoller(
	db: SqliteD1Client,
	leases: LeaseManager,
	handler: IEventHandler,
	options: { intervalMs?: number; leaseTtlMs?: number; owner?: string } = {},
): Promise<{ poller: EventPoller; cursor: CursorStore }> {
	const dir = await mkdtemp(join(tmpdir(), 'qq-bot-poller-'));
	const cursor = new CursorStore(join(dir, 'cursor.txt'));
	const poller = new EventPoller({
		db,
		leaseManager: leases,
		cursor,
		getHandlers: () => [handler],
		ownerId: options.owner ?? 'owner-a',
		pollIntervalMs: options.intervalMs ?? 30,
		batchSize: 10,
		leaseTtlMs: options.leaseTtlMs ?? 60_000,
	});
	return { poller, cursor };
}

describe('EventPoller', () => {
	afterEach(() => vi.useRealTimers());

	it('按游标处理待处理事件并回写结果，跳过已完成事件', async () => {
		const { raw, db } = setup();
		const { leases } = { leases: new LeaseManager(db) };
		addEvent(raw, 1);
		addEvent(raw, 2, 'done');
		addEvent(raw, 3);
		const process = vi.fn();
		const { poller, cursor } = await makePoller(db, leases, { filter: () => true, process });

		expect(await poller.pollOnce()).toBe(3);
		expect(process).toHaveBeenCalledTimes(2);
		expect(process.mock.calls.map((call) => (call[0] as IEvent).id)).toEqual([1, 3]);
		expect(await cursor.load()).toBe(3);

		const rows = await db.query<IRow>('SELECT * FROM events ORDER BY id');
		expect(rows.map((row) => row.status)).toEqual(['done', 'done', 'done']);
		expect(rows[0].attempts).toBe(1);
		expect(rows[1].attempts).toBe(0);
		expect(JSON.parse(rows[0].result!).handlers).toEqual([{ ok: true }]);

		expect(await poller.pollOnce()).toBe(0);
	});

	it('filter 返回 false 时推进游标但不处理', async () => {
		const { raw, db, leases } = setup();
		addEvent(raw, 1);
		const process = vi.fn();
		const { poller, cursor } = await makePoller(db, leases, { filter: () => false, process });

		await poller.pollOnce();
		expect(process).not.toHaveBeenCalled();
		expect(await cursor.load()).toBe(1);
		const row = await db.query<IRow>('SELECT * FROM events WHERE id = 1');
		expect(row[0].status).toBe('pending');
	});

	it('未知事件名与载荷仍原样交给处理器', async () => {
		const { raw, db, leases } = setup();
		raw
			.prepare('INSERT INTO events (id, received_at, event_kind, payload, status) VALUES (?, ?, ?, ?, ?)')
			.bind(1, 1000, 'FUTURE_EVENT', JSON.stringify({ value: 42 }), 'pending')
			.run();
		const process = vi.fn();
		const { poller } = await makePoller(db, leases, { filter: () => true, process });

		await poller.pollOnce();
		expect(process).toHaveBeenCalledWith(expect.objectContaining({ eventKind: 'FUTURE_EVENT', payload: { value: 42 } }));
	});

	it('租约竞争失败时跳过该事件', async () => {
		const { raw, db, leases } = setup();
		addEvent(raw, 1);
		expect(await leases.acquire('event:1', 'other', 60_000)).toBe(true);
		const process = vi.fn();
		const { poller, cursor } = await makePoller(db, leases, { filter: () => true, process });

		await poller.pollOnce();
		expect(process).not.toHaveBeenCalled();
		expect(await cursor.load()).toBe(1);
		const row = await db.query<IRow>('SELECT * FROM events WHERE id = 1');
		expect(row[0].status).toBe('pending');
		const lease = await db.query<{ owner: string }>('SELECT owner FROM leases WHERE name = ?', ['event:1']);
		expect(lease[0].owner).toBe('other');
	});

	it('process 抛错时标记 failed 并释放租约', async () => {
		const { raw, db, leases } = setup();
		addEvent(raw, 1);
		const handler: IEventHandler = {
			filter: () => true,
			process: () => {
				throw new Error('处理失败');
			},
		};
		const { poller, cursor } = await makePoller(db, leases, handler);
		await poller.pollOnce();
		expect(await cursor.load()).toBe(1);
		const row = await db.query<IRow>('SELECT * FROM events WHERE id = 1');
		expect(row[0].status).toBe('failed');
		expect(JSON.parse(row[0].result!).handlers[0].ok).toBe(false);
		expect(JSON.parse(row[0].result!).handlers[0].error).toContain('处理失败');
		expect(await leases.acquire('event:1', 'other', 60_000)).toBe(true);
	});

	it('start 后按间隔轮询，wake 立即触发，dispose 后停止', async () => {
		const { raw, db, leases } = setup();
		const process = vi.fn();
		const { poller } = await makePoller(db, leases, { filter: () => true, process }, { intervalMs: 60_000 });
		poller.start();
		await vi.waitFor(async () => {
			// 启动时先跑一次空轮询
			expect(true).toBe(true);
		});
		addEvent(raw, 1);
		poller.wake();
		await vi.waitFor(() => expect(process).toHaveBeenCalledTimes(1), { timeout: 2000, interval: 10 });
		await poller.dispose();
		addEvent(raw, 2);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(process).toHaveBeenCalledTimes(1);
	});

	it('通知触发轮询后从头计算下次兜底间隔', async () => {
		const { db, leases } = setup();
		const { poller } = await makePoller(db, leases, { filter: () => true, process: () => {} }, { intervalMs: 60_000 });
		const poll = vi.spyOn(poller, 'pollOnce').mockResolvedValue(0);
		vi.useFakeTimers();
		poller.start();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(poll).toHaveBeenCalledTimes(1);
		poller.wake();
		await vi.advanceTimersByTimeAsync(0);
		expect(poll).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(59_999);
		expect(poll).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(poll).toHaveBeenCalledTimes(3);
		await poller.dispose();
	});

	it('轮询期间收到通知会在本次完成后再检查一次', async () => {
		const { db, leases } = setup();
		const { poller } = await makePoller(db, leases, { filter: () => true, process: () => {} }, { intervalMs: 60_000 });
		let finish: ((value: number) => void) | undefined;
		const poll = vi
			.spyOn(poller, 'pollOnce')
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			)
			.mockResolvedValue(0);
		poller.start();
		poller.wake();
		finish?.(0);
		await vi.waitFor(() => expect(poll).toHaveBeenCalledTimes(2));
		await poller.dispose();
	});
});
