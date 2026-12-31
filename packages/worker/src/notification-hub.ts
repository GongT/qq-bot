import type { IWorkerEnv } from './env.js';

const HUB_NAME = 'consumers';

export function notificationHub(env: IWorkerEnv): DurableObjectStub {
	return env.NOTIFICATIONS.get(env.NOTIFICATIONS.idFromName(HUB_NAME));
}

export class NotificationHub {
	constructor(private readonly state: DurableObjectState) {
		this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
	}

	async fetch(request: Request): Promise<Response> {
		if (request.method === 'POST' && new URL(request.url).pathname === '/broadcast') {
			for (const socket of this.state.getWebSockets()) {
				try {
					socket.send('');
				} catch (error: unknown) {
					console.error('notification-hub: 广播失败', error);
				}
			}
			return new Response(null, { status: 204 });
		}

		if (request.method !== 'GET' || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
			return new Response('需要 WebSocket 连接', { status: 426 });
		}
		const pair = new WebSocketPair();
		this.state.acceptWebSocket(pair[1]);
		return new Response(null, { status: 101, webSocket: pair[0] });
	}
}
