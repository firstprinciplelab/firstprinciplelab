"use strict";

const { HashError } = require("./errors");

class HookBus {
  constructor(logger, metrics) {
    this._map = Object.create(null);
    this._logger = logger || { debug(){}, info(){}, warn(){}, error(){} };
    this._metrics = metrics || { counters: {}, histograms: {} };
  }
  on(name, fn) {
    if (!this._map[name]) this._map[name] = [];
    this._map[name].push(fn);
    return this;
  }
  async emit(name, ctx) {
    const list = this._map[name];
    if (!list || list.length === 0) return;
    for (let i = 0; i < list.length; i++) {
      try {
        const r = list[i](ctx);
        if (r && typeof r.then === "function") await r;
      } catch (e) {
        this._logger.warn && this._logger.warn("hook error", name, e && e.message);
        this._metrics.counters.hash_hook_errors_total = (this._metrics.counters.hash_hook_errors_total | 0) + 1;
      }
      if ((i & 15) === 15) {
        await new Promise((r) => setImmediate(r));
      }
    }
  }
}

module.exports = { HookBus };


