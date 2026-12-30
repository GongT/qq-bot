import { Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { renderUiPage } from '../src/ui/page.js';

function createWindow(fetchMock: ReturnType<typeof vi.fn>): Window {
	const page = renderUiPage();
	const scriptMatch = /<script>([\s\S]*?)<\/script>/.exec(page);
	if (!scriptMatch) throw new Error('页面缺少脚本');
	const window = new Window({ url: 'https://bot.example.com/' });
	window.document.write(page.replace(/<script>[\s\S]*?<\/script>/, ''));
	window.fetch = fetchMock as never;
	window.eval(scriptMatch[1]);
	return window;
}

function jsonResponse(value: unknown): Response {
	return new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
}

describe('WebUI 页面交互', () => {
	it('加载事件列表并显示分页信息', async () => {
		const fetchMock = vi.fn(async () =>
			jsonResponse({
				ok: true,
				total: 1,
				page: 1,
				limit: 20,
				items: [
					{ id: 7, received_at: 1720000000000, event_kind: 'C2C_MESSAGE_CREATE', status: 'pending', attempts: 0, payload: '{"content":"hi"}' },
				],
			}),
		);
		const window = createWindow(fetchMock);
		await window.happyDOM.waitUntilComplete();

		const rows = window.document.querySelectorAll('#event-rows tr');
		expect(rows).toHaveLength(1);
		expect(rows[0].textContent).toContain('C2C_MESSAGE_CREATE');
		expect(window.document.getElementById('page-info')?.textContent).toContain('共 1 条');
		expect(String(fetchMock.mock.calls[0][0])).toContain('/api/events?page=1&limit=20');
	});

	it('点击重试按钮调用重试接口并刷新列表', async () => {
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url.includes('/retry')) return jsonResponse({ ok: true });
			return jsonResponse({
				ok: true,
				total: 1,
				page: 1,
				limit: 20,
				items: [{ id: 3, received_at: 1720000000000, event_kind: 'X', status: 'done', attempts: 1, payload: '{}' }],
			});
		});
		const window = createWindow(fetchMock);
		await window.happyDOM.waitUntilComplete();

		const button = window.document.querySelector('button[data-action="retry"]') as HTMLButtonElement;
		expect(button.dataset.id).toBe('3');
		button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
		await window.happyDOM.waitUntilComplete();

		const retryCall = fetchMock.mock.calls.find((call) => String(call[0]).includes('/api/events/3/retry'));
		expect(retryCall).toBeTruthy();
		expect(retryCall?.[1]?.method).toBe('POST');
	});

	it('提交发送表单调用发送接口', async () => {
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url.startsWith('/api/send')) return jsonResponse({ ok: true, data: { id: 'm1' } });
			return jsonResponse({ ok: true, total: 0, page: 1, limit: 20, items: [] });
		});
		const window = createWindow(fetchMock);
		await window.happyDOM.waitUntilComplete();

		(window.document.getElementById('target-kind') as HTMLSelectElement).value = 'user';
		(window.document.getElementById('target-openid') as HTMLInputElement).value = 'u1';
		(window.document.getElementById('message-kind') as HTMLSelectElement).value = 'text';
		(window.document.getElementById('content') as HTMLTextAreaElement).value = '你好';
		const form = window.document.getElementById('send-form') as HTMLFormElement;
		form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
		await window.happyDOM.waitUntilComplete();

		const sendCall = fetchMock.mock.calls.find((call) => String(call[0]) === '/api/send') as unknown as [string, RequestInit];
		expect(sendCall).toBeTruthy();
		expect(JSON.parse(String(sendCall[1].body))).toEqual({ target: { kind: 'user', openid: 'u1' }, content: '你好' });
		expect(window.document.getElementById('send-result')?.textContent).toContain('m1');
	});
});
