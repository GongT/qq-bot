import { isQQEvent, QQEventKind, type IEvent, type IPluginContext } from 'context';

function displayEvent(event: IEvent): void {
	if (isQQEvent(event, QQEventKind.C2C_MESSAGE_CREATE)) {
		console.log(`[consumer-example] 事件 #${event.id} 私聊(${event.payload.openid})\n    内容=${event.payload.content}`);
	} else if (isQQEvent(event, QQEventKind.GROUP_MESSAGE_CREATE)) {
		console.log(`[consumer-example] 事件 #${event.id} 群聊(${event.payload.group_openid})\n    内容=${event.payload.content}`);
	} else {
		console.log(`[consumer-example] 事件 #${event.id} 类型=${event.eventKind}\n    包体=${JSON.stringify(event.payload)}`);
	}
}

export function activate(context: IPluginContext): void {
	context.addEventHandler({
		filter(event: IEvent): boolean {
			displayEvent(event);
			return false;
		},
		process(_event: IEvent): void {},
	});
	console.log('[consumer-example] 已注册消息显示处理器');
}

export function deactivate(): void {
	console.log('[consumer-example] 已停用消息显示处理器');
}
