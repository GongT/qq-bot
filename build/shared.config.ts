import { config as dotenvConfig } from 'dotenv';
import { accessSync, constants, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

type VARS = (typeof SECRETS | typeof VARS | typeof OPTIONAL)[number];

/* secret 变量，将作为 bindings.secret() 由deploy使用 */
export const SECRETS = ['QQ_SECRET', 'HTTP_PSK', 'QQ_BOT_SECRET', 'WEB_UI_AUTH'] as const;
/* 普通环境变量，将作为 bindings.text() 使用 */
export const VARS = ['QQ_APP_ID', 'CF_DOMAIN', 'WEB_UI_ENABLED', 'ADMIN_OPENID'] as const;
/* 其他变量，本地使用，不会传给worker */
export const OPTIONAL = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_EVENTS_DB', 'MEDIA_KV_ID'] as const;

const optionals: VARS[] = ['CF_DOMAIN', 'QQ_BOT_SECRET', 'WEB_UI_AUTH', 'WEB_UI_ENABLED', 'ADMIN_OPENID'];

export const ROOT = dirname(import.meta.dirname);

let env_loaded = false;
export function loadEnv(): Record<VARS, string> {
	if (env_loaded) return process.env as any;
	env_loaded = true;

	for (const key of [...optionals, ...OPTIONAL]) {
		if (!process.env[key]) process.env[key] = '';
	}

	const dot_debug = false;
	dotenvConfig({
		debug: dot_debug,
		override: true,
		path: [`${ROOT}/.env.vars.example`, `${ROOT}/.env.vars`],
		quiet: !dot_debug,
	});

	for (const key of [...SECRETS, ...VARS]) {
		if (process.env[key] === undefined) {
			throw new Error(`缺少环境变量: ${key}`);
		}
	}

	if (!process.env.CF_DOMAIN) {
		throw new Error('当前版本暂不支持使用workers.dev，需要配置CF_DOMAIN');
	}

	// SDH 的主目录只读，将 Cloudflare CLI 的配置目录设为当前目录，需要手动复制
	// cp -rT ~/.config/cloudflare ./.home/cloudflare
	const normalConfig = process.env.XDG_CONFIG_HOME || resolve(homedir(), '.config');
	try {
		mkdirSync(resolve(normalConfig, 'cloudflare'), { recursive: true });
		const file = resolve(normalConfig, 'cloudflare/state.json');
		accessSync(file, constants.W_OK);
	} catch (e: any) {
		const configHome = resolve(ROOT, '.home');
		console.error(e?.message ?? e);
		console.error('detected readonly config folder, switching to %s', configHome);
		process.env.XDG_CONFIG_HOME = configHome;
	}

	return process.env as any;
}
