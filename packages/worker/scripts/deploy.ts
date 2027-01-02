import { execa } from 'execa';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { loadEnv, SECRETS } from '../../../build/shared.config.ts';

loadEnv();

const doit = execa({
	stdin: 'ignore',
	stdout: 'inherit',
	stderr: 'inherit',
});

const cfCliData = resolve(import.meta.dirname, '../.cloudflare');

const envVarFile = resolve(cfCliData, 'secret-file');
let text = '';
for (const key of SECRETS) {
	text += `${key}=${process.env[key] || ''}\n`;
}
writeFileSync(envVarFile, text, 'utf-8');

process.env.MEDIA_KV_ID = await cachedGetKvId(process.env.CLOUDFLARE_KV_NAME || 'qq-bot-media');
async function cachedGetKvId(name: string) {
	const cacheFile = resolve(cfCliData, 'kv-id.txt');
	try {
		return readFileSync(cacheFile, 'utf-8').trim();
	} catch {}

	const { stdout } = await execa('cf', ['kv', 'namespaces', 'list'], {
		stderr: 'inherit',
		stdout: 'pipe',
	});
	const list = JSON.parse(stdout);
	let id = '';
	const kv = list.find((i: any) => i.title === name);
	if (kv) {
		id = kv.id;
	} else {
		console.error('创建KV, id=%s', name);
		const { stdout } = await execa('cf', ['kv', 'namespaces', 'create', name], { stderr: 'inherit' });
		id = JSON.parse(stdout).id;
	}
	writeFileSync(cacheFile, id, 'utf-8');
	return id;
}

try {
	await doit`cf deploy --secrets-file ${envVarFile} --force`;

	console.error('部署命令完成');
} catch (e: any) {
	console.error(e);
	console.error('\n\n\x1b[38;5;9m 💥部署失败!\x1b[0m');
	process.exit(e?.code ?? 1);
}

await setTimeout(2000);

try {
	let data: { ok: boolean; error: string } = { ok: false, error: '这不可能发生' };
	for (let i = 3; i > 0; i--) {
		const resp = await fetch(`https://${process.env.CF_DOMAIN}/api/health`, {
			headers: { Authorization: `Bearer ${process.env.HTTP_PSK}` },
		});

		const body = await resp.text();
		try {
			data = JSON.parse(body);
		} catch {
			if (i > 1) continue;
			throw new Error(`返回异常: ${resp.status} ${resp.statusText}: ${body}`);
		}
	}
	if (!data.ok) throw new Error(`健康检查失败: ${data.error}`);

	console.error('\n\n\x1b[38;5;10m✅ 成功!\x1b[0m');

	console.error('\n如果这是首次部署，则需要打开qq机器人开放平台: https://q.qq.com');
	console.error('修改你的 Webhook 地址为: https://%s/webhook', process.env.CF_DOMAIN);
	process.exit(0);
} catch (e: any) {
	console.error('\n\n\x1b[38;5;9m 💥部署后请求失败: %s\x1b[0m', e?.message ?? e);
	process.exit(1);
}
