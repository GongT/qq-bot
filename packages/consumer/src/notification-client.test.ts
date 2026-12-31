import { createRootLogger } from '@idlebox/logger';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	class FakeWebSocket extends EventTarget {
		static readonly sockets: FakeWebSocket[] = [];
		readonly send = vi.fn();
		readonly close = vi.fn();

		constructor(
			public readonly url: URL,
			public readonly options: { headers: Record<string, string>; dispatcher?: unknown },
		) {
			super();
			FakeWebSocket.sockets.push(this);
		}
	}
	return { FakeWebSocket };
});

vi.mock('undici', async (importOriginal) => {
	const original = await importOriginal<typeof import('undici')>();
	return { ...original, WebSocket: mocks.FakeWebSocket };
});

import { NotificationClient } from './notification-client.js';

createRootLogger('consumer-notification-test');

describe('NotificationClient', () => {
	beforeEach(() => {
		mocks.FakeWebSocket.sockets.length = 0;
		vi.useFakeTimers();
		vi.spyOn(Math, 'random').mockReturnValue(0);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('认证连接并只在建连和收到空通知时唤醒', async () => {
		const wake = vi.fn();
		const client = new NotificationClient('https://example.com/', 'secret', 'http://127.0.0.1:8080', wake);
		client.start();
		const socket = mocks.FakeWebSocket.sockets[0];
		expect(socket.url.href).toBe('wss://example.com/api/notifications');
		expect(socket.options.headers.authorization).toBe('Bearer secret');
		expect(socket.options.dispatcher).toBeDefined();
		socket.dispatchEvent(new Event('open'));
		expect(wake).toHaveBeenCalledTimes(1);
		socket.dispatchEvent(new MessageEvent('message', { data: '' }));
		expect(wake).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(25_000);
		expect(socket.send).toHaveBeenCalledWith('ping');
		socket.dispatchEvent(new MessageEvent('message', { data: 'pong' }));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(wake).toHaveBeenCalledTimes(2);
		expect(socket.close).not.toHaveBeenCalled();
		await client.dispose();
		expect(socket.close).toHaveBeenCalledOnce();
	});

	it('心跳超时后重连并再次唤醒，停止后不再重连', async () => {
		const wake = vi.fn();
		const client = new NotificationClient('https://example.com', 'secret', undefined, wake);
		client.start();
		const first = mocks.FakeWebSocket.sockets[0];
		first.dispatchEvent(new Event('open'));
		await vi.advanceTimersByTimeAsync(35_000);
		expect(first.close).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(500);
		const second = mocks.FakeWebSocket.sockets[1];
		expect(second).toBeDefined();
		second.dispatchEvent(new Event('open'));
		first.dispatchEvent(new MessageEvent('message', { data: '' }));
		expect(wake).toHaveBeenCalledTimes(2);
		await client.dispose();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.FakeWebSocket.sockets).toHaveLength(2);
	});

	it('连接一直未建立时超时重试', async () => {
		const client = new NotificationClient('https://example.com', 'secret', undefined, vi.fn());
		client.start();
		await vi.advanceTimersByTimeAsync(15_500);
		expect(mocks.FakeWebSocket.sockets[0].close).toHaveBeenCalledOnce();
		expect(mocks.FakeWebSocket.sockets).toHaveLength(2);
		await client.dispose();
	});

	it('连接错误和后续关闭事件只安排一次重试', async () => {
		const client = new NotificationClient('https://example.com', 'secret', undefined, vi.fn());
		client.start();
		const socket = mocks.FakeWebSocket.sockets[0];
		socket.dispatchEvent(new Event('error'));
		socket.dispatchEvent(new Event('close'));
		await vi.advanceTimersByTimeAsync(500);
		expect(socket.close).toHaveBeenCalledOnce();
		expect(mocks.FakeWebSocket.sockets).toHaveLength(2);
		await client.dispose();
	});
});
