import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadServerConfig } from './config.js';

async function writeConfig(content: string, filename = 'config.yaml'): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'admin-mcp-config-'));
	const file = join(dir, filename);
	await writeFile(file, content, 'utf8');
	return file;
}

describe('loadServerConfig', () => {
	it('从 YAML 读取服务地址、密钥与管理员映射', async () => {
		const file = await writeConfig(`
workerUrl: https://notify.example.com/
psk: secret
admins:
  alice:
    kind: user
    openid: user-1
  operations: group:group-1
`);
		const config = await loadServerConfig({ configFile: file, env: {} });
		expect(config.workerUrl).toBe('https://notify.example.com');
		expect(config.psk).toBe('secret');
		expect(config.admins.get('alice')).toEqual({ kind: 'user', openid: 'user-1' });
		expect(config.admins.get('operations')).toEqual({ kind: 'group', openid: 'group-1' });
	});

	it('环境变量覆盖配置文件，NOTIFY_ADMINS 使用 JSON', async () => {
		const file = await writeConfig(
			`
workerUrl: https://old.example.com
psk: old
admins:
  old: user:old-id
`,
			'config.json',
		);
		const config = await loadServerConfig({
			configFile: file,
			env: {
				NOTIFY_WORKER_URL: 'https://new.example.com',
				NOTIFY_WORKER_PSK: 'new-secret',
				NOTIFY_ADMINS: JSON.stringify({ alice: { kind: 'user', openid: 'new-id' } }),
			},
		});
		expect(config.workerUrl).toBe('https://new.example.com');
		expect(config.psk).toBe('new-secret');
		expect(config.admins.has('old')).toBe(false);
		expect(config.admins.get('alice')).toEqual({ kind: 'user', openid: 'new-id' });
	});

	it('拒绝缺少管理员、未知配置项与无效目标', async () => {
		const missing = await writeConfig('workerUrl: https://notify.example.com\npsk: secret\nadmins: {}\n');
		await expect(loadServerConfig({ configFile: missing, env: {} })).rejects.toThrow(/未配置管理员/);

		const unknown = await writeConfig('workerUrl: https://notify.example.com\npsk: secret\nadmins:\n  a: user:1\nunknownKey: 1\n');
		await expect(loadServerConfig({ configFile: unknown, env: {} })).rejects.toThrow(/未知配置项/);

		const invalid = await writeConfig('workerUrl: https://notify.example.com\npsk: secret\nadmins:\n  a: nobody:1\n');
		await expect(loadServerConfig({ configFile: invalid, env: {} })).rejects.toThrow(/发送目标必须是/);
	});

	it('拒绝非 http(s) 的服务地址', async () => {
		await expect(loadServerConfig({ workerUrl: 'file:///tmp/x', psk: 'secret', env: { NOTIFY_ADMINS: '{"a":"user:1"}' } })).rejects.toThrow(/http 或 https/);
	});
});
