import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRootLogger } from '@idlebox/logger';
import { describe, expect, it, vi } from 'vitest';
import { CloudflaredTunnel } from './tunnel.js';

createRootLogger('consumer-test');

async function makeFakeCloudflared(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'qq-bot-cloudflared-'));
	const file = join(dir, 'cloudflared');
	await writeFile(file, '#!/usr/bin/env node\nconsole.error("INF | https://fake-tunnel-abc.trycloudflare.com |");\nsetInterval(() => {}, 1000);\n', 'utf8');
	await chmod(file, 0o755);
	return file;
}

describe('CloudflaredTunnel', () => {
	it('启动本地通知服务、解析隧道地址并响应通知', async () => {
		const onNotify = vi.fn();
		const registerNotifyUrl = vi.fn(async () => undefined);
		const unregister = vi.fn(async () => undefined);
		const tunnel = new CloudflaredTunnel({
			port: 0,
			onNotify,
			registerNotifyUrl,
			unregister,
			cloudflaredPath: await makeFakeCloudflared(),
			startupTimeoutMs: 5000,
		});

		try {
			const notifyUrl = await tunnel.start();
			expect(notifyUrl).toBe('https://fake-tunnel-abc.trycloudflare.com/notify');
			expect(notifyUrl).toBe('https://fake-tunnel-abc.trycloudflare.com/notify');
			expect(registerNotifyUrl).toHaveBeenCalledWith(notifyUrl);
			const port = tunnel.port;
			expect(port).toBeGreaterThan(0);

			const response = await fetch(`http://127.0.0.1:${port}/notify`, { method: 'POST', body: '{}' });
			expect(response.status).toBe(204);
			expect(onNotify).toHaveBeenCalledTimes(1);

			const notFound = await fetch(`http://127.0.0.1:${port}/other`, { method: 'GET' });
			expect(notFound.status).toBe(404);
		} finally {
			await tunnel.stop();
		}
		expect(unregister).toHaveBeenCalledTimes(1);
	});
});
