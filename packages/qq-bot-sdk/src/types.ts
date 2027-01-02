export type QQTargetKind = 'group' | 'user';

/* 消息类型。决定哪个内容字段生效: 0=纯文本(content) 2=Markdown(markdown) 6=输入中状态（input_notify) 7=富媒体(media) 8=图文卡片(card) */
export enum QQMessageKind {
	Text = 0,
	Markdown = 2,
	// InputNotify = 6,
	Media = 7,
	// Card = 8,
}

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

export interface IQQMessageCommon {
	readonly msg_type?: QQMessageKind;

	/** 被动回复时携带的原消息 ID */
	readonly msg_id?: string;
	/** 同一条消息被多次回复时的序号，最大 5 */
	readonly msg_seq?: number;
}

export interface IQQTextMessage extends IQQMessageCommon {
	readonly msg_type?: QQMessageKind.Text;
	readonly content: string;
}

export interface IQQMediaMessage extends IQQMessageCommon {
	readonly msg_type?: QQMessageKind.Media;
	readonly media: { readonly file_info: string };
}

export interface IQQMarkdownMessage extends IQQMessageCommon {
	readonly msg_type: 2;
	readonly markdown: {
		/** https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_users_user_openid_messages.post.html#schema-messagemarkdown */
		// template_id: string; //已废弃
		// custom_template_id: string; //已废弃

		// 消息内容
		content: string;
		// 是否强制验证图片资源，如果设为 true ，则图片必须有效，否则消息不会发出
		force_verify_image_resource?: boolean;
	};
}

export type IQQMessage = IQQTextMessage | IQQMediaMessage | IQQMarkdownMessage;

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
