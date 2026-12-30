read [this](.agent/shared/prompts/guidelines.md) first.

## 生成文件与构建命令

- Worker binding 类型 `packages/worker/src/workers-types.d.ts` 由 `node packages/worker/scripts/make-workers-types.ts` 生成（`pnpm --dir packages/worker run prebuild` 会自动执行）
