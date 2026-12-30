import { QQBotSDK, type IQQMarkdown, type IQQMessageCommon, type IQQTarget, type IQQWebhookEvent } from '@gongt/qq-bot-sdk';
import type { IWorkerEnv } from './env.js';
import { webhookSecret } from './env.js';
import { mediaIdFromUri, readStoredMedia } from './media-service.js';

export interface ITargetInput {
	readonly kind?: string;
	readonly openid?: string;
}

export interface IMediaInput {
	readonly mediaId?: string;
	readonly uri?: string;
	readonly url?: string;
	readonly fileInfo?: string;
}

export interface ISendMessageInput {
	readonly target: ITargetInput;
	readonly content?: string;
	readonly markdown?: IQQMarkdown;
	readonly media?: IMediaInput;
	readonly msgId?: string;
	readonly msgSeq?: number;
}

export function createSdk(env: IWorkerEnv, fetchImpl?: typeof fetch): QQBotSDK {
	return new QQBotSDK({
		appId: env.QQ_APP_ID,
		clientSecret: env.QQ_SECRET,
		botSecret: webhookSecret(env),
		...(fetchImpl ? { fetch: fetchImpl } : {}),
	});
}

export function parseTarget(input: ITargetInput): IQQTarget {
	if (input.kind !== 'group' && input.kind !== 'user') throw new Error('target.kind 必须是 group 或 user');
	if (typeof input.openid !== 'string' || !input.openid) throw new Error('target.openid 不能为空');
	return { kind: input.kind, openid: input.openid };
}

function commonFields(input: ISendMessageInput): IQQMessageCommon & { content?: string } {
	return {
		...(input.msgId !== undefined ? { msg_id: input.msgId } : {}),
		...(input.msgSeq !== undefined ? { msg_seq: input.msgSeq } : {}),
		...(input.content !== undefined ? { content: input.content } : {}),
	};
}

/** 根据发送请求调用 QQ API，代传媒体由 Worker 上传到 QQ */
export async function sendMessage(env: IWorkerEnv, input: ISendMessageInput, sdk = createSdk(env)): Promise<unknown> {
	const target = parseTarget(input.target);

	if (input.media) {
		const fileInfo = await resolveFileInfo(env, target, input.media, sdk);
		return sdk.sendMedia(target, fileInfo, commonFields(input));
	}
	if (input.markdown) {
		return sdk.sendMarkdown(target, input.markdown, commonFields(input));
	}
	if (typeof input.content === 'string') {
		return sdk.sendText(target, input.content, commonFields(input));
	}
	throw new Error('发送请求必须包含 content、markdown 或 media');
}

async function resolveFileInfo(env: IWorkerEnv, target: IQQTarget, media: IMediaInput, sdk: QQBotSDK): Promise<string> {
	if (media.fileInfo) return media.fileInfo;

	const mediaId = media.mediaId ?? (media.uri ? mediaIdFromUri(media.uri) : null);
	if (mediaId) {
		const { row, object } = await readStoredMedia(env, mediaId);
		if (!row || !object) throw new Error(`媒体不存在或已过期: ${mediaId}`);
		const uploaded = await sdk.uploadMedia(target, await object.blob(), {
			filename: row.filename,
			contentType: row.content_type,
		});
		return uploaded.file_info;
	}
	if (media.url) {
		const uploaded = await sdk.uploadMediaByUrl(target, media.url);
		return uploaded.file_info;
	}
	throw new Error('media 需要提供 fileInfo、mediaId、qqbot-media:// 引用或 url');
}

/** 处理 /ping /id 特殊指令的即时回复，优先作为被动回复携带原消息 ID */
export async function replyCommand(env: IWorkerEnv, target: IQQTarget, content: string, msgId?: string, sdk = createSdk(env)): Promise<unknown> {
	return sdk.sendText(target, content, msgId ? { msg_id: msgId } : {});
}

export function webhookEventData<T>(event: IQQWebhookEvent<T>): T {
	return event.data;
}
