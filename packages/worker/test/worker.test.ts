import { QQBotSignature } from '@gongt/qq-bot-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleFetch, handleScheduled } from '../src/app.js';
import { ensureSchema, insertEvent } from '../src/db.js';
import { errorResponse } from '../src/responses.js';
import { createTestContext, createTestEnv } from './helpers.js';

const TOKEN_URL = 'https://bots.qq.com/app/getAppAccessToken';

function jsonRequest(url: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}): Request {
	return new Request(url, {
		method,
		headers: { authorization: 'Bearer test-psk', 'content-type': 'application/json', ...headers },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

function webhookRequest(body: unknown, secret: string, timestamp = '1720000000', extraHeaders: Record<string, string> = {}): Request {
	const text = JSON.stringify(body);
	const signature = new QQBotSignature(secret);
	return new Request('https://bot.example.com/webhook', {
		method: 'POST',
		headers: {
			'x-signature-ed25519': signature.sign(timestamp, text),
			'x-signature-timestamp': timestamp,
			'content-type': 'application/json',
			...extraHeaders,
		},
		body: text,
	});
}

describe('Worker 错误响应', () => {
	it('返回错误消息和原始堆栈，堆栈不可用时返回 null', async () => {
		const error = new Error('测试错误');
		const response = errorResponse(400, error);
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ ok: false, error: '测试错误', _stack_: error.stack });

		error.stack = undefined;
		expect(await errorResponse(500, error).json()).toEqual({ ok: false, error: '测试错误', _stack_: null });
	});

	it('接口返回构造的错误和捕获到的原始堆栈', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		const invalid = await handleFetch(jsonRequest('https://bot.example.com/api/send', 'POST', []), env, ctx);
		expect(invalid.status).toBe(400);
		expect(await invalid.json()).toMatchObject({ ok: false, error: '发送请求体无效', _stack_: expect.stringContaining('发送请求体无效') });

		const caught = await handleFetch(jsonRequest('https://bot.example.com/api/send?kind=user&content=hi'), env, ctx);
		expect(caught.status).toBe(400);
		expect(await caught.json()).toMatchObject({ ok: false, error: 'openid 不能为空', _stack_: expect.stringContaining('parseTarget') });
	});
});

describe('Worker 认证与页面', () => {
	it('强制 HTTPS 并要求预共享密钥', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();

		expect((await handleFetch(new Request('http://bot.example.com/api/health'), env, ctx)).status).toBe(400);
		expect((await handleFetch(new Request('https://bot.example.com/api/health'), env, ctx)).status).toBe(401);
		expect((await handleFetch(jsonRequest('https://bot.example.com/api/health'), env, ctx)).status).toBe(200);
		expect((await handleFetch(new Request('https://bot.example.com/api/health?psk=test-psk'), env, ctx)).status).toBe(200);
	});

	it('通知连接需要认证后才转发至广播对象', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		expect((await handleFetch(new Request('https://bot.example.com/api/notifications'), env, ctx)).status).toBe(401);
		expect(env.__notificationRequests).toHaveLength(0);
		const request = jsonRequest('https://bot.example.com/api/notifications', 'GET', undefined, { upgrade: 'websocket' });
		expect((await handleFetch(request, env, ctx)).status).toBe(204);
		expect(env.__notificationRequests).toHaveLength(1);
		expect(env.__notificationRequests[0].headers.get('upgrade')).toBe('websocket');
	});

	it('WebUI 使用 Basic 认证并返回页面骨架', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		const noAuth = await handleFetch(new Request('https://bot.example.com/'), env, ctx);
		expect(noAuth.status).toBe(401);

		const request = new Request('https://bot.example.com/', {
			headers: { authorization: `Basic ${btoa('admin:secret')}` },
		});
		const response = await handleFetch(request, env, ctx);
		expect(response.status).toBe(200);
		const html = await response.text();
		expect(html).toContain('id="send-form"');
		expect(html).toContain('id="event-rows"');
		expect(html).toContain('id="status-filter"');
	});

	it('未启用 WebUI 时返回 404', async () => {
		const env = createTestEnv({ WEB_UI_ENABLED: 'false' });
		const response = await handleFetch(
			new Request('https://bot.example.com/', { headers: { authorization: `Basic ${btoa('admin:secret')}` } }),
			env,
			createTestContext(),
		);
		expect(response.status).toBe(404);
	});
});

describe('Worker 签名验证接口', () => {
	it('调用 SDK 验签并返回有效与无效结果', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		const timestamp = '1725442341';
		const body = '{"op":0,"t":"C2C_MESSAGE_CREATE","d":{"id":"x"}}';
		const signature = new QQBotSignature(env.QQ_BOT_SECRET!).sign(timestamp, body);

		const valid = await handleFetch(jsonRequest('https://bot.example.com/api/webhook/verify', 'POST', { signature, timestamp, body }), env, ctx);
		expect(valid.status).toBe(200);
		expect(await valid.json()).toEqual({ ok: true, valid: true });

		const invalid = await handleFetch(jsonRequest('https://bot.example.com/api/webhook/verify', 'POST', { signature, timestamp, body: `${body} ` }), env, ctx);
		expect(invalid.status).toBe(200);
		expect(await invalid.json()).toEqual({ ok: true, valid: false });

		const missing = await handleFetch(jsonRequest('https://bot.example.com/api/webhook/verify', 'POST', {}), env, ctx);
		expect(missing.status).toBe(400);
	});
});

describe('Worker 事件队列接口', () => {
	it('支持分页、状态筛选、搜索、重试与删除', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		await ensureSchema(env.EVENTS_DB);
		const id1 = await insertEvent(env.EVENTS_DB, 'C2C_MESSAGE_CREATE', { content: '你好' }, 1000);
		const id2 = await insertEvent(env.EVENTS_DB, 'GROUP_AT_MESSAGE_CREATE', { content: '世界' }, 2000);
		await env.EVENTS_DB.prepare(`UPDATE events SET status = 'failed' WHERE id = ?`).bind(id1).run();

		const filtered = await handleFetch(jsonRequest('https://bot.example.com/api/events?status=failed'), env, ctx);
		const filteredJson = await filtered.json();
		expect(filteredJson.total).toBe(1);
		expect(filteredJson.items[0].id).toBe(id1);

		const searched = await handleFetch(jsonRequest('https://bot.example.com/api/events?q=%E4%B8%96%E7%95%8C&limit=10&page=1'), env, ctx);
		const searchedJson = await searched.json();
		expect(searchedJson.items.map((item: { id: number }) => item.id)).toEqual([id2]);

		const retry = await handleFetch(jsonRequest(`https://bot.example.com/api/events/${id1}/retry`, 'POST'), env, ctx);
		expect(retry.status).toBe(200);
		const row = await env.EVENTS_DB.prepare('SELECT status FROM events WHERE id = ?').bind(id1).first();
		expect(row.status).toBe('pending');

		const removed = await handleFetch(jsonRequest(`https://bot.example.com/api/events/${id2}`, 'DELETE'), env, ctx);
		expect(removed.status).toBe(200);
		expect((await handleFetch(jsonRequest('https://bot.example.com/api/events?page=999'), env, ctx)).status).toBe(200);
	});
});

describe('Worker Webhook', () => {
	let env: ReturnType<typeof createTestEnv>;
	let ctx: ReturnType<typeof createTestContext>;

	beforeEach(() => {
		env = createTestEnv();
		ctx = createTestContext();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('拒绝事件错误签名并响应平台验证挑战', async () => {
		const bad = new Request('https://bot.example.com/webhook', {
			method: 'POST',
			headers: { 'x-signature-ed25519': '00'.repeat(64), 'x-signature-timestamp': '1' },
			body: '{"op":0,"t":"C2C_MESSAGE_CREATE","d":{}}',
		});
		expect((await handleFetch(bad, env, ctx)).status).toBe(401);

		const challenge = { op: 13, d: { plain_token: 'token', event_ts: '1720000001' } };
		const signed = webhookRequest(challenge, env.QQ_BOT_SECRET!, '1720000001', {
			'user-agent': 'QQBot-Callback',
			'x-bot-appid': '11111111',
		});
		const response = await handleFetch(signed, env, ctx);
		expect(response.status).toBe(200);
		const result = await response.json();
		expect(result.plain_token).toBe('token');
		const signer = new QQBotSignature(env.QQ_BOT_SECRET!);
		expect(result.signature).toBe(signer.sign('1720000001', 'token'));
	});

	it('记录握手请求参数与结果，且不依赖 HTTP_PSK', async () => {
		const secret = 'DG5g3B4j9X2KOErG';
		const envWithoutPsk = createTestEnv({ HTTP_PSK: undefined, QQ_SECRET: secret, QQ_BOT_SECRET: secret });
		const challenge = { op: 13, d: { plain_token: 'Arq0D5A61EgUu4OxUvOp', event_ts: '1725442341' } };
		const request = webhookRequest(challenge, secret, '1725442341', {
			'user-agent': 'QQBot-Callback',
			'x-bot-appid': '11111111',
		});
		const response = await handleFetch(request, envWithoutPsk, createTestContext());
		expect(response.status).toBe(200);
		const result = await response.json();
		expect(result.plain_token).toBe('Arq0D5A61EgUu4OxUvOp');
		expect(result.signature).toBe(
			'87befc99c42c651b3aac0278e71ada338433ae26fcb24307bdc5ad38c1adc2d01bcfcadc0842edac85e85205028a1132afe09280305f13aa6909ffc2d652c706',
		);

		const rows = await envWithoutPsk.EVENTS_DB.prepare('SELECT * FROM webhook_handshakes ORDER BY id DESC').all();
		expect(rows.results).toHaveLength(1);
		const row = rows.results[0];
		expect(row.outcome).toBe('challenge_ok');
		expect(row.response_status).toBe(200);
		expect(row.op).toBe(13);
		expect(row.plain_token).toBe('Arq0D5A61EgUu4OxUvOp');
		expect(row.event_ts).toBe('1725442341');
		expect(row.signature).toBe(request.headers.get('x-signature-ed25519'));
		expect(row.signature_timestamp).toBe('1725442341');
		expect(row.user_agent).toBe('QQBot-Callback');
		expect(row.bot_appid).toBe('11111111');
		expect(row.request_body).toContain('Arq0D5A61EgUu4OxUvOp');
		expect(JSON.parse(row.response_body)).toMatchObject({ plain_token: 'Arq0D5A61EgUu4OxUvOp' });
	});

	it('通过接口返回握手记录和失败原因', async () => {
		const bad = new Request('https://bot.example.com/webhook', {
			method: 'POST',
			headers: { 'x-signature-ed25519': '00'.repeat(64), 'x-signature-timestamp': '1' },
			body: '{"op":0,"t":"C2C_MESSAGE_CREATE","d":{"id":"bad"}}',
		});
		expect((await handleFetch(bad, env, ctx)).status).toBe(401);

		const challenge = { op: 13, d: { plain_token: 'token', event_ts: '1720000001' } };
		expect((await handleFetch(webhookRequest(challenge, env.QQ_BOT_SECRET!), env, ctx)).status).toBe(200);

		const listed = await handleFetch(jsonRequest('https://bot.example.com/api/webhook-handshakes?page=1&limit=10'), env, ctx);
		expect(listed.status).toBe(200);
		const data = await listed.json();
		expect(data.total).toBe(2);
		expect(data.items[0].outcome).toBe('challenge_ok');
		expect(data.items[0].plain_token).toBe('token');
		expect(data.items[1].outcome).toBe('signature_failed');
		expect(data.items[1].reason).toBe('签名校验失败');
	});

	it('普通消息盲写入 events 并发布不含事件内容的通知', async () => {
		const fetchMock = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', fetchMock);

		const register = await handleFetch(
			jsonRequest('https://bot.example.com/api/consumer', 'POST', { id: 'c1', notifyUrl: 'https://tunnel.example.com/notify' }),
			env,
			ctx,
		);
		expect(register.status).toBe(200);

		const event = { op: 0, t: 'C2C_MESSAGE_CREATE', s: 1, d: { id: 'msg', content: 'hello', author: { user_openid: 'user-1' } } };
		const response = await handleFetch(webhookRequest(event, env.QQ_BOT_SECRET!), env, ctx);
		expect(response.status).toBe(200);
		await Promise.all(ctx.promises);

		const rows = await env.EVENTS_DB.prepare('SELECT * FROM events').all();
		expect(rows.results).toHaveLength(1);
		expect(rows.results[0].event_kind).toBe('C2C_MESSAGE_CREATE');
		expect(JSON.parse(rows.results[0].payload)).toEqual(event.d);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://tunnel.example.com/notify');
		expect(JSON.parse(String(init.body))).toEqual({ notify: true });
		expect(env.__notificationRequests).toHaveLength(1);
		expect(env.__notificationRequests[0].url).toBe('https://notification.internal/broadcast');
		expect(env.__notificationRequests[0].method).toBe('POST');
		expect(await env.__notificationRequests[0].text()).toBe('');
	});

	it('/ping 与 /id 不进入事件队列并直接回复', async () => {
		const calls: Array<{ url: string; body: string | null }> = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				const body = typeof init?.body === 'string' ? init.body : null;
				calls.push({ url, body });
				if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
				return new Response(JSON.stringify({ id: 'reply' }));
			}),
		);

		const ping = { op: 0, t: 'GROUP_AT_MESSAGE_CREATE', d: { content: '/ping', group_openid: 'group-1', author: { member_openid: 'member-1' } } };
		expect((await handleFetch(webhookRequest(ping, env.QQ_BOT_SECRET!), env, ctx)).status).toBe(200);
		await Promise.all(ctx.promises);

		const id = { op: 0, t: 'C2C_MESSAGE_CREATE', d: { content: '/id', author: { user_openid: 'user-9' } } };
		expect((await handleFetch(webhookRequest(id, env.QQ_BOT_SECRET!), env, ctx)).status).toBe(200);
		await Promise.all(ctx.promises);

		const events = await env.EVENTS_DB.prepare('SELECT * FROM events').all();
		expect(events.results).toHaveLength(0);

		const messages = calls.filter((call) => call.url.includes('/messages'));
		expect(messages).toHaveLength(2);
		expect(JSON.parse(messages[0].body!)).toMatchObject({ content: 'pong!' });
		expect(messages[0].url).toContain('/v2/groups/group-1/messages');
		expect(JSON.parse(messages[1].body!)).toMatchObject({ content: 'user-9' });
		expect(messages[1].url).toContain('/v2/users/user-9/messages');
	});
});

describe('Worker 消息发送与代传媒体', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('发送文本消息到群或好友', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		const calls: Array<{ url: string; body: string }> = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
				calls.push({ url, body: String(init?.body) });
				return new Response(JSON.stringify({ id: 'm1' }));
			}),
		);
		const response = await handleFetch(
			jsonRequest('https://bot.example.com/api/send', 'POST', {
				kind: 'group',
				openid: 'g1',
				content: 'hello',
				msgId: 'source-1',
				msgSeq: 1,
			}),
			env,
			ctx,
		);
		expect(response.status).toBe(200);
		expect(calls[0].url).toBe('https://api.sgroup.qq.com/v2/groups/g1/messages');
		expect(JSON.parse(calls[0].body)).toEqual({ msg_id: 'source-1', msg_seq: 1, content: 'hello', msg_type: 0 });
	});

	it('发送 Markdown 消息到好友', async () => {
		const calls: Array<{ url: string; body: string }> = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
				calls.push({ url, body: String(init?.body) });
				return new Response(JSON.stringify({ id: 'm1' }));
			}),
		);

		const response = await handleFetch(
			jsonRequest('https://bot.example.com/api/send', 'POST', { kind: 'user', openid: 'u1', markdown: '**你好**', msgId: 'source-1' }),
			createTestEnv(),
			createTestContext(),
		);
		expect(response.status).toBe(200);
		expect(calls[0].url).toBe('https://api.sgroup.qq.com/v2/users/u1/messages');
		expect(JSON.parse(calls[0].body)).toEqual({ msg_id: 'source-1', msg_type: 2, markdown: { content: '**你好**' } });
	});

	it('GET 与 POST 在省略 openid 时使用 ADMIN_OPENID，并支持显式目标', async () => {
		const env = createTestEnv({ ADMIN_OPENID: 'admin-1' });
		const ctx = createTestContext();
		const calls: Array<{ url: string; body: string }> = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
				calls.push({ url, body: String(init?.body) });
				return new Response(JSON.stringify({ id: 'm1' }));
			}),
		);

		const get = await handleFetch(jsonRequest('https://bot.example.com/api/send?kind=user&conetnt=hello%20world'), env, ctx);
		expect(get.status).toBe(200);
		expect(get.headers.get('cache-control')).toBe('no-store');
		expect(calls[0].url).toBe('https://api.sgroup.qq.com/v2/users/admin-1/messages');
		expect(JSON.parse(calls[0].body)).toMatchObject({ content: 'hello world' });

		const explicit = await handleFetch(jsonRequest('https://bot.example.com/api/send?kind=group&openid=g2&content=hi'), env, ctx);
		expect(explicit.status).toBe(200);
		expect(calls[1].url).toBe('https://api.sgroup.qq.com/v2/groups/g2/messages');
		expect(JSON.parse(calls[1].body)).toMatchObject({ content: 'hi' });

		const post = await handleFetch(jsonRequest('https://bot.example.com/api/send', 'POST', { kind: 'user', content: 'post' }), env, ctx);
		expect(post.status).toBe(200);
		expect(calls[2].url).toBe('https://api.sgroup.qq.com/v2/users/admin-1/messages');
		expect(JSON.parse(calls[2].body)).toMatchObject({ content: 'post' });

		const empty = await handleFetch(jsonRequest('https://bot.example.com/api/send?kind=user&openid=&content=hi'), env, ctx);
		expect(empty.status).toBe(400);
		expect(empty.headers.get('cache-control')).toBe('no-store');
		expect(calls).toHaveLength(3);
	});

	it('拒绝未认证和缺少必要发送参数的请求', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		expect((await handleFetch(new Request('https://bot.example.com/api/send?kind=user&openid=u1&content=hi'), env, ctx)).status).toBe(401);
		for (const request of [
			jsonRequest('https://bot.example.com/api/send?kind=user&content=hi'),
			jsonRequest('https://bot.example.com/api/send?kind=user&openid=&content=hi'),
			jsonRequest('https://bot.example.com/api/send?openid=u1&content=hi'),
			jsonRequest('https://bot.example.com/api/send?kind=user&openid=u1'),
			jsonRequest('https://bot.example.com/api/send', 'POST', { kind: 'user', content: 'hi' }),
			jsonRequest('https://bot.example.com/api/send', 'POST', []),
		]) {
			expect((await handleFetch(request, env, ctx)).status).toBe(400);
		}
	});

	it('上传媒体后通过 qqbot-media:// 引用发送，并可通过暴露 URL 下载', async () => {
		const env = createTestEnv();
		const ctx = createTestContext();
		await ensureSchema(env.EVENTS_DB);

		const form = new FormData();
		form.append('file', new File(['png-bytes'], 'a.png', { type: 'image/png' }));
		const upload = await handleFetch(
			new Request('https://bot.example.com/api/media', { method: 'POST', headers: { authorization: 'Bearer test-psk' }, body: form }),
			env,
			ctx,
		);
		expect(upload.status).toBe(201);
		const uploadJson = await upload.json();
		const info = uploadJson.data;
		expect(info.uri).toBe(`qqbot-media://${info.id}`);
		expect(info.url).toBe(`https://bot.example.com/media/${info.id}`);

		const download = await handleFetch(new Request(info.url), env, ctx);
		expect(download.status).toBe(200);
		expect(download.headers.get('content-type')).toBe('image/png');
		expect(await download.text()).toBe('png-bytes');

		const calls: Array<{ url: string; body: unknown }> = [];
		const uploads = 0;
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				const url = String(input);
				if (url === TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ACCESS', expires_in: 7200 }));
				calls.push({ url, body: init?.body });
				if (url.endsWith('/files')) return new Response(JSON.stringify({ file_info: 'QQ-FILE-INFO' }));
				return new Response(JSON.stringify({ id: 'm2' }));
			}),
		);
		const send = await handleFetch(
			jsonRequest('https://bot.example.com/api/send', 'POST', {
				kind: 'user',
				openid: 'u1',
				media: { uri: info.uri },
			}),
			env,
			ctx,
		);
		expect(send.status).toBe(200);
		expect(calls[0].url).toBe('https://api.sgroup.qq.com/v2/users/u1/files');
		expect(calls[0].body).toBeInstanceOf(FormData);
		expect(calls[1].url).toBe('https://api.sgroup.qq.com/v2/users/u1/messages');
		expect(JSON.parse(String(calls[1].body))).toEqual({ msg_type: 7, media: { file_info: 'QQ-FILE-INFO' } });
		void uploads;
	});

	it('定时清理超过 1 天的事件和过期媒体', async () => {
		const env = createTestEnv();
		await ensureSchema(env.EVENTS_DB);
		await insertEvent(env.EVENTS_DB, 'C2C_MESSAGE_CREATE', { content: 'old' }, Date.now() - 2 * 24 * 60 * 60 * 1000);
		await insertEvent(env.EVENTS_DB, 'C2C_MESSAGE_CREATE', { content: 'new' }, Date.now());

		const form = new FormData();
		form.append('file', new File(['png-bytes'], 'a.png', { type: 'image/png' }));
		const upload = await handleFetch(
			new Request('https://bot.example.com/api/media', { method: 'POST', headers: { authorization: 'Bearer test-psk' }, body: form }),
			env,
			createTestContext(),
		);
		const info = (await upload.json()).data;
		await env.EVENTS_DB.prepare('UPDATE media SET expires_at = 0 WHERE id = ?').bind(info.id).run();

		await handleScheduled(env);
		const events = await env.EVENTS_DB.prepare('SELECT * FROM events').all();
		expect(events.results).toHaveLength(1);
		expect(env.__kv.store.size).toBe(0);
		const media = await env.EVENTS_DB.prepare('SELECT * FROM media').all();
		expect(media.results).toHaveLength(0);
	});
});
