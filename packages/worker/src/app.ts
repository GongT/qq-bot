import { QQBotApiError, QQBotSignature } from '@gongt/qq-bot-sdk';
import { convertCaughtError } from '@idlebox/common';
import { authenticate, hasValidBasicAuth } from './auth.js';
import {
	cleanupExpired,
	cleanupExpiredHandshakes,
	deleteEvent,
	ensureSchema,
	insertEvent,
	insertWebhookHandshake,
	listEvents,
	listWebhookHandshakes,
	removeConsumer,
	retryEvent,
	upsertConsumer,
} from './db.js';
import { isWebUiEnabled, webhookSecret, type IWorkerEnv, type IWorkerExecutionContext } from './env.js';
import { cleanupExpiredMedia, mediaResponse, readStoredMedia, removeMedia, storeUploadedMedia } from './media-service.js';
import { notificationHub } from './notification-hub.js';
import { notifyConsumers } from './notifications.js';
import { extractMessage, matchSpecialCommand, specialCommandReply, type IQQMessageEventData } from './qq-event.js';
import { errorResponse, jsonResponse } from './responses.js';
import { createSdk, replyCommand, sendMessage, type ISendMessageInput } from './send-service.js';
import { renderUiPage } from './ui/page.js';

const EVENT_STATUSES = new Set(['pending', 'processing', 'done', 'failed']);
const EVENT_ID_PATH = /^\/api\/events\/(\d+)$/;
const EVENT_RETRY_PATH = /^\/api\/events\/(\d+)\/retry$/;
const API_MEDIA_PATH = /^\/api\/media\/([0-9a-f]+)$/;
const CONSUMER_PATH = /^\/api\/consumer\/(.+)$/;
const MEDIA_PATH = /^\/media\/([0-9a-f]+)$/;
const HTTPS_URL = /^https:\/\//;

function parsePositiveInt(value: string | null, fallback: number, max: number): number {
	if (!value) return fallback;
	const parsed = Number.parseInt(value, 10);
	if (!Number.isFinite(parsed) || parsed < 1) return fallback;
	return Math.min(parsed, max);
}

async function readJson(request: Request): Promise<unknown> {
	try {
		return await request.json();
	} catch {
		throw new Error('请求体不是有效 JSON');
	}
}

function errorStatus(error: unknown): number {
	if (error instanceof QQBotApiError) return 502;
	return 400;
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function webhookOutcome(status: number, op: number | null): string {
	if (status === 200) return op === 13 ? 'challenge_ok' : 'ok';
	if (status === 401) return 'signature_failed';
	if (status === 400) return 'invalid_request';
	if (status === 405) return 'method_not_allowed';
	if (status >= 500) return 'internal_error';
	return 'failed';
}

function webhookReason(responseBody: string): string | null {
	try {
		const parsed = JSON.parse(responseBody) as { message?: unknown; error?: unknown };
		if (typeof parsed.message === 'string') return parsed.message;
		if (typeof parsed.error === 'string') return parsed.error;
	} catch {
		// 响应不是 JSON 时不提取原因
	}
	return null;
}

export async function handleWebhookRequest(request: Request, env: IWorkerEnv, ctx: IWorkerExecutionContext): Promise<Response> {
	await ensureSchema(env.EVENTS_DB);
	const method = request.method;
	const path = new URL(request.url).pathname;
	const userAgent = request.headers.get('user-agent');
	const botAppid = request.headers.get('x-bot-appid');
	const signature = request.headers.get('x-signature-ed25519');
	const signatureTimestamp = request.headers.get('x-signature-timestamp');

	let rawBody = '';
	let parsed: Record<string, unknown> | null = null;
	if (method === 'POST') {
		try {
			rawBody = await request.clone().text();
			const parsedBody = JSON.parse(rawBody);
			if (isRecordValue(parsedBody)) parsed = parsedBody;
		} catch {
			// 保留原始请求体用于日志，后续由 SDK 返回解析错误
		}
	}
	const op = parsed && typeof parsed.op === 'number' ? parsed.op : null;
	const data = parsed && isRecordValue(parsed.d) ? parsed.d : null;
	const plainToken = data && typeof data.plain_token === 'string' ? data.plain_token : null;
	const eventTs = data && typeof data.event_ts === 'string' ? data.event_ts : null;
	const eventKind = parsed && typeof parsed.t === 'string' ? parsed.t : null;

	try {
		const sdk = createSdk(env);
		const webhook = sdk.createWebhook<IQQMessageEventData>({
			onEvent: async (event) => {
				const info = extractMessage(event.kind, event.data);
				if (info) {
					const command = matchSpecialCommand(info.content);
					if (command) {
						const reply = specialCommandReply(command, info);
						ctx.waitUntil(
							replyCommand(env, info.target, reply, event.data.id, sdk).catch((error: unknown) => {
								console.error(`webhook: 回复特殊指令失败 kind=${event.kind}`, error);
							}),
						);
						return;
					}
				}

				await insertEvent(env.EVENTS_DB, event.kind, event.data);
				ctx.waitUntil(
					notificationHub(env)
						.fetch('https://notification.internal/broadcast', { method: 'POST' })
						.then((response) => {
							if (!response.ok) throw new Error(`广播返回 HTTP ${response.status}`);
						})
						.catch((error: unknown) => {
							console.error('webhook: 广播新消息通知失败', error);
						}),
				);
				ctx.waitUntil(
					notifyConsumers(env).catch((error: unknown) => {
						console.error('webhook: 发布新消息通知失败', error);
					}),
				);
			},
		});
		const response = await webhook.handleRequest(request);
		if (method === 'POST' && (op === 13 || response.status >= 400)) {
			const responseBody = await response
				.clone()
				.text()
				.catch(() => '');
			await insertWebhookHandshake(env.EVENTS_DB, {
				method,
				path,
				user_agent: userAgent,
				bot_appid: botAppid,
				signature,
				signature_timestamp: signatureTimestamp,
				op,
				event_kind: eventKind,
				plain_token: plainToken,
				event_ts: eventTs,
				request_body: op === 13 || !parsed ? rawBody.slice(0, 4000) : null,
				response_status: response.status,
				outcome: webhookOutcome(response.status, op),
				reason: webhookReason(responseBody),
				response_body: responseBody.slice(0, 2000),
			}).catch((error: unknown) => {
				console.error('webhook: 写入握手记录失败', error);
			});
		}
		return response;
	} catch (error: unknown) {
		const caughtError = convertCaughtError(error);
		const message = caughtError.message;
		console.error('webhook: 握手/事件处理异常', error);
		const response = errorResponse(500, caughtError);
		if (method === 'POST') {
			await insertWebhookHandshake(env.EVENTS_DB, {
				method,
				path,
				user_agent: userAgent,
				bot_appid: botAppid,
				signature,
				signature_timestamp: signatureTimestamp,
				op,
				event_kind: eventKind,
				plain_token: plainToken,
				event_ts: eventTs,
				request_body: op === 13 || !parsed ? rawBody.slice(0, 4000) : null,
				response_status: 500,
				outcome: 'internal_error',
				reason: message,
				response_body: message.slice(0, 2000),
			}).catch((logError: unknown) => {
				console.error('webhook: 写入握手记录失败', logError);
			});
		}
		return response;
	}
}

async function handleSend(request: Request, env: IWorkerEnv): Promise<Response> {
	try {
		let input: unknown;
		if (request.method === 'GET') {
			const params = new URL(request.url).searchParams;
			input = {
				kind: params.get('kind') ?? undefined,
				openid: params.get('openid') ?? undefined,
				content: params.get('content') ?? params.get('conetnt') ?? undefined,
			};
		} else {
			input = await readJson(request);
		}
		if (!isRecordValue(input)) return errorResponse(400, new Error('发送请求体无效'));
		const result = await sendMessage(env, input as ISendMessageInput);
		return jsonResponse({ ok: true, data: result });
	} catch (error: unknown) {
		return errorResponse(errorStatus(error), convertCaughtError(error));
	}
}

async function handleMediaUpload(request: Request, env: IWorkerEnv): Promise<Response> {
	try {
		const form = await request.formData();
		const file = form.get('file');
		if (!(file instanceof Blob)) return errorResponse(400, new Error('缺少 file 字段'));
		const filename = form.get('filename');
		const contentType = form.get('contentType');
		const stored = await storeUploadedMedia(
			env,
			file,
			typeof filename === 'string' && filename ? filename : file instanceof File ? file.name : 'media',
			typeof contentType === 'string' && contentType ? contentType : file.type,
		);
		return jsonResponse({ ok: true, data: stored }, 201);
	} catch (error: unknown) {
		return errorResponse(400, convertCaughtError(error));
	}
}

async function handleMediaRead(env: IWorkerEnv, id: string): Promise<Response> {
	const { row, data } = await readStoredMedia(env, id);
	if (!row || !data) return errorResponse(404, new Error('媒体不存在或已过期'));
	return mediaResponse(row, data);
}

async function handleEventsList(request: Request, env: IWorkerEnv): Promise<Response> {
	const url = new URL(request.url);
	const page = parsePositiveInt(url.searchParams.get('page'), 1, 1_000_000);
	const limit = parsePositiveInt(url.searchParams.get('limit'), 20, 100);
	const rawStatus = url.searchParams.get('status') ?? '';
	const status = EVENT_STATUSES.has(rawStatus) ? rawStatus : undefined;
	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100) || undefined;
	const result = await listEvents(env.EVENTS_DB, { page, limit, status, query });
	return jsonResponse({ ok: true, ...result });
}

async function handleVerifySignature(request: Request, env: IWorkerEnv): Promise<Response> {
	try {
		const body = (await readJson(request)) as { signature?: unknown; timestamp?: unknown; body?: unknown };
		if (typeof body.signature !== 'string' || typeof body.timestamp !== 'string' || typeof body.body !== 'string') {
			return errorResponse(400, new Error('签名验证需要 signature、timestamp、body 三个字符串'));
		}
		// 复用 SDK 的 Ed25519 验签实现
		const valid = new QQBotSignature(webhookSecret(env)).verify(body.timestamp, body.body, body.signature.trim());
		return jsonResponse({ ok: true, valid });
	} catch (error: unknown) {
		return errorResponse(400, convertCaughtError(error));
	}
}

async function handleApi(request: Request, env: IWorkerEnv, url: URL): Promise<Response> {
	const path = url.pathname;

	if (request.method === 'GET' && path === '/api/health') {
		return jsonResponse({ ok: true });
	}
	if (request.method === 'GET' && path === '/api/notifications') {
		return notificationHub(env).fetch(request);
	}
	if (request.method === 'GET' && path === '/api/events') {
		return handleEventsList(request, env);
	}
	if (request.method === 'GET' && path === '/api/webhook-handshakes') {
		const page = parsePositiveInt(url.searchParams.get('page'), 1, 1_000_000);
		const limit = parsePositiveInt(url.searchParams.get('limit'), 20, 100);
		const result = await listWebhookHandshakes(env.EVENTS_DB, { page, limit });
		return jsonResponse({ ok: true, ...result });
	}
	if (request.method === 'POST' && path === '/api/webhook/verify') {
		return handleVerifySignature(request, env);
	}
	const eventMatch = EVENT_ID_PATH.exec(path);
	if (eventMatch) {
		const id = Number.parseInt(eventMatch[1], 10);
		if (request.method === 'DELETE') {
			const deleted = await deleteEvent(env.EVENTS_DB, id);
			return deleted ? jsonResponse({ ok: true }) : errorResponse(404, new Error('事件不存在'));
		}
		return errorResponse(405, new Error('不支持的请求方法'));
	}
	const retryMatch = EVENT_RETRY_PATH.exec(path);
	if (retryMatch && request.method === 'POST') {
		const id = Number.parseInt(retryMatch[1], 10);
		const retried = await retryEvent(env.EVENTS_DB, id);
		return retried ? jsonResponse({ ok: true }) : errorResponse(404, new Error('事件不存在'));
	}

	if ((request.method === 'POST' || request.method === 'GET') && path === '/api/send') {
		const response = await handleSend(request, env);
		if (request.method === 'GET') response.headers.set('cache-control', 'no-store');
		return response;
	}
	if (request.method === 'POST' && path === '/api/media') return handleMediaUpload(request, env);
	const mediaMatch = API_MEDIA_PATH.exec(path);
	if (mediaMatch && request.method === 'DELETE') {
		const removed = await removeMedia(env, mediaMatch[1]);
		return removed ? jsonResponse({ ok: true }) : errorResponse(404, new Error('媒体不存在'));
	}

	if (request.method === 'POST' && path === '/api/consumer') {
		let body: { id?: unknown; notifyUrl?: unknown };
		try {
			body = (await readJson(request)) as { id?: unknown; notifyUrl?: unknown };
		} catch (error: unknown) {
			return errorResponse(400, convertCaughtError(error));
		}
		if (typeof body.id !== 'string' || !body.id || typeof body.notifyUrl !== 'string' || !HTTPS_URL.test(body.notifyUrl)) {
			return errorResponse(400, new Error('consumer 注册需要 id 与 https notifyUrl'));
		}
		await upsertConsumer(env.EVENTS_DB, body.id, body.notifyUrl);
		return jsonResponse({ ok: true });
	}
	const consumerMatch = CONSUMER_PATH.exec(path);
	if (consumerMatch && request.method === 'DELETE') {
		await removeConsumer(env.EVENTS_DB, decodeURIComponent(consumerMatch[1]));
		return jsonResponse({ ok: true });
	}

	return errorResponse(404, new Error('接口不存在'));
}

export async function handleFetch(request: Request, env: IWorkerEnv, ctx: IWorkerExecutionContext): Promise<Response> {
	await ensureSchema(env.EVENTS_DB);
	const url = new URL(request.url);
	const path = url.pathname;

	try {
		if (path === '/webhook' || path === '/webhook/qq') {
			return await handleWebhookRequest(request, env, ctx);
		}

		const mediaMatch = MEDIA_PATH.exec(path);
		if (mediaMatch && request.method === 'GET') {
			return await handleMediaRead(env, mediaMatch[1]);
		}

		if (path === '/' || path === '/ui') {
			if (!isWebUiEnabled(env)) return new Response('页面未启用', { status: 404 });
			if (!hasValidBasicAuth(request, env)) {
				return new Response('需要认证', { status: 401, headers: { 'www-authenticate': 'Basic realm="qq-bot"' } });
			}
			return new Response(renderUiPage(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
		}

		if (path === '/api' || path.startsWith('/api/')) {
			const auth = authenticate(request, env);
			if (!auth.ok) return auth.response ?? errorResponse(401, new Error('认证失败'));
			return await handleApi(request, env, url);
		}

		return new Response('Not Found', { status: 404 });
	} catch (error: unknown) {
		console.error(`worker: 请求处理失败 ${request.method} ${path}`, error);
		return errorResponse(500, convertCaughtError(error));
	}
}

export async function handleScheduled(env: IWorkerEnv): Promise<void> {
	await ensureSchema(env.EVENTS_DB);
	const events = await cleanupExpired(env.EVENTS_DB);
	const handshakes = await cleanupExpiredHandshakes(env.EVENTS_DB);
	const media = await cleanupExpiredMedia(env);
	const consumers = await env.EVENTS_DB.prepare('DELETE FROM consumers WHERE updated_at < ?')
		.bind(Date.now() - 10 * 60 * 1000)
		.run();
	console.log(`worker: 定时清理完成 events=${events.events} leases=${events.leases} handshakes=${handshakes} media=${media} consumers=${consumers.meta.changes}`);
}
