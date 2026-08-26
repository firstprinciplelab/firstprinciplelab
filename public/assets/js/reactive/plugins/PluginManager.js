
'use strict';

import { HookBus } from './HookBus.js';

export class PluginManager {
  constructor(runtime = null, options = {}) { this.runtime = runtime; this.plugins = new Map(); this.hooks = options.hooks || new HookBus({ errorPolicy: options.errorPolicy, onError: options.onError }); this.started = false; }
  async use(plugin, options = {}) {
    if (!plugin) return this;
    const value = typeof plugin === 'function' ? await plugin(this.runtime, options) : plugin;
    const name = String(value.name || options.name || `plugin:${this.plugins.size + 1}`);
    if (this.plugins.has(name) && options.replace !== true) throw new Error(`Plugin already registered: ${name}`);
    if (this.plugins.has(name)) await this.remove(name);
    const cleanups = [];
    const context = {
      runtime: this.runtime, hooks: this.hooks,
      on: (hook, listener, hookOptions) => { const off = this.hooks.on(hook, listener, hookOptions); cleanups.push(off); return off; },
      provide: (key, service) => this.runtime?.provide?.(key, service),
    };
    await value.register?.(context);
    this.plugins.set(name, { name, plugin: value, cleanups, state: 'registered' });
    if (this.started) await this._start(name);
    return this;
  }
  async _start(name) { const record = this.plugins.get(name); if (!record || record.state === 'started') return; await record.plugin.start?.({ runtime: this.runtime, hooks: this.hooks }); record.state = 'started'; }
  async start() { if (this.started) return; this.started = true; for (const name of this.plugins.keys()) await this._start(name); }
  async remove(name) { const record = this.plugins.get(String(name)); if (!record) return false; try { await record.plugin.stop?.({ runtime: this.runtime, hooks: this.hooks }); } finally { for (const off of record.cleanups.reverse()) off(); this.plugins.delete(String(name)); } return true; }
  async close() { for (const name of [...this.plugins.keys()].reverse()) await this.remove(name); this.hooks.clear(); this.started = false; }
  snapshot() { return { started: this.started, plugins: [...this.plugins.values()].map((r) => ({ name: r.name, state: r.state })) }; }
}
