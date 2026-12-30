import { convertCaughtError, type IDisposable } from '@idlebox/common';
import type {
	IEvent,
	IEventHandler,
	IMedia,
	IMediaReference,
	IMessageOptions,
	IMessageTarget,
	IOutgoingMarkdown,
	IPluginContext,
	ISendMessageOptions,
	ISendResult,
	IUploadMediaOptions,
	IUploadedMedia,
} from 'context';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { Daemon } from './daemon.js';

export class PluginContext implements IPluginContext {
	constructor(private readonly driver: Daemon) {}

	register(disposable: Parameters<IPluginContext['register']>[0]): void {
		this.driver._register(disposable);
	}

	addEventHandler(handler: IEventHandler): IDisposable {
		return this.driver.addEventHandler(handler);
	}

	async readMedia(id: string): Promise<IMedia<Buffer>> {
		const response = await this.driver.workerClient.downloadMedia(id);
		return { id, content: Buffer.from(await response.arrayBuffer()) };
	}

	async downloadMedia(id: string, path?: string): Promise<IMedia<string>> {
		const response = await this.driver.workerClient.downloadMedia(id);
		const target = path ?? resolve(tmpdir(), 'qq-bot-media', id);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, Buffer.from(await response.arrayBuffer()));
		return { id, content: target };
	}

	uploadMedia(data: Blob, options?: IUploadMediaOptions): Promise<IUploadedMedia> {
		return this.driver.workerClient.uploadMedia(data, options ?? {});
	}

	async sendText(target: IMessageTarget, content: string, options?: IMessageOptions): Promise<ISendResult> {
		return this.workerResult(this.driver.workerClient.sendText(target, content, options ?? {}));
	}

	async sendMarkdown(target: IMessageTarget, markdown: IOutgoingMarkdown, options?: ISendMessageOptions): Promise<ISendResult> {
		return this.workerResult(this.driver.workerClient.sendMarkdown(target, markdown, options ?? {}));
	}

	async sendMedia(target: IMessageTarget, media: IMediaReference, options?: IMessageOptions): Promise<ISendResult> {
		return this.workerResult(this.driver.workerClient.sendMedia(target, media, options ?? {}));
	}

	private async workerResult(promise: Promise<Record<string, unknown>>): Promise<ISendResult> {
		try {
			return await promise;
		} catch (error: unknown) {
			throw convertCaughtError(error);
		}
	}
}

export type { IEvent };
