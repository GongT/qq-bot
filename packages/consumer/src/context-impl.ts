import type { IPluginContext } from 'context';
import type { Daemon } from './daemon.js';

export class PluginContext implements IPluginContext {
	constructor(private readonly driver: Daemon) {}

	register(disposable: any) {
		this.driver._register(disposable);
	}
}
