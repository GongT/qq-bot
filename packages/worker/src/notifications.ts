import { CONSUMER_TTL_MS } from './env.js';
import type { IWorkerEnv } from './env.js';
import { listActiveConsumers, ensureSchema } from './db.js';

export interface INotifyPayload {
	readonly notify: true;
}

const defaultFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

/** 向所有活跃 consumer 发送“新消息到达”通知，不携带任何事件内容 */
export async function notifyConsumers(env: IWorkerEnv, now = Date.now(), fetchImpl: typeof fetch = defaultFetch): Promise<void> {
	await ensureSchema(env.EVENTS_DB);
	const consumers = await listActiveConsumers(env.EVENTS_DB, now - CONSUMER_TTL_MS);
	if (consumers.length === 0) return;

	const payload: INotifyPayload = { notify: true };
	await Promise.allSettled(
		consumers.map(async (consumer) => {
			try {
				await fetchImpl(consumer.notify_url, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(payload),
					signal: AbortSignal.timeout(5000),
				});
			} catch {
				// 通知失败不影响事件写入，consumer 仍会轮询
			}
		}),
	);
}
