import { MEDIA_TTL_MS, publicBaseUrl } from './env.js';
import type { IWorkerEnv } from './env.js';
import { deleteMedia, ensureSchema, getMedia, insertMedia, listExpiredMedia } from './db.js';

export const MAX_MEDIA_SIZE = 20 * 1024 * 1024;
const MEDIA_URI = /^qqbot-media:\/\/([^/?#]+)$/;

export const ALLOWED_MEDIA_TYPES = ['image/', 'video/', 'audio/'];

export interface IStoredMedia {
	readonly id: string;
	readonly filename: string;
	readonly contentType: string;
	readonly size: number;
	readonly createdAt: number;
	readonly expiresAt: number;
	readonly url: string;
	readonly uri: string;
}

function toStoredMedia(
	env: IWorkerEnv,
	row: { id: string; filename: string; content_type: string; size: number; created_at: number; expires_at: number },
): IStoredMedia {
	return {
		id: row.id,
		filename: row.filename,
		contentType: row.content_type,
		size: row.size,
		createdAt: row.created_at,
		expiresAt: row.expires_at,
		url: `${publicBaseUrl(env)}/media/${row.id}`,
		uri: `qqbot-media://${row.id}`,
	};
}

export function mediaIdFromUri(uri: string): string | null {
	const match = MEDIA_URI.exec(uri);
	return match ? match[1] : null;
}

export async function storeUploadedMedia(env: IWorkerEnv, data: Blob, filename: string, contentType: string | undefined, now = Date.now()): Promise<IStoredMedia> {
	if (data.size <= 0) throw new Error('上传的文件为空');
	if (data.size > MAX_MEDIA_SIZE) throw new Error('上传的文件超过 20MB 限制');
	const type = contentType || data.type || 'application/octet-stream';
	if (!ALLOWED_MEDIA_TYPES.some((prefix) => type.startsWith(prefix))) {
		throw new Error(`不支持的媒体类型: ${type}`);
	}

	const id = crypto.randomUUID().replaceAll('-', '');
	const safeFilename = filename.replaceAll(/[\r\n"\\/]/g, '_') || 'media';
	const row = {
		id,
		filename: safeFilename,
		content_type: type,
		size: data.size,
		created_at: now,
		expires_at: now + MEDIA_TTL_MS,
		r2_key: `media/${id}`,
	};

	const bytes = await data.arrayBuffer();
	await env.MEDIA_KV.put(row.r2_key, bytes, { expirationTtl: Math.ceil(MEDIA_TTL_MS / 1000) });
	await ensureSchema(env.EVENTS_DB);
	await insertMedia(env.EVENTS_DB, row);
	return toStoredMedia(env, row);
}

export async function readStoredMedia(
	env: IWorkerEnv,
	id: string,
	now = Date.now(),
): Promise<{ row: Awaited<ReturnType<typeof getMedia>>; data: ArrayBuffer | null }> {
	await ensureSchema(env.EVENTS_DB);
	const row = await getMedia(env.EVENTS_DB, id);
	if (!row || row.expires_at < now) return { row, data: null };
	const data = await env.MEDIA_KV.get(row.r2_key, { type: 'arrayBuffer' });
	return { row, data };
}

export async function removeMedia(env: IWorkerEnv, id: string): Promise<boolean> {
	await ensureSchema(env.EVENTS_DB);
	const row = await deleteMedia(env.EVENTS_DB, id);
	if (!row) return false;
	await env.MEDIA_KV.delete(row.r2_key);
	return true;
}

/** 清理过期的代传媒体(KV 对象与 D1 记录) */
export async function cleanupExpiredMedia(env: IWorkerEnv, now = Date.now()): Promise<number> {
	await ensureSchema(env.EVENTS_DB);
	const rows = await listExpiredMedia(env.EVENTS_DB, now);
	let removed = 0;
	for (const row of rows) {
		try {
			await env.MEDIA_KV.delete(row.r2_key);
			await deleteMedia(env.EVENTS_DB, row.id);
			removed++;
		} catch {
			// 下一轮清理继续尝试
		}
	}
	return removed;
}

export function mediaResponse(row: { filename: string; content_type: string; size: number; expires_at: number }, data: ArrayBuffer, now = Date.now()): Response {
	const maxAge = Math.max(0, Math.floor((row.expires_at - now) / 1000));
	return new Response(data, {
		headers: {
			'content-type': row.content_type,
			'content-length': String(row.size),
			'content-disposition': `inline; filename="${row.filename}"`,
			'cache-control': `private, max-age=${maxAge}`,
		},
	});
}
