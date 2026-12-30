import { describe, expect, it, vi } from 'vitest';
import { QQBotSDK } from './index.js';

interface ICall {
	url: string;
	method: string;
	headers: Headers;
	body: RequestInit['body'];
}

function makeSdk(apiResponse: () => Response, calls: ICall[]): QQBotSDK {
	return new QQBotSDK({
		appId: 'app',
		clientSecret: 'secret',
		baseUrl: 'https://api.example.com/',
		now: () => 0,
		fetch: async (input, init) => {
			const url = String(input);
			if (url === 'https://bots.qq.com/app/getAppAccessToken') {
				return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
			}
			calls.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body });
			return apiResponse();
		},
	});
}

describe('QQBotSDK', () => {
	it('携带 token 向群发送文本消息', async () => {
		const calls: ICall[] = [];
		const sdk = makeSdk(() => new Response(JSON.stringify({ id: 'msg-1' })), calls);
		const result = await sdk.sendText({ kind: 'group', openid: 'group-openid' }, '你好', { msg_id: 'm1', msg_seq: 2 });
		expect(result).toEqual({ id: 'msg-1' });
		expect(calls[0].url).toBe('https://api.example.com/v2/groups/group-openid/messages');
		expect(calls[0].method).toBe('POST');
		expect(calls[0].headers.get('authorization')).toBe('QQBot ACCESS');
		expect(JSON.parse(String(calls[0].body))).toEqual({ msg_id: 'm1', msg_seq: 2, content: '你好', msg_type: 0 });
	});

	it('向用户发送媒体消息', async () => {
		const calls: ICall[] = [];
		const sdk = makeSdk(() => new Response('{}'), calls);
		await sdk.sendMedia({ kind: 'user', openid: 'user-openid' }, 'FILE-INFO');
		expect(calls[0].url).toBe('https://api.example.com/v2/users/user-openid/messages');
		expect(JSON.parse(String(calls[0].body))).toEqual({ msg_type: 7, media: { file_info: 'FILE-INFO' } });
	});

	it('接口错误抛出包含状态与业务码的异常', async () => {
		const calls: ICall[] = [];
		const sdk = makeSdk(() => new Response(JSON.stringify({ code: 22009, message: 'bad' }), { status: 400 }), calls);
		await expect(sdk.sendText({ kind: 'group', openid: 'g' }, 'x')).rejects.toMatchObject({ status: 400, code: 22009 });
	});

	it('上传二进制媒体为 multipart', async () => {
		const calls: ICall[] = [];
		const sdk = makeSdk(() => new Response(JSON.stringify({ file_info: 'INFO', ttl: 3600 })), calls);
		const result = await sdk.uploadMedia({ kind: 'group', openid: 'g' }, new Blob(['png-bytes'], { type: 'image/png' }), { filename: 'a.png' });
		expect(result.file_info).toBe('INFO');
		expect(calls[0].url).toBe('https://api.example.com/v2/groups/g/files');
		const form = calls[0].body as FormData;
		expect(form).toBeInstanceOf(FormData);
		expect(form.get('file_type')).toBe('1');
		expect(form.get('srv_send_msg')).toBe('false');
		expect((form.get('file') as File).name).toBe('a.png');
	});

	it('通过 URL 上传媒体并推断视频类型', async () => {
		const calls: ICall[] = [];
		const sdk = makeSdk(() => new Response(JSON.stringify({ file_info: 'INFO' })), calls);
		await sdk.uploadMediaByUrl({ kind: 'user', openid: 'u' }, 'https://example.com/video.mp4');
		expect(calls[0].url).toBe('https://api.example.com/v2/users/u/files');
		expect(calls[0].headers.get('content-type')).toBe('application/json');
		expect(JSON.parse(String(calls[0].body))).toEqual({
			url: 'https://example.com/video.mp4',
			file_type: 2,
			srv_send_msg: false,
		});
	});

	it('默认 fetch 以 globalThis 为调用者，避免 Workers Illegal invocation', async () => {
		const calls: string[] = [];
		const fake = vi.fn(function (this: unknown, input: Parameters<typeof fetch>[0] | URL) {
			if (this !== globalThis) throw new TypeError('Illegal invocation: function called with incorrect this reference');
			const url = String(input);
			calls.push(url);
			if (url === 'https://bots.qq.com/app/getAppAccessToken') {
				return Promise.resolve(new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 })));
			}
			return Promise.resolve(new Response(JSON.stringify({ id: 'm1' })));
		});
		vi.stubGlobal('fetch', fake);
		try {
			const sdk = new QQBotSDK({ appId: 'app', clientSecret: 'secret', now: () => 0 });
			await sdk.sendText({ kind: 'user', openid: 'u1' }, 'hi');
			expect(calls).toEqual(['https://bots.qq.com/app/getAppAccessToken', 'https://api.sgroup.qq.com/v2/users/u1/messages']);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
