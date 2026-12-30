import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { UnknownAdminError, type IMessageSender } from './notifier.js';

export const SEND_MESSAGE_TOOL = 'send_message';

/** 创建只暴露“向管理员发送消息”能力的 MCP 服务器 */
export function createServer(sender: IMessageSender): McpServer {
	const server = new McpServer({ name: 'admin-messenger', version: '1.0.0' }, { instructions: '向管理员发送通知消息' });

	server.registerTool(
		SEND_MESSAGE_TOOL,
		{
			title: '发送消息',
			description: '向指定管理员发送一条消息',
			inputSchema: {
				admin: z.string().describe('管理员名称'),
				message: z.string().min(1).describe('消息内容'),
			},
		},
		async ({ admin, message }) => {
			try {
				await sender.send(admin, message);
				return {
					content: [{ type: 'text', text: `消息已发送给管理员 ${admin}` }],
				};
			} catch (error: unknown) {
				console.error(`[mcp-server] send_message 失败 admin=${admin}`, error);
				const text = error instanceof UnknownAdminError ? '未找到该管理员' : '消息发送失败，请稍后重试';
				return {
					isError: true,
					content: [{ type: 'text', text }],
				};
			}
		},
	);

	return server;
}
