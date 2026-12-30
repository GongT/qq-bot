/**
 * 注意，本包虽然以ts文件形式存在，但主要用于类型定义，最多包含类型判断之类的简单逻辑
 */

import type { IAsyncDisposable, IDisposable, MaybePromise } from '@idlebox/common';

export interface IEvent {
	id: number; // d1的自增ID字段

	// TODO: 根据文档实现QQ消息字段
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
}
