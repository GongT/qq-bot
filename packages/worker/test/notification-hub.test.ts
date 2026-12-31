import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationHub } from '../src/notification-hub.js';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('NotificationHub', () => {
	it('广播空消息给所有连接，单个连接失败不影响其他连接', async () => {
		const first = { send: vi.fn() };
		const failed = {
			send: vi.fn(() => {
				throw new Error('已断开');
			}),
		};
		const last = { send: vi.fn() };
		const autoResponse = vi.fn();
		const state = {
			setWebSocketAutoResponse: autoResponse,
			getWebSockets: () => [first, failed, last],
		};
		vi.stubGlobal(
			'WebSocketRequestResponsePair',
			class {
				constructor(
					public readonly request: string,
					public readonly response: string,
				) {}
			},
		);
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const hub = new NotificationHub(state as unknown as DurableObjectState);

		expect(autoResponse).toHaveBeenCalledOnce();
		const response = await hub.fetch(new Request('https://notification.internal/broadcast', { method: 'POST' }));
		expect(response.status).toBe(204);
		expect(first.send).toHaveBeenCalledWith('');
		expect(failed.send).toHaveBeenCalledWith('');
		expect(last.send).toHaveBeenCalledWith('');
		expect(log).toHaveBeenCalledOnce();
	});
});
