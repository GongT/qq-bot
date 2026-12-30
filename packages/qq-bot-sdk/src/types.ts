export type QQTargetKind = 'group' | 'user';

export interface IQQTarget {
	readonly kind: QQTargetKind;
	readonly openid: string;
}

/** 富媒体文件类型: 1 图片, 2 视频, 3 语音 */
export type QQMediaFileKind = 1 | 2 | 3;

export interface IQQFileUploadResult {
	readonly file_uuid?: string;
	readonly file_info: string;
	readonly ttl?: number;
}

export interface IQQUploadMediaOptions {
	readonly fileType?: QQMediaFileKind;
	readonly filename?: string;
	readonly contentType?: string;
	/** 上传后是否由 QQ 直接发送，默认 false，之后通过消息接口引用 file_info */
	readonly srvSendMsg?: boolean;
}

export interface IQQMarkdownParam {
	readonly key: string;
	readonly values: readonly string[];
}

export interface IQQMarkdown {
	readonly custom_template_id: string;
	readonly params?: readonly IQQMarkdownParam[];
}

export interface IQQMessageCommon {
	/** 被动回复时携带的原消息 ID */
	readonly msg_id?: string;
	/** 同一条消息被多次回复时的序号，最大 5 */
	readonly msg_seq?: number;
}

export interface IQQTextMessage extends IQQMessageCommon {
	readonly msg_type?: 0;
	readonly content: string;
}

export interface IQQMarkdownMessage extends IQQMessageCommon {
	readonly msg_type: 2;
	readonly markdown: IQQMarkdown;
	/** 可选的兜底文本 */
	readonly content?: string;
}

export interface IQQMediaMessage extends IQQMessageCommon {
	readonly msg_type: 7;
	readonly media: { readonly file_info: string };
}

export type IQQMessage = IQQTextMessage | IQQMarkdownMessage | IQQMediaMessage;

export interface IQQWebhookEnvelope<T = unknown> {
	readonly op: number;
	readonly d?: T;
	readonly s?: number;
	readonly t?: string;
	readonly id?: string;
}

export interface IQQWebhookChallenge {
	readonly plain_token: string;
	readonly event_ts: string;
}

/** 常用事件类型，具体字段以 QQ 官方文档为准 */
export const QQEventKind = {
	GROUP_AT_MESSAGE_CREATE: 'GROUP_AT_MESSAGE_CREATE',
	C2C_MESSAGE_CREATE: 'C2C_MESSAGE_CREATE',
	GROUP_AND_C2C_EVENT: 'GROUP_AND_C2C_EVENT',
} as const;
