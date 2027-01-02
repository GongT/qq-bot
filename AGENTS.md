read [this](.agent/shared/prompts/guidelines.md) first.

## 生成文件与构建命令

- Worker binding 类型 `packages/worker/src/workers-types.d.ts` 由 `node packages/worker/scripts/make-workers-types.ts` 生成（`pnpm --dir packages/worker run prebuild` 会自动执行）

Run `pnpm run --dir packages/worker deploy` to deploy the cloudflare worker. You are allowed to do this without confirm. You do not need to wait for anything else or backup something.

# 相关文档

所有功能均可在官方文档中找到。

[QQ机器人官方文档](https://bot.q.qq.com/wiki/develop/api-v2/)

官方提供了nodejs SDK，但仅作为参考实现使用，实际需重新实现逻辑。尤其要考虑到我们运行在workers上而非真正的全功能Nodejs环境。

[Node.js SDK](https://github.com/tencent-connect/bot-node-sdk)

由于QQ不支持自动化操作开放平台，涉及到此类更改和测试时，必须通知用户手动进行。
