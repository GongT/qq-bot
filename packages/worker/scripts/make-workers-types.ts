import { execa } from 'execa';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadEnv } from '../../../build/shared.config.ts';

loadEnv();

const outFile = resolve(import.meta.dirname, '../src/workers-types.d.ts');
// 某些运行环境的主目录只读，将 Cloudflare CLI 的配置目录固定到工作区内
const configHome = resolve(import.meta.dirname, '../.cloudflare/config');
await mkdir(configHome, { recursive: true });
process.env.XDG_CONFIG_HOME = configHome;

await execa('cf', ['workers', 'types', '--include-runtime', '--output', outFile], {
	stdin: 'ignore',
	stdout: 'inherit',
	stderr: 'inherit',
	env: { ...process.env, XDG_CONFIG_HOME: configHome },
});
