import { bindings, defineConfig, exports, triggers } from 'cf/config';
import { resolve } from 'node:path';
import { loadEnv, SECRETS, VARS } from '../../build/shared.config.ts';

const envs = loadEnv();

const envBindings: Record<string, any> = {};
for (const secret of SECRETS) {
	envBindings[secret] = bindings.secret();
}
for (const v of VARS) {
	envBindings[v] = bindings.text(envs[v]);
}

// 供 Worker 生成对外媒体 URL
envBindings.CF_DOMAIN = bindings.text(envs.CF_DOMAIN);
envBindings.EVENTS_DB = bindings.d1({ name: envs.CLOUDFLARE_EVENTS_DB || 'qq-bot-events' });

envBindings.MEDIA_KV = bindings.kv({ id: envs.MEDIA_KV_ID });
envBindings.NOTIFICATIONS = bindings.durableObject({ worker: 'qq-bot', exportName: 'NotificationHub' });

export default defineConfig({
	worker: {
		name: 'qq-bot',
		compatibilityDate: '2026-11-29',
		compatibilityFlags: ['nodejs_compat'],
		entrypoint: resolve(import.meta.dirname, 'src/index.ts'),
		exports: { NotificationHub: exports.durableObject({ storage: 'sqlite' }) },
		observability: { enabled: false },
		env: envBindings,
		workersDev: false,
		domains: [envs.CF_DOMAIN],
		triggers: [triggers.scheduled({ schedule: '0 * * * *' })],
	},
});
