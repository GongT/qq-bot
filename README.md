# QQ 通知机器人

基于 Cloudflare Workers 的个人 QQ 通知机器人。Worker 接收 QQ Webhook 事件并盲写入 D1，多个本地 consumer 直接读取 D1、通过租约锁竞争处理，并各自维护游标；消息发送与代传媒体统一通过 Worker 的 HTTP 接口完成。

## 目录

- `packages/qq-bot-sdk`：QQ API SDK，包含 access_token 管理、Ed25519 Webhook 校验/挑战、消息与富媒体接口
- `packages/worker`：Cloudflare Worker，负责 Webhook、D1 事件队列、通知发布、媒体代传、HTTP 发送接口和 WebUI
- `packages/context`：插件公共类型与 `IPluginContext` 接口
- `packages/consumer`：consumer 框架，负责 D1 轮询、租约、游标文件、cloudflared 通知接收
- `packages/consumer-example`：事件显示示例插件

## Worker 部署

1. 复制 `.env.vars.example` 为 `.env.vars`，填写：
   - `QQ_APP_ID`、`QQ_SECRET`：QQ 开放平台机器人配置
   - `QQ_BOT_SECRET`：Webhook 回调签名密钥，留空时回退到 `QQ_SECRET`
   - `HTTP_PSK`：发送消息 HTTP 接口的预共享密钥
   - `CF_DOMAIN`：Worker 自定义域名
   - 可选 `WEB_UI_ENABLED=true`、`WEB_UI_AUTH=username:password`
2. 部署：`pnpm --dir packages/worker run deploy`（使用 `cf`，不使用 wrangler）
3. `cloudflare.config.ts` 自动声明 D1 binding `EVENTS_DB`（数据库名 `qq-bot-events`）、R2 binding `MEDIA_BUCKET`（桶名 `qq-bot-media`）与每小时一次的清理定时器；首次部署时由 `cf --provision` 自动创建资源
4. 在 QQ 开放平台手动配置 Webhook 地址：`https://<CF_DOMAIN>/webhook`

Worker 首次收到请求时会自动执行 `CREATE TABLE IF NOT EXISTS` 初始化 D1 schema。

### Webhook 与特殊指令

- 只接受带合法 `X-Signature-Ed25519` / `X-Signature-Timestamp` 的 POST 请求
- `op=13` 返回签名挑战；`op=0` 事件盲写入 `events` 后通知 consumer
- 消息内容为 `/ping` 时直接回复 `pong!`，为 `/id` 时回复用户 openid，这两类消息不进入事件队列
- 事件与租约保留 1 天，代传媒体保留 1 天，均由每小时定时任务清理

### HTTP 接口

认证方式仅支持：

- `Authorization: Bearer <HTTP_PSK>`（或 `Authorization: <HTTP_PSK>`）
- GET 参数 `?psk=<HTTP_PSK>`
- WebUI 开启时也可使用 Basic 认证访问页面及同源 API

所有接口强制 HTTPS。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/send` | 发送文本/Markdown/多媒体消息到群或好友 |
| POST | `/api/media` | 上传代传媒体（multipart 字段 `file`），返回 `url` 与 `qqbot-media://<id>` |
| GET | `/media/<id>` | 通过暴露的 URL 下载代传媒体（无需 PSK，ID 随机） |
| DELETE | `/api/media/<id>` | 删除代传媒体 |
| GET | `/api/events` | 事件列表，支持 `page`、`limit`、`status`、`q` |
| DELETE | `/api/events/<id>` | 删除事件 |
| POST | `/api/events/<id>/retry` | 重置事件为待处理 |
| POST | `/api/consumer` | 注册 consumer 通知地址 `{id, notifyUrl}` |
| DELETE | `/api/consumer/<id>` | 注销 consumer |
| GET | `/api/health` | 健康检查 |

发送请求示例：

```json
{
  "target": { "kind": "group", "openid": "GROUP_OPENID" },
  "content": "hello",
  "msgId": "可选，被动回复的原消息 ID",
  "msgSeq": 1
}
```

多媒体请求可传 `media.fileInfo`（QQ 已上传的 `file_info`）、`media.mediaId`、`media.uri`（`qqbot-media://<id>`）或 `media.url`。`media.url` 由 QQ 侧抓取，代传媒体由 Worker 上传到 QQ。

### WebUI

启用后访问 `https://<CF_DOMAIN>/`，支持发送文本/Markdown/媒体消息、上传图片、查看/筛选/分页/搜索/删除/重试事件。页面只调用上述 HTTP 接口。

## Consumer

Consumer 通过 Cloudflare D1 HTTP API 直接读取事件（绕过 Worker），使用 `leases` 表租约锁，每个实例用自己的游标文件记录处理进度，并在需要发送消息或读取媒体时调用 Worker 客户端。

```bash
pnpm --dir packages/consumer run build
node packages/consumer/lib/index.js \
  --worker-url https://qq.example.com \
  --psk "$HTTP_PSK" \
  --d1-account-id "$CLOUDFLARE_ACCOUNT_ID" \
  --d1-database-id "$D1_DATABASE_ID" \
  --cf-api-token "$CLOUDFLARE_API_TOKEN" \
  --cursor ./consumer-cursor.txt \
  --interval 30 \
  --plugin ./packages/consumer-example
```

- 默认启动 `cloudflared tunnel --url http://127.0.0.1:<端口>`，把生成的 quick tunnel 地址注册到 Worker；收到“新消息到达”通知（不含事件内容）时立即触发轮询
- `--no-tunnel` 可关闭隧道，仅定时轮询
- `--proxy` 为发往 Cloudflare 的 D1 与 Worker 请求单独设置 HTTP 代理
- `--batch-size`、`--lease-seconds`、`--owner-id`、`--cloudflared` 可按需调整
- 每个 consumer 实例必须使用不同的 `--owner-id` 与游标文件

## 开发与测试

```bash
pnpm run typecheck
pnpm --dir packages/qq-bot-sdk run test
pnpm --dir packages/worker run test
pnpm --dir packages/consumer run test
pnpm --dir packages/consumer-example run test
pnpm --dir packages/worker run build
```

真实 QQ 消息收发与开放平台配置需要人工验证；自动化测试覆盖签名、凭证缓存、请求构造、Webhook 入库、通知发布、媒体生命周期、WebUI 交互、D1 租约与游标、并发竞争和 cloudflared 通知接收逻辑。
