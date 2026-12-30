import { QQBotApiError } from '@gongt/qq-bot-sdk';
import { authenticate, hasValidBasicAuth } from './auth.js';
import { cleanupExpired, deleteEvent, ensureSchema, insertEvent, listEvents, removeConsumer, retryEvent, upsertConsumer } from './db.js';
import { isWebUiEnabled, type IWorkerEnv, type IWorkerExecutionContext } from './env.js';
import { cleanupExpiredMedia, mediaResponse, readStoredMedia, removeMedia, storeUploadedMedia } from './media-service.js';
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

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export async function handleWebhookRequest(request: Request, env: IWorkerEnv, ctx: IWorkerExecutionContext): Promise<Response> {
	await ensureSchema(env.EVENTS_DB);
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
				notifyConsumers(env).catch((error: unknown) => {
					console.error('webhook: 发布新消息通知失败', error);
				}),
			);
		},
	});
	return webhook.handleRequest(request);
}

async function handleSend(request: Request, env: IWorkerEnv): Promise<Response> {
	try {
		const input = (await readJson(request)) as ISendMessageInput;
		if (!input || typeof input !== 'object') return errorResponse(400, '发送请求体无效');
		const result = await sendMessage(env, input);
		return jsonResponse({ ok: true, data: result });
	} catch (error: unknown) {
		return errorResponse(errorStatus(error), errorMessage(error));
	}
}

async function handleMediaUpload(request: Request, env: IWorkerEnv): Promise<Response> {
	try {
		const form = await request.formData();
		const file = form.get('file');
		if (!(file instanceof Blob)) return errorResponse(400, '缺少 file 字段');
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
		return errorResponse(400, errorMessage(error));
	}
}

async function handleMediaRead(env: IWorkerEnv, id: string): Promise<Response> {
	const { row, object } = await readStoredMedia(env, id);
	if (!row || !object) return errorResponse(404, '媒体不存在或已过期');
	return mediaResponse(row, object);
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

async function handleApi(request: Request, env: IWorkerEnv, url: URL): Promise<Response> {
	const path = url.pathname;

	if (request.method === 'GET' && path === '/api/health') {
		return jsonResponse({ ok: true });
	}
	if (request.method === 'GET' && path === '/api/events') {
		return handleEventsList(request, env);
	}
	const eventMatch = EVENT_ID_PATH.exec(path);
	if (eventMatch) {
		const id = Number.parseInt(eventMatch[1], 10);
		if (request.method === 'DELETE') {
			const deleted = await deleteEvent(env.EVENTS_DB, id);
			return deleted ? jsonResponse({ ok: true }) : errorResponse(404, '事件不存在');
		}
		return errorResponse(405, '不支持的请求方法');
	}
	const retryMatch = EVENT_RETRY_PATH.exec(path);
	if (retryMatch && request.method === 'POST') {
		const id = Number.parseInt(retryMatch[1], 10);
		const retried = await retryEvent(env.EVENTS_DB, id);
		return retried ? jsonResponse({ ok: true }) : errorResponse(404, '事件不存在');
	}

	if (request.method === 'POST' && path === '/api/send') return handleSend(request, env);
	if (request.method === 'POST' && path === '/api/media') return handleMediaUpload(request, env);
	const mediaMatch = API_MEDIA_PATH.exec(path);
	if (mediaMatch && request.method === 'DELETE') {
		const removed = await removeMedia(env, mediaMatch[1]);
		return removed ? jsonResponse({ ok: true }) : errorResponse(404, '媒体不存在');
	}

	if (request.method === 'POST' && path === '/api/consumer') {
		let body: { id?: unknown; notifyUrl?: unknown };
		try {
			body = (await readJson(request)) as { id?: unknown; notifyUrl?: unknown };
		} catch (error: unknown) {
			return errorResponse(400, errorMessage(error));
		}
		if (typeof body.id !== 'string' || !body.id || typeof body.notifyUrl !== 'string' || !HTTPS_URL.test(body.notifyUrl)) {
			return errorResponse(400, 'consumer 注册需要 id 与 https notifyUrl');
		}
		await upsertConsumer(env.EVENTS_DB, body.id, body.notifyUrl);
		return jsonResponse({ ok: true });
	}
	const consumerMatch = CONSUMER_PATH.exec(path);
	if (consumerMatch && request.method === 'DELETE') {
		await removeConsumer(env.EVENTS_DB, decodeURIComponent(consumerMatch[1]));
		return jsonResponse({ ok: true });
	}

	return errorResponse(404, '接口不存在');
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
			if (!auth.ok) return auth.response ?? errorResponse(401, '认证失败');
			return await handleApi(request, env, url);
		}

		return new Response('Not Found', { status: 404 });
	} catch (error: unknown) {
		console.error(`worker: 请求处理失败 ${request.method} ${path}`, error);
		return errorResponse(500, errorMessage(error));
	}
}

export async function handleScheduled(env: IWorkerEnv): Promise<void> {
	await ensureSchema(env.EVENTS_DB);
	const events = await cleanupExpired(env.EVENTS_DB);
	const media = await cleanupExpiredMedia(env);
	const consumers = await env.EVENTS_DB.prepare('DELETE FROM consumers WHERE updated_at < ?')
		.bind(Date.now() - 10 * 60 * 1000)
		.run();
	console.log(`worker: 定时清理完成 events=${events.events} leases=${events.leases} media=${media} consumers=${consumers.meta.changes}`);
}
