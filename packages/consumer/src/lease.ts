import { convertCaughtError } from '@idlebox/common';
import { logger } from '@idlebox/cli';
import type { IDatabaseClient } from './d1.js';

/** D1 leases 表实现的租约锁 */
export class LeaseManager {
	constructor(private readonly db: IDatabaseClient) {}

	/** 获取租约；已过期或由同一 owner 持有时可以抢占 */
	async acquire(name: string, owner: string, ttlMs: number, now = Date.now()): Promise<boolean> {
		const expiresAt = now + ttlMs;
		const result = await this.db.run(
			`INSERT INTO leases (name, owner, expires_at, updated_at) VALUES (?, ?, ?, ?)
			 ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at, updated_at = excluded.updated_at
			 WHERE leases.expires_at <= ? OR leases.owner = excluded.owner`,
			[name, owner, expiresAt, now, now],
		);
		return result.changes > 0;
	}

	async renew(name: string, owner: string, ttlMs: number, now = Date.now()): Promise<boolean> {
		const result = await this.db.run('UPDATE leases SET expires_at = ?, updated_at = ? WHERE name = ? AND owner = ?', [now + ttlMs, now, name, owner]);
		return result.changes > 0;
	}

	async release(name: string, owner: string): Promise<boolean> {
		const result = await this.db.run('DELETE FROM leases WHERE name = ? AND owner = ?', [name, owner]);
		return result.changes > 0;
	}
}

/** 单个事件的租约句柄，负责定时续约与释放 */
export class LeaseHandle {
	private timer: ReturnType<typeof setInterval> | undefined;
	private acquired = false;

	constructor(
		private readonly manager: LeaseManager,
		public readonly name: string,
		public readonly owner: string,
		private readonly ttlMs: number,
	) {}

	async acquire(): Promise<boolean> {
		this.acquired = await this.manager.acquire(this.name, this.owner, this.ttlMs);
		if (this.acquired) this.startRenewal();
		return this.acquired;
	}

	startRenewal(): void {
		if (this.timer) return;
		const interval = Math.max(1_000, Math.floor(this.ttlMs / 3));
		this.timer = setInterval(() => {
			this.manager
				.renew(this.name, this.owner, this.ttlMs)
				.then((ok) => {
					if (!ok) logger.warn`consumer: 租约续约失败 name<${this.name}> owner<${this.owner}>`;
				})
				.catch((error: unknown) => {
					logger.warn`consumer: 租约续约异常 name<${this.name}> error<${convertCaughtError(error)}>`;
				});
		}, interval);
	}

	async release(): Promise<void> {
		if (this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
		if (!this.acquired) return;
		this.acquired = false;
		try {
			await this.manager.release(this.name, this.owner);
		} catch (error: unknown) {
			logger.warn`consumer: 释放租约失败 name<${this.name}> error<${convertCaughtError(error)}>`;
		}
	}
}
