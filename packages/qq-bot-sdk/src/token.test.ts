import { describe, expect, it } from 'vitest';
import { AccessTokenManager } from './token.js';

describe('AccessTokenManager', () => {
	it('缓存 token 并在即将过期时刷新', async () => {
		let now = 1_000_000;
		let sequence = 0;
		const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
		const manager = new AccessTokenManager({
			appId: 'app',
			clientSecret: 'secret',
			now: () => now,
			refreshAheadMs: 1000,
			fetch: async (url, init) => {
				calls.push({ url: String(url), init });
				sequence++;
				return new Response(JSON.stringify({ access_token: `token-${sequence}`, expires_in: '10' }));
			},
		});

		expect(await manager.getToken()).toBe('token-1');
		expect(await manager.getToken()).toBe('token-1');
		expect(calls).toHaveLength(1);

		now += 9500;
		expect(await manager.getToken()).toBe('token-2');
		expect(calls).toHaveLength(2);
		expect(calls[0].url).toBe('https://bots.qq.com/app/getAppAccessToken');
		expect(JSON.parse(String(calls[0].init?.body))).toEqual({ appId: 'app', clientSecret: 'secret' });
	});

	it('并发刷新只发出一次请求', async () => {
		let release: (() => void) | undefined;
		let count = 0;
		const manager = new AccessTokenManager({
			appId: 'app',
			clientSecret: 'secret',
			fetch: async () => {
				count++;
				await new Promise<void>((resolve) => {
					release = resolve;
				});
				return new Response(JSON.stringify({ access_token: 'shared', expires_in: 7200 }));
			},
		});

		const pending = [manager.getToken(), manager.getToken(), manager.getToken()];
		await Promise.resolve();
		release?.();
		expect(await Promise.all(pending)).toEqual(['shared', 'shared', 'shared']);
		expect(count).toBe(1);
	});

	it('http 失败或响应缺字段时抛错', async () => {
		const manager = new AccessTokenManager({
			appId: 'app',
			clientSecret: 'secret',
			fetch: async () => new Response('bad', { status: 500 }),
		});
		await expect(manager.getToken()).rejects.toThrow(/HTTP 500/);

		const bad = new AccessTokenManager({
			appId: 'app',
			clientSecret: 'secret',
			fetch: async () => new Response(JSON.stringify({ error: 'x' })),
		});
		await expect(bad.getToken()).rejects.toThrow(/access_token/);
	});
});
