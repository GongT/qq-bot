import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRootLogger } from '@idlebox/logger';
import { QQEventKind, QQMessageKind, type IEvent, type IEventHandler } from 'context';
import { describe, expect, it, vi } from 'vitest';
import type { Daemon } from './daemon.js';
import { Plugin } from './plugin.js';

createRootLogger('consumer-test');

describe('Plugin', () => {
	it('加载 consumer-example 并注册事件处理器', async () => {
		const root = resolve(import.meta.dirname, '../../consumer-example');
		const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
		const handlers: IEventHandler[] = [];
		const daemon = {
			_register: vi.fn(),
			addEventHandler(handler: IEventHandler) {
				handlers.push(handler);
				return { dispose: () => undefined };
			},
		};
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const plugin = new Plugin(packageJson, root);
		await plugin.start(daemon as unknown as Daemon);
		expect(handlers).toHaveLength(1);

		const event: IEvent<QQEventKind.C2C_MESSAGE_CREATE> = {
			id: 1,
			receivedAt: 1,
			eventKind: QQEventKind.C2C_MESSAGE_CREATE,
			payload: {
				id: 'message',
				content: 'hi',
				timestamp: '2026-07-21T10:00:00+08:00',
				author: { id: 'user', username: 'name', avatar: '', bot: false, user_openid: 'user' },
				message_type: QQMessageKind.TEXT,
				message_scene: { source: 'default', ext: [] },
				attachments: [],
			},
		};
		expect(handlers[0].filter(event)).toBe(false);
		await handlers[0].process(event);
		expect(log).toHaveBeenCalledWith(expect.stringContaining('hi'));
		await plugin.stop();
		log.mockRestore();
	});
});
