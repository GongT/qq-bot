import { describe, expect, it } from 'vitest';
import { QQBotSignature } from './tools/sign.js';
import type { IQQWebhookEvent } from './webhook.js';
import { QQBotWebhook } from './webhook.js';

const SEED = '22'.repeat(32);
const signer = new QQBotSignature(SEED);

function makeRequest(body: string, timestamp = '1720000000', signature = signer.sign(timestamp, body)): Request {
	return new Request('https://example.com/webhook', {
		method: 'POST',
		headers: {
			'x-signature-ed25519': signature,
			'x-signature-timestamp': timestamp,
			'content-type': 'application/json',
		},
		body,
	});
}

describe('QQBotWebhook', () => {
	it('响应 op13 挑战', async () => {
		const webhook = new QQBotWebhook({ secret: SEED });
		const payload = { op: 13, d: { plain_token: 'token-1', event_ts: '1720000000' } };
		const response = await webhook.handleRequest(makeRequest(JSON.stringify(payload)));
		expect(response.status).toBe(200);
		const result = await response.json();
		expect(result).toEqual({
			plain_token: 'token-1',
			signature: signer.sign('1720000000', 'token-1'),
		});
	});

	it('op13 验证请求缺少签名头时拒绝', async () => {
		const webhook = new QQBotWebhook({ secret: SEED });
		const payload = { op: 13, d: { plain_token: 'token-1', event_ts: '1720000000' } };
		const response = await webhook.handleRequest(
			new Request('https://example.com/webhook', {
				method: 'POST',
				headers: { 'content-type': 'application/json', 'user-agent': 'QQBot-Callback', 'x-bot-appid': '11111111' },
				body: JSON.stringify(payload),
			}),
		);
		expect(response.status).toBe(401);
	});

	it('事件推送(会带签名)拒绝错误签名', async () => {
		const webhook = new QQBotWebhook({ secret: SEED });
		const body = JSON.stringify({ op: 0, t: 'C2C_MESSAGE_CREATE', d: { id: 'event-1' } });
		const response = await webhook.handleRequest(makeRequest(body, '1', '00'.repeat(64)));
		expect(response.status).toBe(401);
	});

	it('分发 op0 事件并返回 op0', async () => {
		const events: IQQWebhookEvent[] = [];
		const webhook = new QQBotWebhook({
			secret: SEED,
			onEvent: (event) => {
				events.push(event);
			},
		});
		const payload = { op: 0, t: 'C2C_MESSAGE_CREATE', s: 1, d: { id: 'event-1', content: 'hello' } };
		const response = await webhook.handleRequest(makeRequest(JSON.stringify(payload)));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ op: 0 });
		expect(events).toHaveLength(1);
		expect(events[0].kind).toBe('C2C_MESSAGE_CREATE');
		expect(events[0].data).toEqual({ id: 'event-1', content: 'hello' });
	});

	it('事件处理抛出时返回 500 以便 QQ 重试', async () => {
		const webhook = new QQBotWebhook({
			secret: SEED,
			onEvent: () => {
				throw new Error('db down');
			},
		});
		const response = await webhook.handleRequest(makeRequest('{"op":0,"t":"X","d":{}}'));
		expect(response.status).toBe(500);
	});

	it('拒绝非 POST 与非 JSON', async () => {
		const webhook = new QQBotWebhook({ secret: SEED });
		expect((await webhook.handleRequest(new Request('https://example.com', { method: 'GET' }))).status).toBe(405);
		expect((await webhook.handleRequest(makeRequest('not json'))).status).toBe(400);
	});
});
