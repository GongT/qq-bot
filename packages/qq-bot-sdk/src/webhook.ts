import { QQBotSignature } from './tools/sign.js';
import type { IQQWebhookChallenge, IQQWebhookEnvelope } from './types.js';

export interface IQQWebhookEvent<T = unknown> {
	readonly kind: string;
	readonly data: T;
	readonly raw: IQQWebhookEnvelope<T>;
}

export interface IQQWebhookOptions<T = unknown> {
	/** BotSecret，作为 Ed25519 种子 */
	readonly secret: string;
	readonly onEvent?: (event: IQQWebhookEvent<T>) => void | Promise<void>;
}

const EMPTY_BODY = JSON.stringify({ op: 0 });

function jsonResponse(body: string, status = 200): Response {
	return new Response(body, {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8' },
	});
}

/** 接收 QQ Webhook 回调: 校验签名、处理 op13 挑战、分发 op0 事件 */
export class QQBotWebhook<T = unknown> {
	private readonly signature: QQBotSignature;

	constructor(private readonly options: IQQWebhookOptions<T>) {
		this.signature = new QQBotSignature(options.secret);
	}

	async handleRequest(request: Request): Promise<Response> {
		if (request.method !== 'POST') {
			return jsonResponse(JSON.stringify({ message: '仅支持 POST' }), 405);
		}

		const timestamp = request.headers.get('x-signature-timestamp') ?? '';
		const signature = request.headers.get('x-signature-ed25519') ?? '';
		const body = await request.text();
		if (!timestamp || !this.signature.verify(timestamp, body, signature)) {
			return jsonResponse(JSON.stringify({ message: '签名校验失败' }), 401);
		}

		let envelope: IQQWebhookEnvelope<T>;
		try {
			envelope = JSON.parse(body);
		} catch {
			return jsonResponse(JSON.stringify({ message: '请求体不是有效 JSON' }), 400);
		}

		if (envelope.op === 13) {
			const challenge = envelope.d as IQQWebhookChallenge | undefined;
			if (!challenge || typeof challenge.plain_token !== 'string' || typeof challenge.event_ts !== 'string') {
				return jsonResponse(JSON.stringify({ message: '挑战载荷无效' }), 400);
			}
			return jsonResponse(
				JSON.stringify({
					plain_token: challenge.plain_token,
					signature: this.signature.sign(challenge.event_ts, challenge.plain_token),
				}),
			);
		}

		if (envelope.op === 0) {
			if (!envelope.t || envelope.d === undefined) {
				return jsonResponse(JSON.stringify({ message: '事件载荷无效' }), 400);
			}
			try {
				await this.options.onEvent?.({
					kind: envelope.t,
					data: envelope.d,
					raw: envelope,
				});
			} catch {
				// 交由 QQ 重试，避免静默丢事件
				return jsonResponse(JSON.stringify({ message: '事件处理失败' }), 500);
			}
		}

		return new Response(EMPTY_BODY, {
			status: 200,
			headers: { 'content-type': 'application/json; charset=utf-8' },
		});
	}
}
