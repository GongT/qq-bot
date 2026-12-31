# QQ 通知机器人

一个运行在 Cloudflare 上的 QQ 机器人：云端负责接收 QQ 发来的消息，并保存到数据库；你自己的电脑上运行一个小程序（consumer），把收到的消息显示出来，或者执行你想要的处理。也可以让机器人主动往群或好友发送文字、图片等消息。

整个安装过程分为三部分：准备运行环境、把云端程序部署到 Cloudflare、在电脑上启动本地程序。按下面的步骤一步步做即可。

## 1. 准备事项

- 一个 [Cloudflare](https://dash.cloudflare.com/) 账号（可以免费注册）
- 一个 QQ 机器人，在 [QQ 开放平台](https://q.qq.com/) 创建，记下 AppID 和 AppSecret
- （可选）一个已经接入 Cloudflare 的域名，用来给机器人分配访问地址

## 2. 登录 Cloudflare

也可以跳过此步骤，直接使用Token登录

在项目文件夹里执行：

```bash
pnpm --dir packages/worker exec cf auth login
```

## 3. 填写云端配置

1. 复制一份环境变量模板 `cp .env.vars.example .env.vars`
2. 编辑 `.env.vars`

| 名称                   | 必填               | 说明                                                                                                                         |
| ---------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `QQ_APP_ID`            | *                  | QQ 机器人的 AppID，在 QQ 开放平台查看                                                                                        |
| `QQ_SECRET`            | *                  | QQ 机器人的 AppSecret，在 QQ 开放平台查看                                                                                    |
| `CF_DOMAIN`    |                    | 机器人使用的域名，形式如 `qq.example.com`                                                                                    |
| `HTTP_PSK`             | *                  | 发送消息用的口令                                                                                                             |
| `WEB_UI_ENABLED`       |                    | 填 `true` 开启网页管理界面，默认不开启                                                                                       |
| `WEB_UI_AUTH`          | 开启网页界面时必填 | 登录网页界面用的用户名和密码，格式为 `用户名:密码`                                                                           |
| `QQ_BOT_SECRET`        |                    | QQ 平台的 Webhook 签名密钥；一般不需要                                                                                       |
| `CLOUDFLARE_API_TOKEN` |                    | 可以填入有部署权限的 Cloudflare API Token                                                                                    |
| `CLOUDFLARE_ACCOUNT_ID` |                    | Cloudflare 账户 ID，可由 `create-api-token --save-env` 自动写入                                                             |

### 生成部署和 consumer 用 API Token

如果需要用 API Token 部署 Worker，或让 consumer 通过 D1 HTTP API 读写队列，可以先生成一个新的 Cloudflare API Token。脚本默认使用 `cf auth login` 的登录态创建，并自动带上部署和 consumer 所需的权限：

```bash
pnpm --dir packages/worker run create-api-token -- --save-env
```

- `--save-env` 会把 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 写入 `.env.vars`
- 脚本会输出新 Token，consumer 配置文件的 `cf-api-token` 填写同一个值
- 加上 `--dry-run` 只验证 Token 权限配置，不实际创建
- 支持 `--name`、`--expires-on`、`--account-id`、`--zone-id`
- 生成出的 Token 仅包含 Worker 部署、Workers Routes、D1 读写、KV 读写和账户只读权限，不包含创建新 Token 的权限，因此重复运行脚本时默认仍使用 `cf auth login` 登录态

## 4. 部署云端程序

在项目文件夹里执行：

```bash
pnpm --dir packages/worker run deploy
```

首次部署会自动创建所需的 Cloudflare 数据库、 KV 命名空间。


## 5. 在 QQ 开放平台设置消息推送地址

登录 [QQ 开放平台](https://q.qq.com/)，进入你的机器人，把 Webhook（消息推送）地址设置为：

```
https://你的CF_DOMAIN/webhook
```

保存后，QQ 平台会立刻发来一条验证请求，云端程序会自动完成验证，不需要额外操作。

## 第七步：启动自己电脑上的程序

本地程序负责读取消息并执行处理逻辑。需要先准备一份配置文件。

### 1. 获取 Cloudflare 的几项信息

- **账户 ID**：登录 Cloudflare 控制台，在页面右侧（或网址中）可以找到账户 ID
- **D1 数据库 ID**：在 Cloudflare 控制台进入“存储和数据库 → D1”，打开名为 `qq-bot-events` 的数据库，页面上的“数据库 ID”就是
- **API Token**：在 Cloudflare 控制台进入“我的个人资料 → API 令牌 → 创建令牌”，选择自定义令牌，权限添加“账户 → D1 → 编辑”，创建后把生成的令牌复制下来

### 2. 准备配置文件

在项目文件夹里复制示例配置文件：

```bash
cp packages/consumer/config.example.yaml consumer-config.yaml
```

（Windows PowerShell 用 `copy packages\consumer\config.example.yaml consumer-config.yaml`）

用文本编辑器打开 `consumer-config.yaml`，把下面的值换成你自己的：

- `worker-url`：`https://你的CF_DOMAIN`
- `psk`：第四步填写的 `HTTP_PSK`
- `d1-account-id`：上一步获取的账户 ID
- `d1-database-id`：上一步获取的数据库 ID
- `cf-api-token`：上一步创建的 API Token

文件中其他每一项都有中文说明，没有特殊需要保持默认即可。

> 本地程序主动连接 Cloudflare 的 WebSocket。新消息会广播唤醒 consumer，连接恢复时也会立即检查 D1；每次检查后按 `interval`（默认 30 秒）重新计时，定时轮询作为兜底。不需要额外的隧道、公网 IP 或本地端口转发。WebSocket 支持同一个 `proxy` 配置。

> 广播只包含唤醒信号，事件仍保存在 D1。Cloudflare Durable Object 在连接空闲时可休眠，但连接、广播及处理仍会产生相应的请求和计算用量。

### 3. 启动程序

先构建一次本地程序：

```bash
pnpm --dir packages/consumer run build
```

然后启动：

```bash
node packages/consumer/lib/index.js --config ./consumer-config.yaml
```

首次启动后，你的 QQ 机器人收到的消息就会显示在终端里。保持终端窗口打开，程序就会一直运行；按 `Ctrl + C` 可以停止。

也可以继续使用以前的命令行参数写法，例如：

```bash
node packages/consumer/lib/index.js \
  --worker-url https://你的CF_DOMAIN \
  --psk 你的HTTP_PSK \
  --d1-account-id 你的账户ID \
  --d1-database-id 你的数据库ID \
  --cf-api-token 你的API_Token \
  --plugin ./packages/consumer-example
```

命令行参数的优先级高于配置文件，环境变量的优先级也高于配置文件。完整优先级为：命令行参数 > 环境变量 > 配置文件 > 默认值。运行 `node packages/consumer/lib/index.js --help` 可以查看全部命令行参数。

### 4. 同时运行多个实例

同一个微信号或同一台电脑可以运行多个本地程序，但每个实例必须使用不同的 `owner-id` 和不同的 `cursor` 文件，否则它们会互相抢消息。

### 5. 插件中的事件类型

`context` 导出 `QQEventKind` 和已知事件的 payload 类型。可以使用 `isQQEvent` 根据事件名收窄 payload 类型：

```typescript
import { isQQEvent, QQEventKind, type IEvent } from 'context';

function handleEvent(event: IEvent): void {
	if (isQQEvent(event, QQEventKind.FRIEND_ADD)) {
		console.log(event.payload.openid, event.payload.timestamp);
	}
}
```

未知事件仍会原样传递，其 payload 字段的类型为 `unknown`；`parseQQEventKind` 可将外部字符串转换为已知或未知事件名。`isQQEvent` 只检查事件名，不校验 payload 的内容。单聊、群聊和频道消息分别使用对应的载荷类型，群聊专属字段不会出现在所有事件的基类中。字段必填性按官方字段说明定义，但部分官方示例省略了表中未标注可选的字段。消息、群管理、好友、互动和频道事件的字段参考 [QQ 事件文档](https://bot.qq.com/wiki/develop/api-v2/dev-prepare/interface-framework/event-emit.html)。

## 使用网页管理界面（可选）

在 `.env.vars` 中设置 `WEB_UI_ENABLED=true` 和 `WEB_UI_AUTH=用户名:密码`，然后重新执行 `pnpm --dir packages/worker run deploy`。之后在浏览器打开 `https://你的CF_DOMAIN/`，输入设置的用户名和密码，就可以发送消息、上传图片、查看和删除收到的消息。

## 给 Agent 使用的 MCP 服务器（可选）

项目额外提供了一个 MCP 服务器，可以让 Agent 通过参数指定的管理员名称发送消息。Agent 侧只暴露 `send_message(admin, message)`，不包含底层平台的字段或细节；管理员名称与投递目标的映射在服务端配置中维护。

```bash
pnpm --dir packages/mcp-server run build
```

配置文件和 MCP 客户端接入示例见 [packages/mcp-server/README.md](packages/mcp-server/README.md)。

## 遇到问题怎么办

- **提示“缺少配置”**：检查 `consumer-config.yaml` 中的必填项是否都已填写，或命令行参数是否拼写正确。
- **QQ 平台设置 Webhook 时提示验证失败**：确认 `CF_DOMAIN` 填写正确、部署成功，并且 `https://你的CF_DOMAIN/api/health` 可以正常打开。
- **消息没有显示出来**：确认本地程序仍在运行；新消息最多需要等待 `interval` 秒才会被读取。
- **配置文件格式写错**：配置文件使用 YAML 格式，冒号后面要有一个空格，缩进要用空格而不能用 Tab；也可以把同样的内容保存成 `.json` 文件使用。

## HTTP 接口说明

以下接口供程序调用，普通使用不需要手动操作。

认证方式仅支持：

- `Authorization: Bearer <HTTP_PSK>`（或 `Authorization: <HTTP_PSK>`）
- GET 参数 `?psk=<HTTP_PSK>`
- WebUI 开启时也可使用 Basic 认证访问页面及同源 API

所有接口强制 HTTPS。

| 方法   | 路径                     | 说明                                                                      |
| ------ | ------------------------ | ------------------------------------------------------------------------- |
| POST   | `/api/send`              | 发送文本/多媒体消息到群或好友                                             |
| POST   | `/api/media`             | 上传代传媒体（multipart 字段 `file`），返回 `url` 与 `qqbot-media://<id>` |
| GET    | `/media/<id>`            | 通过暴露的 URL 下载代传媒体（无需 PSK，ID 随机）                          |
| DELETE | `/api/media/<id>`        | 删除代传媒体                                                              |
| GET    | `/api/events`            | 事件列表，支持 `page`、`limit`、`status`、`q`                             |
| DELETE | `/api/events/<id>`       | 删除事件                                                                  |
| POST   | `/api/events/<id>/retry` | 重置事件为待处理                                                          |
| POST   | `/api/consumer`          | 注册 consumer 通知地址 `{id, notifyUrl}`                                  |
| DELETE | `/api/consumer/<id>`     | 注销 consumer                                                             |
| GET    | `/api/health`            | 健康检查                                                                  |
| GET    | `/api/notifications`     | 已认证的 WebSocket 唤醒通知连接                                            |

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
