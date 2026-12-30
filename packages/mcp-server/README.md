# admin-message-mcp

向管理员发送消息的 MCP 服务器。Agent 只看到一个工具：`send_message`，参数为 `admin`（管理员名称）和 `message`（消息内容）。

服务通过项目已有的 HTTP 发送接口投递消息；管理员名称到内部投递目标的映射、服务地址和密钥全部保存在服务端配置中，不会出现在 Agent 可见的工具定义或返回内容里。

## 构建

```bash
pnpm --dir packages/mcp-server run build
```

生成的入口为 `packages/mcp-server/lib/index.js`，包内提供了 `admin-message-mcp` 可执行命令。

## 配置

支持 YAML 或 JSON 配置文件：

```yaml
# 内部消息投递服务
workerUrl: https://notify.example.com
psk: your-secret

# 管理员名称 -> 内部投递目标
admins:
  alice:
    kind: user
    openid: USER_OPENID
  operations: group:GROUP_OPENID
```

`admins` 的键就是 Agent 调用工具时传入的 `admin` 参数；值只在这里配置，不会暴露给 Agent。值可以是：

- 字符串 `user:<id>` 或 `group:<id>`
- 对象 `{ kind: user|group, openid: <id> }`

也可以通过环境变量覆盖：

| 环境变量            | 说明                                                |
| ------------------- | --------------------------------------------------- |
| `NOTIFY_CONFIG`     | 配置文件路径                                        |
| `NOTIFY_WORKER_URL` | 内部消息投递服务地址                                |
| `NOTIFY_WORKER_PSK` | 预共享密钥                                          |
| `NOTIFY_ADMINS`     | 管理员映射的 JSON，格式与配置文件中的 `admins` 相同 |

优先级：命令行参数 > 环境变量 > 配置文件。

## 启动 / MCP 客户端配置

```json
{
	"mcpServers": {
		"admin-message": {
			"command": "node",
			"args": ["/absolute/path/to/project/packages/mcp-server/lib/index.js", "--config", "/absolute/path/to/admins.yaml"]
		}
	}
}
```

也可以使用命令行参数 `--worker-url`、`--psk` 覆盖配置。服务使用 stdio 与 MCP 客户端通信，日志输出到 stderr。

## Agent 可见接口

工具：`send_message`

| 参数      | 类型   | 说明                     |
| --------- | ------ | ------------------------ |
| `admin`   | string | 管理员名称（配置中的键） |
| `message` | string | 消息内容，不能为空       |

返回：

- 成功：文本内容为 `消息已发送给管理员 <admin>`
- 管理员不存在：`未找到该管理员`
- 投递失败：`消息发送失败，请稍后重试`

底层错误详情只写入 stderr 日志，不通过工具结果返回给 Agent。

## 测试

```bash
pnpm --dir packages/mcp-server run test
```
