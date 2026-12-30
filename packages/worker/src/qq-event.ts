import type { IQQTarget } from '@gongt/qq-bot-sdk';

export interface IQQAuthor {
	readonly id?: string;
	readonly member_openid?: string;
	readonly user_openid?: string;
}

export interface IQQMessageEventData {
	readonly id?: string;
	readonly content?: string;
	readonly group_openid?: string;
	readonly author?: IQQAuthor;
	readonly timestamp?: string;
	readonly event_type?: string;
}

export interface IExtractedMessage {
	readonly target: IQQTarget;
	readonly userOpenid: string;
	readonly content: string;
}

const MENTION_PREFIX = /^(?:<@!?[^>]+>\s*)+/;

export function stripMentions(content: string): string {
	return content.replace(MENTION_PREFIX, '').trim();
}

function resolveGroupTarget(data: IQQMessageEventData): IQQTarget | null {
	if (!data.group_openid) return null;
	return { kind: 'group', openid: data.group_openid };
}

function resolveUserTarget(data: IQQMessageEventData): IQQTarget | null {
	const openid = data.author?.user_openid ?? data.author?.id;
	if (!openid) return null;
	return { kind: 'user', openid };
}

/** 从 QQ 消息事件中解析发送目标、用户 openid 与文本内容 */
export function extractMessage(eventKind: string, data: IQQMessageEventData): IExtractedMessage | null {
	if (typeof data.content !== 'string') return null;

	let target: IQQTarget | null;
	if (eventKind === 'GROUP_AT_MESSAGE_CREATE') {
		target = resolveGroupTarget(data);
	} else if (eventKind === 'C2C_MESSAGE_CREATE') {
		target = resolveUserTarget(data);
	} else if (eventKind === 'GROUP_AND_C2C_EVENT') {
		target = resolveGroupTarget(data) ?? resolveUserTarget(data);
	} else {
		return null;
	}
	if (!target) return null;

	const userOpenid = data.author?.member_openid ?? data.author?.user_openid ?? data.author?.id ?? '';
	return { target, userOpenid, content: stripMentions(data.content) };
}

export type SpecialCommand = '/ping' | '/id';

export function matchSpecialCommand(content: string): SpecialCommand | null {
	if (content === '/ping') return '/ping';
	if (content === '/id') return '/id';
	return null;
}

export function specialCommandReply(command: SpecialCommand, info: IExtractedMessage): string {
	if (command === '/ping') return 'pong!';
	return info.userOpenid;
}
