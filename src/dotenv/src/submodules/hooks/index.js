
"use strict";

class HookBus {
  constructor() { this.h = Object.create(null); }
  on(name, fn) {
    if (typeof fn !== "function") return;
    if (!this.h[name]) this.h[name] = [];
    this.h[name].push(fn);
  }
  async fire(name, ...args) {
    const list = this.h[name] || [];
    for (let i = 0; i < list.length; i++) {
      try { await list[i](...args); } catch(_) {}
    }
  }
  getAll() { return this.h; }
}

const bus = new HookBus();

function hooks(obj) {
  if (obj && typeof obj === "object") {
    for (const k of Object.keys(obj)) bus.on(k, obj[k]);
  }
}

function use(plugin, opts) {
  if (!plugin || typeof plugin.setup !== "function") return;
  plugin.setup(module.exports.api);
  if (plugin.hooks) hooks(plugin.hooks);
}

export default { hooks, use, bus };
export { hooks, use, bus };

