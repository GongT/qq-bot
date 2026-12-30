import type { IEvent, IEventHandler, IPluginContext } from 'context';
import { describe, expect, it, vi } from 'vitest';
import { activate } from './index.js';

function makeContext(): { context: IPluginContext; handler: () => IEventHandler } {
	let registered: IEventHandler | undefined;
	const context = {
		register: vi.fn(),
		addEventHandler: vi.fn((handler: IEventHandler) => {
			registered = handler;
			return { dispose: vi.fn() };
		}),
		readMedia: vi.fn(),
		downloadMedia: vi.fn(),
		uploadMedia: vi.fn(),
		sendText: vi.fn(),
		sendMarkdown: vi.fn(),
		sendMedia: vi.fn(),
	} as unknown as IPluginContext;
	return { context, handler: () => registered! };
}

const event: IEvent = {
	id: 1,
	receivedAt: 1000,
	eventKind: 'C2C_MESSAGE_CREATE',
	payload: { content: 'hello', author: { user_openid: 'u1' } },
};

describe('consumer-example', () => {
	it('注册事件处理器并过滤非消息事件', () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const { context, handler } = makeContext();
		activate(context);
		const registered = handler();
		expect(registered.filter(event)).toBe(true);
		expect(registered.filter({ ...event, eventKind: 'GROUP_ADD_ROBOT' })).toBe(false);
		registered.process(event);
		expect(log).toHaveBeenCalledWith(expect.stringContaining('hello'));
		expect(log).toHaveBeenCalledWith(expect.stringContaining('u1'));
		log.mockRestore();
	});
});
