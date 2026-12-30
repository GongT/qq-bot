import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { parse as parseYaml } from 'yaml';

export interface IRecipientTarget {
	readonly kind: 'user' | 'group';
	readonly openid: string;
}

export interface IServerConfig {
	readonly workerUrl: string;
	readonly psk: string;
	readonly admins: ReadonlyMap<string, IRecipientTarget>;
}

export interface IConfigInput {
	readonly configFile?: string;
	readonly workerUrl?: string;
	readonly psk?: string;
	readonly env?: NodeJS.ProcessEnv;
}

const TARGET_STRING = /^(user|group):(.+)$/;
const TRAILING_SLASHES = /\/+$/;
const CONFIG_KEYS = new Set(['workerUrl', 'worker-url', 'psk', 'admins']);

/** 读取并合并 MCP 服务器配置，优先级: 命令行 > 环境变量 > 配置文件 */
export async function loadServerConfig(input: IConfigInput = {}): Promise<IServerConfig> {
	const env = input.env ?? process.env;
	const configFile = input.configFile ?? env.NOTIFY_CONFIG;
	const fileConfig = configFile ? await readConfigFile(configFile) : {};

	const workerUrlRaw = input.workerUrl ?? env.NOTIFY_WORKER_URL ?? pickString(fileConfig, ['workerUrl', 'worker-url']);
	const psk = input.psk ?? env.NOTIFY_WORKER_PSK ?? pickString(fileConfig, ['psk']);
	const adminsRaw = env.NOTIFY_ADMINS !== undefined ? parseJson(env.NOTIFY_ADMINS) : fileConfig.admins;

	if (!workerUrlRaw) throw new Error('未配置服务地址(workerUrl / NOTIFY_WORKER_URL)');
	if (!psk) throw new Error('未配置访问密钥(psk / NOTIFY_WORKER_PSK)');
	const workerUrl = normalizeUrl(workerUrlRaw);
	const admins = parseAdmins(adminsRaw);
	if (admins.size === 0) throw new Error('未配置管理员(admins)');

	return { workerUrl, psk, admins };
}

async function readConfigFile(file: string): Promise<Record<string, unknown>> {
	let text: string;
	try {
		text = await readFile(file, 'utf8');
	} catch (error: unknown) {
		throw new Error(`读取配置文件失败 ${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
	}
	let parsed: unknown;
	try {
		// JSON 是 YAML 的子集，统一按 YAML 解析
		parsed = parseYaml(text);
	} catch (error: unknown) {
		throw new Error(`解析配置文件失败 ${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
	}
	if (parsed === null || parsed === undefined) return {};
	if (!isRecord(parsed)) throw new Error(`配置文件 ${file} 的内容必须是对象`);
	for (const key of Object.keys(parsed)) {
		if (!CONFIG_KEYS.has(key)) throw new Error(`配置文件 ${file} 含有未知配置项 "${key}"`);
	}
	return parsed;
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch (error: unknown) {
		throw new Error(`环境变量 NOTIFY_ADMINS 不是有效 JSON: ${error instanceof Error ? error.message : String(error)}`);
	}
}

function pickString(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
	for (const key of keys) {
		const value = record[key];
		if (value === undefined || value === null) continue;
		if (typeof value !== 'string') throw new Error(`配置项 ${key} 必须是字符串`);
		return value;
	}
	return undefined;
}

function normalizeUrl(value: string): string {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`服务地址不是有效 URL: ${value}`);
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') {
		throw new Error(`服务地址必须使用 http 或 https: ${value}`);
	}
	return value.replace(TRAILING_SLASHES, '');
}

function parseAdmins(value: unknown): Map<string, IRecipientTarget> {
	if (value === undefined || value === null) return new Map();
	if (!isRecord(value)) throw new Error('配置项 admins 必须是管理员名称到发送目标的映射');

	const admins = new Map<string, IRecipientTarget>();
	for (const [name, target] of Object.entries(value)) {
		if (!name) throw new Error('管理员名称不能为空');
		admins.set(name, parseTarget(name, target));
	}
	return admins;
}

function parseTarget(name: string, value: unknown): IRecipientTarget {
	if (typeof value === 'string') {
		const match = TARGET_STRING.exec(value);
		if (!match) throw new Error(`管理员 "${name}" 的发送目标必须是 user:<id> 或 group:<id>`);
		return { kind: match[1] as IRecipientTarget['kind'], openid: match[2] };
	}
	if (isRecord(value)) {
		const kind = value.kind;
		const openid = value.openid;
		if ((kind === 'user' || kind === 'group') && typeof openid === 'string' && openid) {
			return { kind, openid };
		}
	}
	throw new Error(`管理员 "${name}" 的发送目标配置无效`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
