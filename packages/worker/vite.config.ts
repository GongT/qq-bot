import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
import checker from 'vite-plugin-checker';

export default defineConfig({
	plugins: [
		cloudflare({
			viteEnvironment: { name: 'worker' },
		}),
		checker({
			typescript: true,
			biome: {
				command: 'check',
				flags: '--diagnostic-level=warn',
			},
			root: 'src',
			terminal: true,
			overlay: false,
		}),
	],
	environments: {
		worker: { build: { sourcemap: true } },
	},
});
