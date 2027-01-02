import type { IQQFileUploadResult, IQQMessage, IQQMessageCommon, IQQTarget, IQQUploadMediaOptions, QQMediaFileKind } from './types.js';

const AUDIO_PREFIX = /^audio\//;
const VIDEO_PREFIX = /^video\//;
const IMAGE_PREFIX = /^image\//;
const EXTENSIONS: Record<string, QQMediaFileKind> = {
	png: 1,
	jpg: 1,
	jpeg: 1,
	gif: 1,
	webp: 1,
	bmp: 1,
	mp4: 2,
	mov: 2,
	m4v: 2,
	avi: 2,
	silk: 3,
	amr: 3,
	mp3: 3,
	wav: 3,
	ogg: 3,
};
const EXTENSION_REGEX = /\.([a-z0-9]+)(?:$|[?#])/i;

export function inferMediaFileKind(contentType: string | undefined, filenameOrUrl = ''): QQMediaFileKind {
	const mime = (contentType ?? '').split(';')[0].trim().toLowerCase();
	if (IMAGE_PREFIX.test(mime)) return 1;
	if (VIDEO_PREFIX.test(mime)) return 2;
	if (AUDIO_PREFIX.test(mime)) return 3;

	const match = EXTENSION_REGEX.exec(filenameOrUrl);
	const byExtension = match ? EXTENSIONS[match[1].toLowerCase()] : undefined;
	if (byExtension) return byExtension;
	throw new Error(`无法推断媒体类型(contentType=${contentType ?? ''}, name=${filenameOrUrl})`);
}

export function messageTargetPath(target: IQQTarget, suffix: string): string {
	const id = encodeURIComponent(target.openid);
	if (target.kind === 'group') return `/v2/groups/${id}${suffix}`;
	return `/v2/users/${id}${suffix}`;
}

export function buildTextMessage(content: string, common: IQQMessageCommon = {}): IQQMessage {
	return { ...common, content, msg_type: 0 };
}

export function buildMediaMessage(fileInfo: string, common: IQQMessageCommon = {}): IQQMessage {
	return { ...common, msg_type: 7, media: { file_info: fileInfo } };
}

export function buildMarkdownMessage(content: string, common: IQQMessageCommon = {}, media_verify?: boolean): IQQMessage {
	return { ...common, msg_type: 2, markdown: { content, force_verify_image_resource: media_verify } };
}

export interface IUploadBody {
	readonly body: RequestInit['body'];
	readonly headers?: Record<string, string>;
}

export function uploadFormBody(blob: Blob, options: IQQUploadMediaOptions): IUploadBody {
	const fileType = options.fileType ?? inferMediaFileKind(options.contentType ?? blob.type, options.filename);
	const form = new FormData();
	form.append('file_type', String(fileType));
	form.append('srv_send_msg', String(options.srvSendMsg ?? false));
	form.append('file', blob, options.filename ?? 'media');
	return { body: form };
}

export function uploadUrlBody(url: string, options: IQQUploadMediaOptions): IUploadBody {
	const fileType = options.fileType ?? inferMediaFileKind(options.contentType, url);
	return {
		body: JSON.stringify({
			url,
			file_type: fileType,
			srv_send_msg: options.srvSendMsg ?? false,
		}),
		headers: { 'content-type': 'application/json' },
	};
}

export function assertUploadResult(value: unknown, action: string): IQQFileUploadResult {
	if (!value || typeof value !== 'object' || typeof (value as IQQFileUploadResult).file_info !== 'string') {
		throw new Error(`${action} 返回结果缺少 file_info`);
	}
	return value as IQQFileUploadResult;
}
