import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

const CAMEL_CASE = /[A-Z]/g;
const LEADING_BOM = /^\uFEFF/;

export interface IConfigData {
	readonly file: string;
	readonly values: ReadonlyMap<string, unknown>;
}

export const EMPTY_CONFIG: IConfigData = {
	file: '',
	values: new Map(),
};

/**
 * 读取 YAML 或 JSON 配置文件，把键名统一为命令行选项去掉 "--" 后的写法
 * 例: workerUrl 与 worker-url 等价
 */
export async function readConfigFile(filePath: string, knownKeys?: ReadonlySet<string>): Promise<IConfigData> {
	const file = resolve(filePath);
	let text: string;
	try {
		text = await readFile(file, 'utf8');
	} catch (error: unknown) {
		throw new Error(`读取配置文件失败 ${file}: ${describeError(error)}`, { cause: error });
	}

	const parsed = parseDocument(file, text);
	return { file, values: collectValues(file, parsed, knownKeys) };
}

export function configString(config: IConfigData, key: string): string | undefined {
	const value = config.values.get(key);
	if (value === undefined) return undefined;
	if (typeof value !== 'string') throw new TypeError(`配置项 ${key} 必须是字符串`);
	return value;
}

export function configNumber(config: IConfigData, key: string): number | undefined {
	const value = config.values.get(key);
	if (value === undefined) return undefined;
	if (typeof value !== 'number' && typeof value !== 'string') {
		throw new TypeError(`配置项 ${key} 必须是整数`);
	}
	const numeric = Number(value);
	if (!Number.isInteger(numeric)) throw new TypeError(`配置项 ${key} 必须是整数`);
	return numeric;
}

export function configBoolean(config: IConfigData, key: string): boolean | undefined {
	const value = config.values.get(key);
	if (value === undefined) return undefined;
	if (typeof value === 'boolean') return value;
	if (value === 'true') return true;
	if (value === 'false') return false;
	throw new TypeError(`配置项 ${key} 必须是 true 或 false`);
}

export function configStringList(config: IConfigData, key: string): string[] | undefined {
	const value = config.values.get(key);
	if (value === undefined) return undefined;
	if (typeof value === 'string') return [value];
	if (Array.isArray(value) && value.every((item): item is string => typeof item === 'string')) return value;
	throw new TypeError(`配置项 ${key} 必须是字符串或字符串列表`);
}

function parseDocument(file: string, text: string): unknown {
	const content = text.replace(LEADING_BOM, '');
	const ext = extname(file).toLowerCase();
	if (ext === '.json') {
		return parseWithContext(file, () => JSON.parse(content));
	}
	if (ext === '.yaml' || ext === '.yml') {
		return parseWithContext(file, () => parseYaml(content));
	}
	throw new Error(`不支持的配置文件类型 ${ext || '(没有扩展名)'}: ${file}，请使用 .yaml、.yml 或 .json`);
}

function parseWithContext<T>(file: string, parse: () => T): T {
	try {
		return parse();
	} catch (error: unknown) {
		throw new Error(`解析配置文件失败 ${file}: ${describeError(error)}`, { cause: error });
	}
}

function collectValues(file: string, parsed: unknown, knownKeys: ReadonlySet<string> | undefined): Map<string, unknown> {
	const values = new Map<string, unknown>();
	if (parsed === null || parsed === undefined) return values;
	if (typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new Error(`配置文件 ${file} 的内容必须是一组“名称: 值”`);
	}

	for (const [rawKey, value] of Object.entries(parsed)) {
		const key = rawKey.trim().replace(CAMEL_CASE, (char) => `-${char.toLowerCase()}`);
		if (knownKeys && !knownKeys.has(key)) {
			throw new Error(`配置文件 ${file} 含有未知配置项 "${rawKey}"`);
		}
		if (value === null || value === undefined) continue;
		values.set(key, value);
	}
	return values;
}

function describeError(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
