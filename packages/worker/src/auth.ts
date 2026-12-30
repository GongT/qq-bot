import type { IWorkerEnv } from './env.js';
import { isWebUiEnabled } from './env.js';

const BASIC_AUTH = /^Basic\s+(.+)$/i;

function timingSafeEqual(a: string, b: string): boolean {
	const left = new TextEncoder().encode(a);
	const right = new TextEncoder().encode(b);
	let diff = left.length ^ right.length;
	const length = Math.max(left.length, right.length);
	for (let i = 0; i < length; i++) {
		diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
	}
	return diff === 0;
}

function decodeBasic(value: string): string {
	try {
		return atob(value);
	} catch {
		return '';
	}
}

/** 判断请求是否通过 basic auth(供 WebUI 使用) */
export function hasValidBasicAuth(request: Request, env: IWorkerEnv): boolean {
	if (!isWebUiEnabled(env) || !env.WEB_UI_AUTH) return false;
	const header = request.headers.get('authorization') ?? '';
	const match = BASIC_AUTH.exec(header);
	if (!match) return false;
	return timingSafeEqual(decodeBasic(match[1]), env.WEB_UI_AUTH);
}

export interface IAuthResult {
	readonly ok: boolean;
	readonly response?: Response;
}

/**
 * API 认证: 仅允许 Authorization 头(QQBot PSK 或 WebUI Basic)与 GET 参数 psk
 * 同时强制 HTTPS
 */
export function authenticate(request: Request, env: IWorkerEnv): IAuthResult {
	const url = new URL(request.url);
	if (url.protocol !== 'https:') {
		return { ok: false, response: new Response('必须使用 HTTPS', { status: 400 }) };
	}

	if (hasValidBasicAuth(request, env)) return { ok: true };

	const psk = env.HTTP_PSK;
	if (!psk) {
		return {
			ok: false,
			response: new Response(JSON.stringify({ ok: false, error: '服务端未配置 HTTP_PSK' }), { status: 503, headers: { 'content-type': 'application/json' } }),
		};
	}

	const header = request.headers.get('authorization');
	if (header) {
		const token = header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
		if (timingSafeEqual(token, psk)) return { ok: true };
	}

	const queryToken = url.searchParams.get('psk');
	if (queryToken && timingSafeEqual(queryToken, psk)) return { ok: true };

	return { ok: false, response: new Response(JSON.stringify({ ok: false, error: '认证失败' }), { status: 401, headers: { 'content-type': 'application/json' } }) };
}
