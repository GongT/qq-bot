import { parseQQEventKind, QQEventKind, QQMessageKind, type IEvent, type IEventHandler, type IPluginContext } from 'context';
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
		sendMedia: vi.fn(),
	} as unknown as IPluginContext;
	return { context, handler: () => registered! };
}

const event: IEvent<QQEventKind.C2C_MESSAGE_CREATE> = {
	id: 1,
	receivedAt: 1000,
	eventKind: QQEventKind.C2C_MESSAGE_CREATE,
	payload: {
		id: 'message',
		content: 'hello',
		timestamp: '2026-07-21T10:00:00+08:00',
		author: { id: 'u1', username: 'name', avatar: '', bot: false, user_openid: 'u1' },
		message_type: QQMessageKind.TEXT,
		message_scene: { source: 'default', ext: [] },
		attachments: [],
	},
};

describe('consumer-example', () => {
	it('显示事件但不请求处理', () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const { context, handler } = makeContext();
		activate(context);
		const registered = handler();
		expect(registered.filter(event)).toBe(false);
		expect(
			registered.filter({
				...event,
				eventKind: QQEventKind.GROUP_ADD_ROBOT,
				payload: { timestamp: 1000, group_openid: 'group', op_member_openid: 'member' },
			}),
		).toBe(false);
		registered.process(event);
		expect(log).toHaveBeenCalledWith(expect.stringContaining('hello'));
		expect(log).toHaveBeenCalledWith(expect.stringContaining('u1'));
		expect(log).toHaveBeenCalledWith(expect.stringContaining('群 group'));
		expect(registered.filter({ ...event, eventKind: parseQQEventKind('FUTURE_EVENT'), payload: { author: null, attachments: [null] } })).toBe(false);
		expect(log).toHaveBeenCalledWith(expect.stringContaining('未知类型'));
		log.mockRestore();
	});
});
