import { dirname } from "node:path";
import { config as dotenvConfig } from "dotenv";

export const SECRETS = ["QQ_APP_ID", "QQ_SECRET"] as const;
export const VARS = [] as const;
const common = ["CF_DOMAIN"] as const;

export const ROOT = dirname(import.meta.dirname)

export function loadEnv(): Record<
	(typeof SECRETS | typeof common | typeof VARS)[number],
	string
> {
	const dot_debug = false;
	dotenvConfig({
		debug: dot_debug,
		override: true,
		path: [`${ROOT}/.env.vars.example`, `${ROOT}/.env.vars`],
		quiet: !dot_debug,
	});

	for (const secret of [...SECRETS, ...common, ...VARS]) {
		if (!process.env[secret]) {
			throw new Error(`缺少 ${secret} 环境变量`);
		}
	}

	return process.env as any;
}
