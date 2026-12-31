import { convertCaughtError, type IAsyncDisposable } from '@idlebox/common';
import { logger } from '@idlebox/cli';
import { parseQQEventKind, type IEvent, type IEventHandler } from 'context';
import type { CursorStore } from './cursor.js';
import type { IDatabaseClient } from './d1.js';
import { LeaseHandle, type LeaseManager } from './lease.js';

export interface IEventPollerOptions {
	readonly db: IDatabaseClient;
	readonly leaseManager: LeaseManager;
	readonly cursor: CursorStore;
	readonly getHandlers: () => readonly IEventHandler[];
	readonly ownerId: string;
	readonly pollIntervalMs: number;
	readonly batchSize: number;
	readonly leaseTtlMs: number;
	readonly maxBatchesPerPoll?: number;
}

interface IEventRow {
	readonly id: number;
	readonly received_at: number;
	readonly event_kind: string;
	readonly payload: string;
	readonly status: string;
	readonly attempts: number;
}

function parseEvent(row: IEventRow): IEvent {
	const parsed = JSON.parse(row.payload) as IEvent['payload'];
	if (!parsed || typeof parsed !== 'object') throw new Error(`事件 ${row.id} 的 payload 不是对象`);
	return {
		id: row.id,
		receivedAt: row.received_at,
		eventKind: parseQQEventKind(row.event_kind),
		payload: parsed,
	};
}

function errorText(error: unknown): string {
	return convertCaughtError(error).message;
}

/** 读取 D1 事件队列、调用插件 filter/process 并写回处理结果 */
export class EventPoller implements IAsyncDisposable {
	/** 请求停止；直接调用 pollOnce 时保持 false */
	private stopped = false;
	private active = false;
	private current: Promise<void> | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private wakeRequested = false;
	private wakeResolver: (() => void) | undefined;

	constructor(private readonly options: IEventPollerOptions) {}

	start(): void {
		if (this.active) return;
		this.active = true;
		this.stopped = false;
		this.current = this.loop();
	}

	/** 收到通知后提前唤醒轮询 */
	wake(): void {
		if (this.stopped || !this.active) return;
		this.wakeRequested = true;
		this.wakeResolver?.();
	}

	async stop(): Promise<void> {
		this.stopped = true;
		this.wakeResolver?.();
		if (this.timer) clearTimeout(this.timer);
		await this.current;
		this.current = undefined;
		this.active = false;
	}

	async dispose(): Promise<void> {
		await this.stop();
	}

	private async loop(): Promise<void> {
		while (!this.stopped) {
			this.wakeRequested = false;
			try {
				await this.pollOnce();
			} catch (error: unknown) {
				logger.error`consumer: 轮询事件失败 ${convertCaughtError(error)}`;
			}
			if (this.stopped) break;
			if (this.wakeRequested) continue;
			await this.waitNext(this.options.pollIntervalMs);
		}
	}

	private waitNext(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const finish = () => {
				if (this.timer) clearTimeout(this.timer);
				this.timer = undefined;
				this.wakeResolver = undefined;
				resolve();
			};
			this.wakeResolver = finish;
			this.timer = setTimeout(finish, ms);
		});
	}

	/** 拉取并处理当前可读的事件批次，返回本轮读取的事件数 */
	async pollOnce(): Promise<number> {
		const maxBatches = this.options.maxBatchesPerPoll ?? 20;
		let total = 0;

		for (let batch = 0; batch < maxBatches && !this.stopped; batch++) {
			const cursor = await this.options.cursor.load();
			const rows = await this.options.db.query<IEventRow>(
				'SELECT id, received_at, event_kind, payload, status, attempts FROM events WHERE id > ? ORDER BY id ASC LIMIT ?',
				[cursor, this.options.batchSize],
			);
			if (rows.length === 0) break;
			total += rows.length;

			for (const row of rows) {
				await this.processRow(row);
				if (this.stopped) break;
			}
			if (rows.length < this.options.batchSize) break;
		}
		return total;
	}

	private async processRow(row: IEventRow): Promise<void> {
		if (row.status === 'done' || row.status === 'failed') {
			await this.options.cursor.save(row.id);
			return;
		}

		let event: IEvent;
		try {
			event = parseEvent(row);
		} catch (error: unknown) {
			logger.error`consumer: 事件解析失败 id<${row.id}> ${convertCaughtError(error)}`;
			await this.options.cursor.save(row.id);
			return;
		}

		const matching: IEventHandler[] = [];
		for (const handler of this.options.getHandlers()) {
			try {
				if (await handler.filter(event)) matching.push(handler);
			} catch (error: unknown) {
				logger.warn`consumer: filter 异常 id<${row.id}> ${errorText(error)}`;
			}
		}

		if (matching.length === 0) {
			await this.options.cursor.save(row.id);
			return;
		}

		const lease = new LeaseHandle(this.options.leaseManager, `event:${row.id}`, this.options.ownerId, this.options.leaseTtlMs);
		if (!(await lease.acquire())) {
			logger.debug`consumer: 事件已被其他实例锁定，跳过 id<${row.id}>`;
			await this.options.cursor.save(row.id);
			return;
		}

		try {
			await this.options.db.run(`UPDATE events SET status = 'processing', lease_owner = ?, lease_until = ? WHERE id = ?`, [
				this.options.ownerId,
				Date.now() + this.options.leaseTtlMs,
				row.id,
			]);
			const results: Array<{ ok: boolean; error?: string }> = [];
			let failed = false;
			for (const handler of matching) {
				try {
					await handler.process(event);
					results.push({ ok: true });
				} catch (error: unknown) {
					failed = true;
					const message = errorText(error);
					results.push({ ok: false, error: message });
					logger.error`consumer: process 异常 id<${row.id}> ${message}`;
				}
			}

			await this.options.db.run(
				`UPDATE events SET status = ?, result = ?, processed_at = ?, attempts = attempts + 1, lease_owner = NULL, lease_until = NULL WHERE id = ?`,
				[failed ? 'failed' : 'done', JSON.stringify({ handlers: results }), Date.now(), row.id],
			);
			await this.options.cursor.save(row.id);
		} catch (error: unknown) {
			logger.error`consumer: 回写事件结果失败 id<${row.id}> ${errorText(error)}`;
		} finally {
			await lease.release();
		}
	}
}
