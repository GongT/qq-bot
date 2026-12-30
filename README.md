# QQ 通知机器人

一个运行在 Cloudflare 上的 QQ 机器人：云端负责接收 QQ 发来的消息，并保存到数据库；你自己的电脑上运行一个小程序（consumer），把收到的消息显示出来，或者执行你想要的处理。也可以让机器人主动往群或好友发送文字、Markdown 和图片等消息。

整个安装过程分为三部分：准备运行环境、把云端程序部署到 Cloudflare、在电脑上启动本地程序。按下面的步骤一步步做即可。

## 准备事项

开始之前，请准备好：

- 一台能上网的电脑（Windows 10/11、macOS 或常见的 Linux 都可以）
- 一个 [Cloudflare](https://dash.cloudflare.com/) 账号（可以免费注册）
- 一个 QQ 机器人，在 [QQ 开放平台](https://q.qq.com/) 创建，记下 AppID 和 AppSecret
- 一个已经接入 Cloudflare 的域名，用来给机器人分配访问地址

下文所有命令都在“终端”里输入：

- Windows：按 `Win` 键，搜索“PowerShell”并打开
- macOS：打开“终端”
- Linux：打开任意终端

## 第一步：安装运行环境

1. 打开 [Node.js 官网](https://nodejs.org/)，下载并安装 Node.js 26（一路点“下一步”即可）
2. 重新打开一个终端窗口，确认安装成功：

   ```bash
   node -v
   ```

   显示的版本号应以 `v26` 开头。
3. 安装 pnpm（项目使用的软件包管理器）：

   ```bash
   npm install -g pnpm@12
   ```

   之后执行 `pnpm -v`，显示的版本号应以 `12` 开头。

## 第二步：获取项目文件

从项目发布页下载 ZIP 压缩包并解压，或者用 Git 下载：

```bash
git clone <项目仓库地址> qq-bot
```

打开终端，进入解压后或下载好的项目文件夹（里面有 `README.md` 和 `packages` 文件夹），然后安装项目依赖：

```bash
pnpm install
```

第一次执行可能需要几分钟，请耐心等待。

## 第三步：登录 Cloudflare

在项目文件夹里执行：

```bash
pnpm --dir packages/worker exec cf auth login
```

浏览器会自动打开 Cloudflare 登录页面，登录后点击允许即可。如果浏览器没有自动打开，复制终端里显示的网址到浏览器打开。

## 第四步：填写云端配置

1. 在项目文件夹里复制一份环境变量模板：
   - Windows（PowerShell）：`copy .env.vars.example .env.vars`
   - macOS / Linux：`cp .env.vars.example .env.vars`
2. 用记事本或任意文本编辑器打开 `.env.vars`，按下面的说明填写后保存（`#` 开头的是说明，不用改）：

| 名称 | 是否必填 | 填写内容 |
| --- | --- | --- |
| `QQ_APP_ID` | 必填 | QQ 机器人的 AppID，在 QQ 开放平台查看 |
| `QQ_SECRET` | 必填 | QQ 机器人的 AppSecret，在 QQ 开放平台查看 |
| `CF_DOMAIN` | 必填 | 机器人使用的域名，例如 `qq.example.com`，该域名需已接入 Cloudflare |
| `HTTP_PSK` | 必填 | 自己设定的一串密码，本地程序和云端接口都用它验证身份；请填 32 位以上的随机字符，并记下来，第五步还要用到 |
| `QQ_BOT_SECRET` | 选填 | QQ 平台的 Webhook 签名密钥；不填时自动使用 `QQ_SECRET` |
| `WEB_UI_ENABLED` | 选填 | 填 `true` 开启网页管理界面，默认不开启 |
| `WEB_UI_AUTH` | 开启网页界面时必填 | 登录网页界面用的用户名和密码，格式为 `用户名:密码` |
| `CLOUDFLARE_API_TOKEN` | 选填 | 已经执行过第三步登录时可以不填；也可以填入有部署权限的 Cloudflare API Token |

## 第五步：部署云端程序

在项目文件夹里执行：

```bash
pnpm --dir packages/worker run deploy
```

第一次部署会自动创建所需的 Cloudflare 数据库和存储空间，可能需要几分钟。看到部署成功的提示后，在浏览器打开：

```
https://你的CF_DOMAIN/api/health
```

页面显示 `{"ok":true}` 就说明云端程序已经运行起来。

## 第六步：在 QQ 开放平台设置消息推送地址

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

> 默认会通过 cloudflared 隧道接收新消息到达的通知。没有安装 cloudflared 的话，把 `no-tunnel` 改成 `true`，程序就会按 `interval`（默认 30 秒）定时检查新消息，不影响正常使用。想安装 cloudflared 可以从 [Cloudflare 官方页面](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) 下载。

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
- **提示找不到 cloudflared**：安装 cloudflared，或者在配置文件中把 `no-tunnel` 设为 `true`。
- **QQ 平台设置 Webhook 时提示验证失败**：确认 `CF_DOMAIN` 填写正确、部署成功，并且 `https://你的CF_DOMAIN/api/health` 可以正常打开。
- **消息没有显示出来**：确认本地程序仍在运行；使用 `no-tunnel: true` 时，新消息最多需要等待 `interval` 秒才会被读取。
- **配置文件格式写错**：配置文件使用 YAML 格式，冒号后面要有一个空格，缩进要用空格而不能用 Tab；也可以把同样的内容保存成 `.json` 文件使用。

## HTTP 接口说明

以下接口供程序调用，普通使用不需要手动操作。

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
