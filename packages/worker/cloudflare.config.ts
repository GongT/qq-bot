import { bindings, defineConfig, triggers } from 'cf/config';
import { resolve } from 'node:path';
import { loadEnv, SECRETS, VARS } from '../../build/shared.config.ts';

const envs = loadEnv();

const envBindings: Record<string, any> = {};
for (const secret of SECRETS) {
	envBindings[secret] = bindings.secret();
}
for (const secret of ['QQ_BOT_SECRET', 'HTTP_PSK'] as const) {
	envBindings[secret] = bindings.secret();
}

for (const v of VARS) {
	envBindings[v] = bindings.text(envs[v]);
}
envBindings.WEB_UI_ENABLED = bindings.text(process.env.WEB_UI_ENABLED ?? 'false');
envBindings.WEB_UI_AUTH = bindings.text(process.env.WEB_UI_AUTH ?? '');

envBindings.EVENTS_DB = bindings.d1({ name: 'qq-bot-events' });
envBindings.MEDIA_BUCKET = bindings.r2({ name: 'qq-bot-media' });

export default defineConfig({
	worker: {
		name: 'qq-bot',
		compatibilityDate: '2026-11-29',
		compatibilityFlags: ['nodejs_compat'],
		entrypoint: resolve(import.meta.dirname, 'src/index.ts'),
		observability: { enabled: false },
		env: envBindings,
		workersDev: false,
		domains: [envs.CF_DOMAIN],
		triggers: [triggers.scheduled({ schedule: '0 * * * *' })],
	},
});
