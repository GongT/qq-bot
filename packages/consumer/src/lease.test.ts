import { createRootLogger } from '@idlebox/logger';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaseHandle, LeaseManager } from './lease.js';
import { SqliteD1, SqliteD1Client, TEST_SCHEMA } from './testing/sqlite.js';

createRootLogger('consumer-test');

function setup(): LeaseManager {
	const raw = new SqliteD1();
	raw.exec(TEST_SCHEMA);
	return new LeaseManager(new SqliteD1Client(raw));
}

describe('LeaseManager', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('同一时间只允许一个 owner 获得锁', async () => {
		const manager = setup();
		expect(await manager.acquire('event:1', 'a', 10_000, 1000)).toBe(true);
		expect(await manager.acquire('event:1', 'b', 10_000, 1000)).toBe(false);
		expect(await manager.renew('event:1', 'b', 10_000, 2000)).toBe(false);
		expect(await manager.renew('event:1', 'a', 10_000, 2000)).toBe(true);
		expect(await manager.release('event:1', 'a')).toBe(true);
		expect(await manager.acquire('event:1', 'b', 10_000, 3000)).toBe(true);
	});

	it('租约过期后可被其他实例抢占', async () => {
		const manager = setup();
		expect(await manager.acquire('event:2', 'a', 1000, 1000)).toBe(true);
		expect(await manager.acquire('event:2', 'b', 1000, 1999)).toBe(false);
		expect(await manager.acquire('event:2', 'b', 1000, 2000)).toBe(true);
	});

	it('LeaseHandle 定期续约并在释放后停止', async () => {
		const manager = { acquire: vi.fn(async () => true), renew: vi.fn(async () => true), release: vi.fn(async () => true) };
		vi.useFakeTimers();
		const handle = new LeaseHandle(manager as unknown as LeaseManager, 'event:3', 'a', 3000);
		expect(await handle.acquire()).toBe(true);
		await vi.advanceTimersByTimeAsync(3200);
		expect(manager.renew.mock.calls.length).toBeGreaterThanOrEqual(1);
		await handle.release();
		expect(manager.release).toHaveBeenCalledWith('event:3', 'a');
		const count = manager.renew.mock.calls.length;
		await vi.advanceTimersByTimeAsync(5000);
		expect(manager.renew.mock.calls.length).toBe(count);
	});
});
