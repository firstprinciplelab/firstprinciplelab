'use strict';

export class PluginManager {
  constructor(app = null) { this.app = app; this.plugins = new Map(); this.booted = false; }
  register(plugin, options = {}) {
    const instance = typeof plugin === 'function' ? new plugin(options) : plugin;
    const name = options.name || instance?.name || instance?.constructor?.name;
    if (!name) throw new TypeError('TCP plugin requires a name');
    if (this.plugins.has(name) && options.replace !== true) throw new Error(`TCP plugin already registered: ${name}`);
    this.plugins.set(name, instance); return this;
  }
  async boot(context = {}) { if (this.booted) return; for (const plugin of this.plugins.values()) await plugin.register?.(this.app, context); for (const plugin of this.plugins.values()) await plugin.boot?.(this.app, context); this.booted = true; }
  async close(context = {}) { for (const plugin of Array.from(this.plugins.values()).reverse()) { try { await plugin.close?.(this.app, context); } catch {} } this.booted = false; }
  names() { return Array.from(this.plugins.keys()); }
}
export default PluginManager;
