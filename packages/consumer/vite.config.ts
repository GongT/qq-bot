import { defineConfig } from 'vite';
import checker from 'vite-plugin-checker';

export default defineConfig({
	plugins: [
		checker({
			typescript: true,
			biome: true,
			root: 'src',
			terminal: true,
			overlay: false,
		}),
	],
	environments: {
		worker: { build: { sourcemap: true } },
	},
});
