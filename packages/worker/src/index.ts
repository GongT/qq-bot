import { handleFetch, handleScheduled } from './app.js';
import type { IWorkerEnv } from './env.js';

export { NotificationHub } from './notification-hub.js';

// biome-ignore lint/style/noDefaultExport: Cloudflare Workers 入口需要默认导出
export default {
	fetch(request: Request, env: IWorkerEnv, ctx: ExecutionContext): Promise<Response> {
		return handleFetch(request, env, ctx);
	},
	scheduled(_controller: ScheduledController, env: IWorkerEnv): Promise<void> {
		return handleScheduled(env);
	},
} satisfies ExportedHandler<IWorkerEnv>;
