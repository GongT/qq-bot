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
#verify-signature { width: 100%; max-width: 840px; }
#verify-result { white-space: pre-wrap; }
.modal-backdrop { position: fixed; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.55); }
.modal-backdrop[hidden] { display: none; }
.modal-panel { width: 100%; max-width: 900px; max-height: 80vh; overflow: auto; padding: 16px; border-radius: 6px; color: CanvasText; background: Canvas; }
.modal-panel pre { white-space: pre-wrap; word-break: break-all; }
`;

const SCRIPT = `
const state = { page: 1, limit: 20, total: 0 };
let eventItems = [];
let handshakeItems = [];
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
		eventItems = data.items;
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
				'<td><button data-action="detail" data-id="' + item.id + '">详情</button> ' +
				'<button data-action="retry" data-id="' + item.id + '">重试</button> ' +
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

function showEventDetail(id) {
	const item = eventItems.find((entry) => String(entry.id) === String(id));
	if (!item) return;
	let payload = item.payload;
	try {
		payload = JSON.parse(item.payload);
	} catch (error) {
		// payload 不是 JSON 时保留原始字符串
	}
	$('event-detail-title').textContent = '事件详情 #' + item.id;
	$('event-detail-json').textContent = JSON.stringify({ ...item, payload }, null, 2);
	$('event-detail-modal').hidden = false;
}

function closeEventDetail() {
	$('event-detail-modal').hidden = true;
}

async function uploadSelectedFile() {
	const file = $('media-file').files[0];
	if (!file) return null;
	const form = new FormData();
	form.append('file', file);
	const result = await api('/api/media', { method: 'POST', body: form });
	return result.data;
}

async function loadHandshakes() {
	try {
		const data = await api('/api/webhook-handshakes?page=1&limit=50');
		handshakeItems = data.items;
		const rows = data.items.map((item) => {
			const signature = String(item.signature || '').slice(0, 24);
			const response = String(item.response_body || '').slice(0, 160);
			const requestBody = String(item.request_body || '').slice(0, 200);
			const verifyButton = item.signature && item.signature_timestamp && item.request_body
				? '<button data-action="verify" data-id="' + item.id + '">验签</button>'
				: '-';
			return '<tr>' +
				'<td>' + escapeHtml(timeText(item.received_at)) + '</td>' +
				'<td>' + escapeHtml(item.outcome) + '</td>' +
				'<td>' + escapeHtml(item.response_status) + '</td>' +
				'<td>' + escapeHtml(item.op == null ? '-' : item.op) + '</td>' +
				'<td>' + escapeHtml(item.plain_token || '-') + '</td>' +
				'<td>' + escapeHtml(item.event_ts || '-') + '</td>' +
				'<td>' + escapeHtml(signature || '-') + '</td>' +
				'<td>' + escapeHtml(item.signature_timestamp || '-') + '</td>' +
				'<td>' + escapeHtml(item.user_agent || '-') + '</td>' +
				'<td>' + escapeHtml(item.bot_appid || '-') + '</td>' +
				'<td>' + escapeHtml(item.reason || '-') + '</td>' +
				'<td class="payload">' + escapeHtml(response) + '</td>' +
				'<td class="payload">' + escapeHtml(requestBody) + '</td>' +
				'<td>' + verifyButton + '</td>' +
				'</tr>';
		}).join('');
		$('handshake-rows').innerHTML = rows || '<tr><td colspan="14">没有握手记录</td></tr>';
		$('handshake-summary').textContent = '共 ' + data.total + ' 条';
	} catch (error) {
		$('handshake-rows').innerHTML = '<tr><td colspan="14">加载失败: ' + escapeHtml(error.message) + '</td></tr>';
	}
}

async function verifySignature() {
	const payload = {
		signature: $('verify-signature').value.trim(),
		timestamp: $('verify-timestamp').value.trim(),
		body: $('verify-body').value,
	};
	$('verify-result').textContent = '验证中...';
	try {
		const result = await api('/api/webhook/verify', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload),
		});
		$('verify-result').textContent = result.valid ? '签名有效' : '签名无效';
	} catch (error) {
		$('verify-result').textContent = '验签失败: ' + error.message;
	}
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
	$('media-fields').hidden = kind !== 'media';
});
$('send-form').addEventListener('submit', sendForm);
$('verify-form').addEventListener('submit', (event) => { event.preventDefault(); verifySignature(); });
$('refresh-button').addEventListener('click', () => { state.page = 1; loadEvents(); });
$('refresh-handshakes').addEventListener('click', loadHandshakes);
$('prev-page').addEventListener('click', () => { if (state.page > 1) { state.page--; loadEvents(); } });
$('next-page').addEventListener('click', () => { state.page++; loadEvents(); });
$('event-rows').addEventListener('click', async (event) => {
	const button = event.target.closest('button');
	if (!button) return;
	const id = button.dataset.id;
	const action = button.dataset.action;
	try {
		if (action === 'detail') {
			showEventDetail(id);
			return;
		}
		if (action === 'delete') await api('/api/events/' + id, { method: 'DELETE' });
		if (action === 'retry') await api('/api/events/' + id + '/retry', { method: 'POST' });
		await loadEvents();
	} catch (error) {
		alert('操作失败: ' + error.message);
	}
});
$('event-detail-close').addEventListener('click', closeEventDetail);
$('event-detail-modal').addEventListener('click', (event) => {
	if (event.target === $('event-detail-modal')) closeEventDetail();
});
window.addEventListener('keydown', (event) => {
	if (event.key === 'Escape' && !$('event-detail-modal').hidden) closeEventDetail();
});
$('handshake-rows').addEventListener('click', async (event) => {
	const button = event.target.closest('button');
	if (!button || button.dataset.action !== 'verify') return;
	const item = handshakeItems.find((entry) => String(entry.id) === String(button.dataset.id));
	if (!item) return;
	$('verify-signature').value = item.signature || '';
	$('verify-timestamp').value = item.signature_timestamp || '';
	$('verify-body').value = item.request_body || '';
	await verifySignature();
});

loadEvents();
loadHandshakes();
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
	<label>类型 <select id="message-kind"><option value="text">文本</option><option value="media">媒体</option></select></label>
</div>
<textarea id="content" placeholder="文本内容"></textarea>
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
<div id="event-detail-modal" class="modal-backdrop" hidden>
<div class="modal-panel">
<h3 id="event-detail-title">事件详情</h3>
<pre id="event-detail-json"></pre>
<button id="event-detail-close" type="button">关闭</button>
</div>
</div>
<section>
<h2>签名验证</h2>
<form id="verify-form">
<div class="row">
	<label>X-Signature-Ed25519 <input id="verify-signature" placeholder="十六进制签名"></label>
	<label>X-Signature-Timestamp <input id="verify-timestamp" placeholder="时间戳"></label>
</div>
<textarea id="verify-body" placeholder="HTTP Body 原文"></textarea>
<button type="submit">验证签名</button>
<pre id="verify-result"></pre>
</form>
</section>
<section>
<h2>Webhook 握手记录</h2>
<div class="row">
	<button id="refresh-handshakes" type="button">刷新</button>
	<span id="handshake-summary"></span>
</div>
<table>
<thead><tr><th>接收时间</th><th>结果</th><th>HTTP</th><th>op</th><th>plain_token</th><th>event_ts</th><th>签名头</th><th>时间戳头</th><th>User-Agent</th><th>Bot-Appid</th><th>原因</th><th>响应体</th><th>请求体</th><th>操作</th></tr></thead>
<tbody id="handshake-rows"></tbody>
</table>
</section>
<script>${SCRIPT}</script>
</body>
</html>`;
}
