export class QQBotApiError extends Error {
	public readonly status: number;
	public readonly code: number | undefined;
	public readonly body: string;

	constructor(action: string, status: number, body: string, code?: number) {
		super(`QQ API 请求失败(${action}): HTTP ${status}${code === undefined ? '' : ` code=${code}`} ${body.slice(0, 300)}`);
		this.name = 'QQBotApiError';
		this.status = status;
		this.body = body;
		this.code = code;
	}
}

export class QQBotTokenError extends Error {
	public readonly body: string;

	constructor(body: string) {
		super(`获取 QQ access_token 失败: ${body.slice(0, 300)}`);
		this.name = 'QQBotTokenError';
		this.body = body;
	}
}
