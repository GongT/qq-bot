import type { IMyLogger } from '@idlebox/logger';
import { QQBotSignature } from './tools/sign.js';

export interface IBotSdkOptions {
	readonly logger?: IMyLogger;

	/**
	 * qq服务器根URL，默认 https://api.bot.qq.com
	 */
	readonly baseUrl?: string;

	readonly appId: string;
	readonly clientSecret: string;
}

export class QQBotSDK {
	private readonly signHelper = new QQBotSignature();

	constructor(private readonly options: IBotSdkOptions) {}

	// TODO: 各种请求方法
}
