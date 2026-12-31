import { findUpUntilSync } from '@idlebox/node';
import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';

const repoRootFile = findUpUntilSync({ file: 'pnpm-workspace.yaml', from: import.meta.dirname });
if (!repoRootFile) throw new Error('repo root (pnpm-workspace.yaml) not found');
const repoRoot = dirname(repoRootFile);

config({
	path: resolve(repoRoot, '.env.vars'),
});

process.argv = [process.argv[0], resolve(import.meta.dirname, 'index.ts'), '-dd', `--config=${resolve(import.meta.dirname, '../config.yaml')}`];
await import('./index.js');
