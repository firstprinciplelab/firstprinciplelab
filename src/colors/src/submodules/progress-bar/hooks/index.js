
'use strict';

class HookBus {
  constructor() {
    this._hooks = Object.create(null);
  }
  /** Merge */
  add(h) {
    if (h == null) return this;
    const keys = Object.keys(h);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof h[k] === 'function') this._hooks[k] = h[k];
    }
    return this;
  }
  run(name, ...args) {
    const fn = this._hooks[name];
    try {
      if (typeof fn === 'function') fn(...args);
    } catch (err) {
      const onError = this._hooks.onError;
      if (typeof onError === 'function') onError(err, { name });
    }
  }
  get hooks() { return this._hooks; }
}

class PluginHost {
  constructor() {
    this._plugins = [];
  }
  use(plugin, opts = {}) {
    if (plugin == null || typeof plugin !== 'object') return this;
    const order = typeof opts.order === 'number' ? opts.order : 0;
    this._plugins.push({ plugin, order });
    this._plugins.sort((a, b) => a.order - b.order);
    if (typeof plugin.setup === 'function') plugin.setup(this);
    return this;
  }
  applyTo(bus) {
    for (let i = 0; i < this._plugins.length; i += 1) {
      const p = this._plugins[i].plugin;
      if (p.hooks != null) bus.add(p.hooks);
    }
  }
}

export default { HookBus, PluginHost };
