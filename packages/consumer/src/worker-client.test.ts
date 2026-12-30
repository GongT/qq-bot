import { describe, expect, it, vi } from 'vitest';
import { WorkerClient } from './worker-client.js';
import type { FetchLike } from './fetch.js';

describe('WorkerClient', () => {
	it('发送消息时携带 PSK 并解包 data', async () => {
		const calls: Array<{ url: string; init: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? {} });
			return new Response(JSON.stringify({ ok: true, data: { id: 'm1' } }));
		});
		const client = new WorkerClient({ baseUrl: 'https://worker.example.com/', psk: 'psk', fetch: fetchMock as unknown as FetchLike });
		const result = await client.sendText({ kind: 'group', openid: 'g1' }, '你好', { msgId: 'src', msgSeq: 2 });
		expect(result).toEqual({ id: 'm1' });
		expect(calls[0].url).toBe('https://worker.example.com/api/send');
		expect(new Headers(calls[0].init.headers).get('authorization')).toBe('Bearer psk');
		expect(JSON.parse(String(calls[0].init.body))).toEqual({
			target: { kind: 'group', openid: 'g1' },
			content: '你好',
			msgId: 'src',
			msgSeq: 2,
		});
	});

	it('上传媒体使用 multipart 并返回代传信息', async () => {
		const calls: Array<{ url: string; init: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? {} });
			return new Response(JSON.stringify({ ok: true, data: { id: 'media1', uri: 'qqbot-media://media1' } }));
		});
		const client = new WorkerClient({ baseUrl: 'https://worker.example.com', psk: 'psk', fetch: fetchMock as unknown as FetchLike });
		const result = await client.uploadMedia(new Blob(['abc'], { type: 'image/png' }), { filename: 'a.png' });
		expect(result).toEqual({ id: 'media1', uri: 'qqbot-media://media1' });
		expect(calls[0].init.method).toBe('POST');
		const form = calls[0].init.body as FormData;
		expect(form.get('file')).toBeInstanceOf(File);
	});

	it('下载媒体失败时抛出带状态码的错误', async () => {
		const fetchMock = vi.fn(async () => new Response('missing', { status: 404 }));
		const client = new WorkerClient({ baseUrl: 'https://worker.example.com', psk: 'psk', fetch: fetchMock as unknown as FetchLike });
		await expect(client.downloadMedia('id1')).rejects.toMatchObject({ status: 404 });
		await expect(client.sendText({ kind: 'user', openid: 'u1' }, 'x')).rejects.toThrow(/Worker 请求失败/);
	});

	it('注册与注销 consumer 通知地址', async () => {
		const calls: Array<{ url: string; init: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? {} });
			return new Response(JSON.stringify({ ok: true }));
		});
		const client = new WorkerClient({ baseUrl: 'https://worker.example.com', psk: 'psk', fetch: fetchMock as unknown as FetchLike });
		await client.registerConsumer('c1', 'https://tunnel.example.com/notify');
		await client.unregisterConsumer('c1');
		expect(calls[0].url).toBe('https://worker.example.com/api/consumer');
		expect(JSON.parse(String(calls[0].init.body))).toEqual({ id: 'c1', notifyUrl: 'https://tunnel.example.com/notify' });
		expect(calls[1].url).toBe('https://worker.example.com/api/consumer/c1');
		expect(calls[1].init.method).toBe('DELETE');
	});
});
