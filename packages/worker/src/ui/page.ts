const STYLE = `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0 auto; max-width: 1100px; padding: 16px; }
h1 { font-size: 22px; }
section { margin-bottom: 24px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
input, select, textarea, button { font: inherit; padding: 4px 8px; }
textarea { width: 100%; min-height: 70px; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; }
th, td { border: 1px solid #888; padding: 4px; text-align: left; vertical-align: top; font-size: 13px; }
td.payload { max-width: 420px; word-break: break-all; }
#send-result { white-space: pre-wrap; }
`;

const SCRIPT = `
const state = { page: 1, limit: 20, total: 0 };
const $ = (id) => document.getElementById(id);

function escapeHtml(text) {
	return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

async function api(path, options) {
	const response = await fetch(path, options);
	const text = await response.text();
	let data = null;
	try { data = text ? JSON.parse(text) : null; } catch (error) { data = { ok: false, error: text }; }
	if (!response.ok || (data && data.ok === false)) {
		throw new Error((data && data.error) || ('HTTP ' + response.status));
	}
	return data;
}

function timeText(ms) {
	return ms ? new Date(ms).toLocaleString() : '-';
}

async function loadEvents() {
	const params = new URLSearchParams({ page: String(state.page), limit: String(state.limit) });
	const status = $('status-filter').value;
	if (status) params.set('status', status);
	const query = $('search-input').value.trim();
	if (query) params.set('q', query);
	try {
		const data = await api('/api/events?' + params.toString());
		state.total = data.total;
		const rows = data.items.map((item) => {
			const payload = String(item.payload || '').slice(0, 200);
			return '<tr>' +
				'<td>' + item.id + '</td>' +
				'<td>' + escapeHtml(timeText(item.received_at)) + '</td>' +
				'<td>' + escapeHtml(item.event_kind) + '</td>' +
				'<td>' + escapeHtml(item.status) + '</td>' +
				'<td>' + item.attempts + '</td>' +
				'<td class="payload">' + escapeHtml(payload) + '</td>' +
				'<td><button data-action="retry" data-id="' + item.id + '">重试</button> ' +
				'<button data-action="delete" data-id="' + item.id + '">删除</button></td>' +
				'</tr>';
		}).join('');
		$('event-rows').innerHTML = rows || '<tr><td colspan="7">没有事件</td></tr>';
		const pages = Math.max(1, Math.ceil(state.total / state.limit));
		$('page-info').textContent = '第 ' + state.page + ' / ' + pages + ' 页，共 ' + state.total + ' 条';
		$('prev-page').disabled = state.page <= 1;
		$('next-page').disabled = state.page >= pages;
	} catch (error) {
		$('event-rows').innerHTML = '<tr><td colspan="7">加载失败: ' + escapeHtml(error.message) + '</td></tr>';
	}
}

async function uploadSelectedFile() {
	const file = $('media-file').files[0];
	if (!file) return null;
	const form = new FormData();
	form.append('file', file);
	const result = await api('/api/media', { method: 'POST', body: form });
	return result.data;
}

async function sendForm(event) {
	event.preventDefault();
	const target = {
		kind: $('target-kind').value,
		openid: $('target-openid').value.trim(),
	};
	const kind = $('message-kind').value;
	const payload = { target };
	if (kind === 'text') {
		payload.content = $('content').value;
	} else if (kind === 'markdown') {
		payload.content = $('content').value;
		let params = [];
		const rawParams = $('markdown-params').value.trim();
		if (rawParams) params = JSON.parse(rawParams);
		payload.markdown = { custom_template_id: $('markdown-template').value.trim(), params };
	} else {
		const uploaded = await uploadSelectedFile();
		const ref = $('media-ref').value.trim();
		if (uploaded) payload.media = { uri: uploaded.uri };
		else if (ref.startsWith('qqbot-media://')) payload.media = { uri: ref };
		else payload.media = { url: ref };
	}
	$('send-result').textContent = '发送中...';
	try {
		const result = await api('/api/send', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
		$('send-result').textContent = JSON.stringify(result, null, 2);
	} catch (error) {
		$('send-result').textContent = '发送失败: ' + error.message;
	}
}

$('message-kind').addEventListener('change', () => {
	const kind = $('message-kind').value;
	$('markdown-fields').hidden = kind !== 'markdown';
	$('media-fields').hidden = kind !== 'media';
});
$('send-form').addEventListener('submit', sendForm);
$('refresh-button').addEventListener('click', () => { state.page = 1; loadEvents(); });
$('prev-page').addEventListener('click', () => { if (state.page > 1) { state.page--; loadEvents(); } });
$('next-page').addEventListener('click', () => { state.page++; loadEvents(); });
$('event-rows').addEventListener('click', async (event) => {
	const button = event.target.closest('button');
	if (!button) return;
	const id = button.dataset.id;
	const action = button.dataset.action;
	try {
		if (action === 'delete') await api('/api/events/' + id, { method: 'DELETE' });
		if (action === 'retry') await api('/api/events/' + id + '/retry', { method: 'POST' });
		await loadEvents();
	} catch (error) {
		alert('操作失败: ' + error.message);
	}
});

loadEvents();
`;

export function renderUiPage(): string {
	return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>QQ 机器人控制台</title>
<style>${STYLE}</style>
</head>
<body>
<h1>QQ 机器人控制台</h1>
<section>
<h2>发送消息</h2>
<form id="send-form">
<div class="row">
	<label>目标 <select id="target-kind"><option value="group">群聊</option><option value="user">好友</option></select></label>
	<input id="target-openid" required placeholder="openid">
	<label>类型 <select id="message-kind"><option value="text">文本</option><option value="markdown">Markdown</option><option value="media">媒体</option></select></label>
</div>
<textarea id="content" placeholder="文本内容"></textarea>
<div id="markdown-fields" class="row" hidden>
	<input id="markdown-template" placeholder="Markdown 模板 ID">
	<input id="markdown-params" placeholder='params JSON，例如 [{"key":"k","values":["v"]}]'>
</div>
<div id="media-fields" class="row" hidden>
	<input id="media-ref" placeholder="qqbot-media:// 引用或 HTTPS URL">
	<input id="media-file" type="file">
</div>
<button type="submit">发送</button>
<pre id="send-result"></pre>
</form>
</section>
<section>
<h2>事件队列</h2>
<div class="row">
	<label>状态 <select id="status-filter"><option value="">全部</option><option value="pending">pending</option><option value="processing">processing</option><option value="done">done</option><option value="failed">failed</option></select></label>
	<input id="search-input" placeholder="搜索载荷或类型">
	<button id="refresh-button" type="button">刷新</button>
</div>
<table>
<thead><tr><th>ID</th><th>接收时间</th><th>类型</th><th>状态</th><th>次数</th><th>载荷</th><th>操作</th></tr></thead>
<tbody id="event-rows"></tbody>
</table>
<div class="row">
	<button id="prev-page" type="button">上一页</button>
	<span id="page-info"></span>
	<button id="next-page" type="button">下一页</button>
</div>
</section>
<script>${SCRIPT}</script>
</body>
</html>`;
}
