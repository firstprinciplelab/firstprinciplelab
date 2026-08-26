'use strict';

export class HookBus {
  constructor(options = {}) { this.hooks = new Map(); this.errorPolicy = options.errorPolicy || 'isolate'; }
  on(name, handler, options = {}) { const list = this.hooks.get(name) || []; list.push({ handler, priority: Number(options.priority) || 10 }); list.sort((a, b) => a.priority - b.priority); this.hooks.set(name, list); return () => this.off(name, handler); }
  off(name, handler) { const list = this.hooks.get(name); if (!list) return false; const next = list.filter((entry) => entry.handler !== handler); next.length ? this.hooks.set(name, next) : this.hooks.delete(name); return next.length !== list.length; }
  async emit(name, ...args) {
    const results = [];
    for (const entry of this.hooks.get(name) || []) {
      try { results.push(await entry.handler(...args)); }
      catch (error) { if (this.errorPolicy === 'propagate') throw error; results.push({ error }); }
    }
    return results;
  }
  clear() { this.hooks.clear(); }
}
export default HookBus;
