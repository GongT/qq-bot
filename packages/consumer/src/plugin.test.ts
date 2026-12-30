import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRootLogger } from '@idlebox/logger';
import type { IEvent, IEventHandler } from 'context';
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

		const event: IEvent = { id: 1, receivedAt: 1, eventKind: 'C2C_MESSAGE_CREATE', payload: { content: 'hi' } };
		expect(handlers[0].filter(event)).toBe(true);
		await handlers[0].process(event);
		expect(log).toHaveBeenCalledWith(expect.stringContaining('hi'));
		await plugin.stop();
		log.mockRestore();
	});
});
