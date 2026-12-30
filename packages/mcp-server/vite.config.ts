import { resolve } from 'node:path';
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
	build: {
		lib: {
			entry: resolve(import.meta.dirname, 'src/index.ts'),
			formats: ['es'],
			fileName: 'index',
		},
		outDir: 'lib',
		emptyOutDir: true,
		rollupOptions: {
			external: [/^node:/, /^@modelcontextprotocol\//, '@idlebox/cli', '@idlebox/common', '@idlebox/node', 'yaml', 'zod'],
		},
	},
});
