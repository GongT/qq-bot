import { bindings, defineConfig, type JsonBinding, type SecretBinding, type TextBinding } from 'cf/config';
import { resolve } from 'node:path';
import { loadEnv, SECRETS, VARS } from '../../build/shared.config.ts';

const envs = loadEnv();

const envBindings: Record<string, SecretBinding | TextBinding | JsonBinding> = {};
for (const secret of SECRETS) {
	envBindings[secret] = bindings.secret();
}

for (const v of VARS) {
	envBindings[v] = bindings.text(envs[v]);
}

export default defineConfig({
	worker: {
		name: 'qq-bot',
		compatibilityDate: '2026-11-29',
		compatibilityFlags: ['nodejs_compat'],
		entrypoint: resolve(import.meta.dirname, 'src/index.ts'),
		observability: {
			enabled: false,
		},
		env: envBindings,

		workersDev: false,
		domains: [],
	},
});
