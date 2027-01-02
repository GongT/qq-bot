export interface IWorkerEnv {
	readonly QQ_APP_ID: string;
	readonly QQ_SECRET: string;
	readonly QQ_BOT_SECRET?: string;
	readonly CF_DOMAIN: string;
	/** 通过 Authorization 头或 ?psk= 传递的预共享密钥 */
	readonly HTTP_PSK?: string;
	readonly ADMIN_OPENID?: string;
	readonly WEB_UI_ENABLED?: string;
	readonly WEB_UI_AUTH?: string;
	readonly EVENTS_DB: D1Database;
	readonly MEDIA_KV: KVNamespace;
	readonly NOTIFICATIONS: DurableObjectNamespace;
}

export interface IWorkerExecutionContext {
	waitUntil(promise: Promise<unknown>): void;
}

export function isWebUiEnabled(env: IWorkerEnv): boolean {
	return (env.WEB_UI_ENABLED ?? '').toLowerCase() === 'true';
}

export function webhookSecret(env: IWorkerEnv): string {
	return env.QQ_BOT_SECRET || env.QQ_SECRET;
}

export function publicBaseUrl(env: IWorkerEnv): string {
	return `https://${env.CF_DOMAIN}`;
}

/** 代传媒体保留时长: 1 天 */
export const MEDIA_TTL_MS = 24 * 60 * 60 * 1000;
/** 事件保留时长: 1 天 */
export const EVENT_TTL_MS = 24 * 60 * 60 * 1000;
/** consumer 通知地址的有效期 */
export const CONSUMER_TTL_MS = 10 * 60 * 1000;
/** Webhook 握手记录的保留时长 */
export const HANDSHAKE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
