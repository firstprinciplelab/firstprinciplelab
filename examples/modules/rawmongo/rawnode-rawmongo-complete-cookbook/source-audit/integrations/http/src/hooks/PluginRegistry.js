'use strict';

export class PluginRegistry {
  constructor(app) {
    this.app = app;
    this._plugins = [];
    this._names = new Map();
    this._ready = false;
  }

  async register(plugin, options = {}) {
    const normalized = normalizePlugin(plugin);
    const name = String(options.name || normalized.name || `plugin-${this._plugins.length + 1}`);
    const duplicate = options.duplicate || 'reject';
    if (this._names.has(name)) {
      if (duplicate === 'ignore') return this.app;
      if (duplicate !== 'replace') throw new Error(`RawNode HTTP plugin '${name}' is already registered.`);
      await this.unregister(name);
    }

    const record = { name, plugin: normalized, options, ready: false };
    this._plugins.push(record);
    this._names.set(name, record);

    if (typeof normalized.register === 'function') {
      await normalized.register(this.app, options);
    } else if (typeof normalized === 'function') {
      await normalized(this.app, options);
    }

    if (this._ready && typeof normalized.ready === 'function') {
      await normalized.ready(this.app, options);
      record.ready = true;
    }
    return this.app;
  }

  async ready() {
    if (this._ready) return;
    for (const record of this._plugins) {
      if (!record.ready && typeof record.plugin.ready === 'function') {
        await record.plugin.ready(this.app, record.options);
        record.ready = true;
      }
    }
    this._ready = true;
  }

  async drain() {
    for (let i = this._plugins.length - 1; i >= 0; i--) {
      const rec = this._plugins[i];
      if (typeof rec.plugin.drain === 'function') {
        await rec.plugin.drain(this.app, rec.options);
      }
    }
  }

  async close() {
    for (let i = this._plugins.length - 1; i >= 0; i--) {
      const rec = this._plugins[i];
      if (typeof rec.plugin.close === 'function') {
        await rec.plugin.close(this.app, rec.options);
      }
    }
    this._ready = false;
  }

  async unregister(name) {
    const rec = this._names.get(String(name));
    if (!rec) return false;
    if (typeof rec.plugin.close === 'function') await rec.plugin.close(this.app, rec.options);
    this._names.delete(rec.name);
    const index = this._plugins.indexOf(rec);
    if (index !== -1) this._plugins.splice(index, 1);
    return true;
  }

  snapshot() {
    return this._plugins.map((rec) => ({ name: rec.name, ready: rec.ready }));
  }
}

function normalizePlugin(plugin) {
  if (typeof plugin === 'function') return plugin;
  if (plugin && typeof plugin === 'object') return plugin;
  throw new TypeError('RawNode HTTP plugin must be a function or object.');
}
