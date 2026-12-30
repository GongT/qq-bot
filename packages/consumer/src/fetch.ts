import { ProxyAgent, fetch as undiciFetch } from 'undici';

export type FetchLike = typeof fetch;

/** 创建发往 Cloudflare 的独立请求函数，可选经过指定 HTTP 代理 */
export function createFetch(proxyUrl?: string): FetchLike {
	if (!proxyUrl) return fetch;
	const agent = new ProxyAgent(proxyUrl);
	return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
		return undiciFetch(input as never, { ...init, dispatcher: agent } as never);
	}) as FetchLike;
}
