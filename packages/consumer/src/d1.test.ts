import { describe, expect, it, vi } from 'vitest';
import { D1ApiError, D1Client } from './d1.js';
import type { FetchLike } from './fetch.js';

describe('D1Client', () => {
	it('通过 D1 HTTP API 查询并解析 changes', async () => {
		const calls: Array<{ url: string; init: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? {} });
			return new Response(JSON.stringify({ success: true, result: [{ results: [{ id: 1 }], success: true, meta: { changes: 2, last_row_id: 9 } }] }));
		});
		const client = new D1Client({
			accountId: 'acc',
			databaseId: 'db',
			apiToken: 'token',
			fetch: fetchMock as unknown as FetchLike,
		});

		expect(await client.query('SELECT * FROM events WHERE id > ?', [0])).toEqual([{ id: 1 }]);
		expect(await client.run('UPDATE events SET status = ?', ['done'])).toEqual({ changes: 2, lastRowId: 9 });
		expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/d1/database/db/query');
		expect(calls[0].init.method).toBe('POST');
		expect(new Headers(calls[0].init.headers).get('authorization')).toBe('Bearer token');
		expect(JSON.parse(String(calls[0].init.body))).toEqual({ sql: 'SELECT * FROM events WHERE id > ?', params: [0] });
	});

	it('Cloudflare 返回失败时抛出 D1ApiError', async () => {
		const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'no such table' }] }), { status: 400 }));
		const client = new D1Client({ accountId: 'a', databaseId: 'd', apiToken: 't', fetch: fetchMock as unknown as FetchLike });
		await expect(client.query('SELECT 1')).rejects.toBeInstanceOf(D1ApiError);
		await expect(client.query('SELECT 1')).rejects.toThrow(/no such table/);
	});
});
