import { describe, expect, it, vi } from 'vitest';
import type { IRecipientTarget } from './config.js';
import { AdminNotifier, MessageDeliveryError, UnknownAdminError } from './notifier.js';

function makeNotifier(fetchImpl: typeof fetch, admins?: Map<string, IRecipientTarget>): AdminNotifier {
	return new AdminNotifier({
		workerUrl: 'https://notify.example.com',
		psk: 'secret',
		admins: admins ?? new Map([['alice', { kind: 'user', openid: 'user-1' }]]),
		fetch: fetchImpl,
	});
}

describe('AdminNotifier', () => {
	it('把管理员名称映射为内部目标并调用投递接口', async () => {
		const calls: Array<{ url: string; init: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? {} });
			return new Response(JSON.stringify({ ok: true }));
		});
		const notifier = makeNotifier(fetchMock as unknown as typeof fetch);
		await notifier.send('alice', 'hello');

		expect(calls[0].url).toBe('https://notify.example.com/api/send');
		expect(calls[0].init.method).toBe('POST');
		expect(new Headers(calls[0].init.headers).get('authorization')).toBe('Bearer secret');
		expect(JSON.parse(String(calls[0].init.body))).toEqual({
			target: { kind: 'user', openid: 'user-1' },
			content: 'hello',
		});
	});

	it('未知管理员不发起网络请求', async () => {
		const fetchMock = vi.fn();
		const notifier = makeNotifier(fetchMock as unknown as typeof fetch);
		await expect(notifier.send('nobody', 'hello')).rejects.toBeInstanceOf(UnknownAdminError);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('非 2xx 响应抛出带状态码的错误', async () => {
		const fetchMock = vi.fn(async () => new Response('detail', { status: 502 }));
		const notifier = makeNotifier(fetchMock as unknown as typeof fetch);
		await expect(notifier.send('alice', 'hello')).rejects.toBeInstanceOf(MessageDeliveryError);
		await expect(notifier.send('alice', 'hello')).rejects.toMatchObject({ status: 502 });
	});
});
