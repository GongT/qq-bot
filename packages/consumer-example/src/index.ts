import type { IEvent, IPluginContext } from 'context';

const MESSAGE_KINDS = new Set(['GROUP_AT_MESSAGE_CREATE', 'C2C_MESSAGE_CREATE', 'GROUP_AND_C2C_EVENT']);

function displayEvent(event: IEvent): void {
	const { content, author, group_openid, attachments } = event.payload;
	const sender = author?.member_openid ?? author?.user_openid ?? author?.id ?? '未知';
	const target = group_openid ? `群 ${group_openid}` : '私聊';
	const attachmentText =
		attachments && attachments.length > 0
			? ` 附件 ${attachments.length} 个: ${attachments.map((item) => `${item.content_type ?? '未知类型'} ${item.filename ?? item.url ?? ''}`).join(', ')}`
			: '';
	console.log(`[consumer-example] 事件 #${event.id} ${event.eventKind} ${target} 发送者=${sender} 内容=${content ?? ''}${attachmentText}`);
}

export function activate(context: IPluginContext): void {
	context.addEventHandler({
		filter(event: IEvent): boolean {
			return MESSAGE_KINDS.has(event.eventKind);
		},
		process(event: IEvent): void {
			displayEvent(event);
		},
	});
	console.log('[consumer-example] 已注册消息显示处理器');
}

export function deactivate(): void {
	console.log('[consumer-example] 已停用消息显示处理器');
}
