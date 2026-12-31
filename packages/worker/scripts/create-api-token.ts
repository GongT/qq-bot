import { execa } from 'execa';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { loadEnv, ROOT } from '../../../build/shared.config.ts';

const ACCOUNT_PERMISSION_GROUPS = [
	'Account Settings Read',
	'Workers Scripts Read',
	'Workers Scripts Write',
	'Workers KV Storage Metadata Read',
	'Workers KV Storage Read',
	'Workers KV Storage Write',
	'D1 Read',
	'D1 Write',
] as const;

const ZONE_PERMISSION_GROUPS = ['Workers Routes Write'] as const;
const PERMISSION_GROUP_NAMES = [...ACCOUNT_PERMISSION_GROUPS, ...ZONE_PERMISSION_GROUPS];

let cfBaseEnv: NodeJS.ProcessEnv = process.env;

interface IPermissionGroup {
	readonly id: string;
	readonly name: string;
}

interface ICloudflareTokenResponse {
	readonly value?: unknown;
	readonly result?: { readonly value?: unknown };
}

function printHelp(): void {
	console.error(`用法: create-api-token [选项]
生成可用于 Worker 部署、D1/KV 管理和 consumer 运行的 Cloudflare API Token。
需要先通过 cf auth login 登录，或提供具有创建 Token 权限的现有凭据。

选项:
  --account-id <id>    Cloudflare 账户 ID，默认从环境变量或账号列表读取
  --zone-id <id>       域名所在 Zone ID，默认根据 CF_DOMAIN 自动查找
  --name <name>        Token 名称
  --expires-on <date>  Token 到期时间(ISO 8601)
  --save-env           将 Token 和账户 ID 写入 .env.vars
  --dry-run            只验证请求，不创建 Token
  --use-env-token      使用现有 CLOUDFLARE_API_TOKEN 创建，默认使用 cf auth login 登录态
  --help               显示帮助`);
}

function parseOptions(): ReturnType<typeof parseArgs>['values'] {
	const { values } = parseArgs({
		options: {
			'account-id': { type: 'string' },
			'zone-id': { type: 'string' },
			name: { type: 'string' },
			'expires-on': { type: 'string' },
			'save-env': { type: 'boolean', default: false },
			'dry-run': { type: 'boolean', default: false },
			'use-env-token': { type: 'boolean', default: false },
			help: { type: 'boolean', default: false, short: 'h' },
		},
		allowPositionals: false,
		args: process.argv.slice(2).filter((arg) => arg !== '--'),
	});
	return values;
}

async function cfJson<T>(args: string[], env: NodeJS.ProcessEnv = cfBaseEnv): Promise<T> {
	try {
		const { stdout } = await execa('cf', args, {
			stdin: 'ignore',
			stdout: 'pipe',
			stderr: 'pipe',
			env,
		});
		try {
			return JSON.parse(stdout) as T;
		} catch {
			throw new Error(`cf ${args.join(' ')} 的返回不是有效 JSON: ${stdout.slice(0, 300)}`);
		}
	} catch (error: unknown) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`执行 cf ${args.join(' ')} 失败: ${detail}`);
	}
}

async function resolveAccountId(option: string | undefined): Promise<string> {
	const fromOption = option || process.env.CLOUDFLARE_ACCOUNT_ID;
	if (fromOption) return fromOption;

	const accounts = await cfJson<Array<{ id: string; name: string }>>(['accounts', 'list']);
	if (accounts.length === 1) return accounts[0].id;
	if (accounts.length === 0) throw new Error('未找到 Cloudflare 账户，请先执行 cf auth login');
	const list = accounts.map((account) => `  ${account.name} (${account.id})`).join('\n');
	throw new Error(`检测到多个 Cloudflare 账户，请用 --account-id 指定：\n${list}`);
}

async function resolveZoneId(accountId: string, option: string | undefined): Promise<string> {
	const fromOption = option || process.env.CLOUDFLARE_ZONE_ID;
	if (fromOption) return fromOption;

	const domain = process.env.CF_DOMAIN;
	if (!domain) throw new Error('缺少 CF_DOMAIN，无法确定域名所属 Zone；可通过 --zone-id 指定');

	const zones = await cfJson<Array<{ id: string; name: string }>>(['zones', 'list', '--account-id', accountId, '--per-page', '100']);
	const zone = zones.filter((item) => domain === item.name || domain.endsWith(`.${item.name}`)).sort((a, b) => b.name.length - a.name.length)[0];
	if (!zone) throw new Error(`找不到域名 ${domain} 对应的 Cloudflare Zone，请用 --zone-id 指定`);
	return zone.id;
}

async function resolvePermissionGroups(): Promise<Map<string, string>> {
	const groups = await cfJson<IPermissionGroup[]>(['accounts', 'tokens', 'permission-groups', 'list']);
	const result = new Map<string, string>();
	for (const name of PERMISSION_GROUP_NAMES) {
		const group = groups.find((item) => item.name === name);
		if (!group) throw new Error(`Cloudflare 权限组不存在: ${name}`);
		result.set(name, group.id);
	}
	return result;
}

function permissionGroupsFor(names: readonly string[], ids: Map<string, string>): Array<{ id: string }> {
	return names.map((name) => ({ id: ids.get(name) ?? '' }));
}

function buildPolicies(accountId: string, zoneId: string, groupIds: Map<string, string>) {
	return [
		{
			effect: 'allow',
			permission_groups: permissionGroupsFor(ACCOUNT_PERMISSION_GROUPS, groupIds),
			resources: { [`com.cloudflare.api.account.${accountId}`]: '*' },
		},
		{
			effect: 'allow',
			permission_groups: permissionGroupsFor(ZONE_PERMISSION_GROUPS, groupIds),
			resources: { [`com.cloudflare.api.account.zone.${zoneId}`]: '*' },
		},
	];
}

function tokenValueFromResponse(response: ICloudflareTokenResponse): string | undefined {
	if (typeof response.value === 'string') return response.value;
	if (typeof response.result?.value === 'string') return response.result.value;
	return undefined;
}

function setEnvValue(file: string, key: string, value: string): void {
	let text = '';
	try {
		text = readFileSync(file, 'utf8');
	} catch {
		text = '';
	}
	const line = `${key}=${value}`;
	const pattern = new RegExp(`^\\s*#?\\s*${key}=.*$`, 'm');
	if (pattern.test(text)) {
		text = text.replace(pattern, line);
	} else {
		if (text && !text.endsWith('\n')) text += '\n';
		text += `${line}\n`;
	}
	writeFileSync(file, text, { encoding: 'utf8', mode: 0o600 });
}

function defaultTokenName(): string {
	const stamp = new Date()
		.toISOString()
		.replaceAll(/[-:TZ.]/g, '')
		.slice(0, 14);
	return `qq-bot-api-${stamp}`;
}

async function main(): Promise<void> {
	const values = parseOptions();
	if (values.help) {
		printHelp();
		return;
	}

	loadEnv();
	cfBaseEnv = { ...process.env };
	// 默认使用 cf auth login 的登录态；生成出的 Token 没有创建 Token 的权限
	if (!values['use-env-token']) delete cfBaseEnv.CLOUDFLARE_API_TOKEN;
	const accountId = await resolveAccountId(values['account-id'] as string | undefined);
	const zoneId = await resolveZoneId(accountId, values['zone-id'] as string | undefined);
	const groupIds = await resolvePermissionGroups();
	const policies = buildPolicies(accountId, zoneId, groupIds);
	const name = (values.name as string | undefined) || defaultTokenName();
	const expiresOn = values['expires-on'] as string | undefined;

	const args = ['accounts', 'tokens', 'create', '--name', name, '--policies', JSON.stringify(policies)];
	if (expiresOn) args.push('--expires-on', expiresOn);
	if (values['dry-run']) args.push('--dry-run');

	const cfEnv: NodeJS.ProcessEnv = { ...cfBaseEnv, CLOUDFLARE_ACCOUNT_ID: accountId };
	if (values['dry-run']) {
		await execa('cf', args, { stdin: 'ignore', stdout: 'inherit', stderr: 'inherit', env: cfEnv });
		return;
	}

	const response = await cfJson<ICloudflareTokenResponse>(args, cfEnv);
	const token = tokenValueFromResponse(response);
	if (!token) {
		throw new Error(`Token 创建响应中没有 value 字段: ${JSON.stringify(response).slice(0, 500)}`);
	}

	console.log('\nCloudflare API Token 已创建:');
	console.log(token);
	console.log('\n写入 .env.vars 可使用 --save-env');
	console.log('consumer 配置文件中的 cf-api-token 填写同一个值');

	if (values['save-env']) {
		const envFile = resolve(ROOT, '.env.vars');
		setEnvValue(envFile, 'CLOUDFLARE_API_TOKEN', token);
		setEnvValue(envFile, 'CLOUDFLARE_ACCOUNT_ID', accountId);
		console.log(`\n已写入 ${envFile}`);
	}
}

await main().catch((error: unknown) => {
	console.error('创建 Cloudflare API Token 失败:', error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
