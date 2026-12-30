/**
 * 注意，本包虽然以ts文件形式存在，但主要用于类型定义，最多包含类型判断之类的简单逻辑
 */

import type { IAsyncDisposable, IDisposable, MaybePromise } from '@idlebox/common';

export interface IQQEventAuthor {
	readonly id?: string;
	readonly union_openid?: string;
	readonly user_openid?: string;
	readonly member_openid?: string;
	readonly bot?: boolean;
}

export interface IQQAttachment {
	readonly content_type?: string;
	readonly filename?: string;
	readonly height?: number;
	readonly width?: number;
	readonly size?: number;
	readonly url?: string;
	readonly voice_wav_url?: string;
	readonly asr_refer_text?: string;
}

/** QQ 消息事件 d 字段中本项目会用到的部分，其余字段保留在索引签名中 */
export interface IQQMessageEventData {
	readonly id?: string;
	readonly content?: string;
	readonly timestamp?: string;
	readonly group_openid?: string;
	readonly group_id?: string;
	readonly author?: IQQEventAuthor;
	readonly attachments?: readonly IQQAttachment[];
	readonly event_type?: string;
	readonly [key: string]: unknown;
}

export interface IEvent {
	id: number; // d1的自增ID字段
	receivedAt: number; // 写入 D1 的时间(毫秒)
	eventKind: string; // QQ 事件的 t 字段
	payload: IQQMessageEventData; // QQ 事件 d 字段
}

export interface IEventHandler {
	/**
	 * 收到事件，首先无条件调用filter，如果返回true，引擎会锁定该记录，成功后调用process，失败不报错也不会处理
	 */
	filter(event: IEvent): MaybePromise<boolean>;

	/**
	 * 处理事件
	 */
	process(event: IEvent): MaybePromise<void>;
}

export interface IMedia<T> {
	readonly id: string;
	readonly content: T; // 媒体内容，可能是Buffer或文件路径
	// metadata?
}

export type QQTargetKind = 'group' | 'user';

export interface IMessageTarget {
	readonly kind: QQTargetKind;
	readonly openid: string;
}

export interface IMarkdownParam {
	readonly key: string;
	readonly values: readonly string[];
}

export interface IOutgoingMarkdown {
	readonly custom_template_id: string;
	readonly params?: readonly IMarkdownParam[];
}

export interface IMediaReference {
	readonly mediaId?: string;
	readonly uri?: string;
	readonly url?: string;
	readonly fileInfo?: string;
}

export interface IMessageOptions {
	readonly msgId?: string;
	readonly msgSeq?: number;
}

export interface ISendMessageOptions extends IMessageOptions {
	/** Markdown 消息可选的兜底文本 */
	readonly content?: string;
}

export interface IUploadMediaOptions {
	readonly filename?: string;
	readonly contentType?: string;
}

export interface IUploadedMedia {
	readonly id: string;
	readonly filename: string;
	readonly contentType: string;
	readonly size: number;
	readonly createdAt: number;
	readonly expiresAt: number;
	/** 暴露给外部的 HTTPS 下载地址 */
	readonly url: string;
	/** qqbot-media:// 引用 */
	readonly uri: string;
}

export interface ISendResult {
	readonly [key: string]: unknown;
}

export interface IPluginContext {
	register(disposable: IAsyncDisposable): void;

	/**
	 * 主入口: 添加事件处理器
	 *
	 * 销毁返回的对象停止处理事件
	 */
	addEventHandler(handler: IEventHandler): IDisposable;

	/**
	 * 读取媒体文件到内存
	 */
	readMedia(id: string): Promise<IMedia<Buffer>>;

	/**
	 * 下载媒体文件
	 */
	downloadMedia(id: string, path?: string): Promise<IMedia<string>>;

	/**
	 * 上传媒体到 Worker 代传存储，返回 URL 与 qqbot-media:// 引用
	 */
	uploadMedia(data: Blob, options?: IUploadMediaOptions): Promise<IUploadedMedia>;

	/**
	 * 发送文本消息
	 */
	sendText(target: IMessageTarget, content: string, options?: IMessageOptions): Promise<ISendResult>;

	/**
	 * 发送 Markdown 消息
	 */
	sendMarkdown(target: IMessageTarget, markdown: IOutgoingMarkdown, options?: ISendMessageOptions): Promise<ISendResult>;

	/**
	 * 发送多媒体消息，media 可以是代传媒体引用、QQ file_info 或 URL
	 */
	sendMedia(target: IMessageTarget, media: IMediaReference, options?: IMessageOptions): Promise<ISendResult>;
}
