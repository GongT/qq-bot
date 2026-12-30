import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnknownAdminError, type IMessageSender } from './notifier.js';
import { createServer, SEND_MESSAGE_TOOL } from './server.js';

const connected: Array<{ client: Client; server: McpServer }> = [];

async function connect(sender: IMessageSender): Promise<Client> {
	const server = createServer(sender);
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await server.connect(serverTransport);
	const client = new Client({ name: 'test-client', version: '1.0.0' });
	await client.connect(clientTransport);
	connected.push({ client, server });
	return client;
}

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
	for (const { client, server } of connected.splice(0)) {
		await client.close();
		await server.close();
	}
	vi.restoreAllMocks();
});

describe('MCP 服务器接口', () => {
	it('只暴露一个发消息工具，参数不包含底层平台细节', async () => {
		const client = await connect({ send: vi.fn(async () => undefined) });
		const result = await client.listTools();
		expect(result.tools).toHaveLength(1);
		expect(result.tools[0].name).toBe(SEND_MESSAGE_TOOL);
		const properties = Object.keys(result.tools[0].inputSchema.properties ?? {}).sort();
		expect(properties).toEqual(['admin', 'message']);
		expect(JSON.stringify(result.tools)).not.toMatch(/qq/i);
	});

	it('调用发送工具时把管理员和消息交给内部发送器', async () => {
		const send = vi.fn(async () => undefined);
		const client = await connect({ send });
		const result = await client.callTool({
			name: SEND_MESSAGE_TOOL,
			arguments: { admin: 'alice', message: 'hello' },
		});
		expect(send).toHaveBeenCalledWith('alice', 'hello');
		expect(result.isError).not.toBe(true);
		expect(JSON.stringify(result)).not.toMatch(/qq/i);
		expect(JSON.stringify(result)).toContain('alice');
	});

	it('未知管理员返回通用错误', async () => {
		const client = await connect({
			send: async () => {
				throw new UnknownAdminError('nobody');
			},
		});
		const result = await client.callTool({
			name: SEND_MESSAGE_TOOL,
			arguments: { admin: 'nobody', message: 'hello' },
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result)).toContain('未找到该管理员');
		expect(JSON.stringify(result)).not.toMatch(/qq/i);
	});

	it('投递失败时不向 agent 暴露底层错误细节', async () => {
		const client = await connect({
			send: async () => {
				throw new Error('upstream API request failed: secret detail');
			},
		});
		const result = await client.callTool({
			name: SEND_MESSAGE_TOOL,
			arguments: { admin: 'alice', message: 'hello' },
		});
		expect(result.isError).toBe(true);
		const serialized = JSON.stringify(result);
		expect(serialized).toContain('消息发送失败');
		expect(serialized).not.toContain('secret detail');
		expect(serialized).not.toMatch(/qq/i);
	});
});
