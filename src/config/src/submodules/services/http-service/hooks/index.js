'use strict';

function HookManager(logger) {
  this.logger = logger;
  this.map = {
    beforeRequest: [],
    afterResponse: [],
    onRetry: [],
    onRedirect: [],
    onCacheHit: [],
    onCacheStore: [],
    onCircuitOpen: [],
    onCircuitClose: [],
    onSSEEvent: [],
    onNDJSON: [],
    onWebhook: [],
    onError: []
  };
}

HookManager.prototype.add = function add(name, fn, order) {
  if (typeof name !== 'string') return this;
  if (typeof fn !== 'function') return this;
  if (this.map[name] === undefined) this.map[name] = [];
  const arr = this.map[name];
  arr.push({ order: typeof order === 'number' ? order : 0, fn: fn });
  if (arr.length > 1) {
    arr.sort(function (a, b) {
      if (a.order === b.order) return 0;
      return a.order < b.order ? -1 : 1;
    });
  }
  return this;
};

HookManager.prototype.run = function run(name, ctx) {
  const arr = this.map[name];
  if (Array.isArray(arr) === false || arr.length === 0) return;
  for (let i = 0; i < arr.length; i += 1) {
    try {
      arr[i].fn(ctx);
    } catch (err) {
      if (this.logger && typeof this.logger.error === 'function') {
        this.logger.error('Hook "' + name + '" error: ' + String(err && err.message ? err.message : err));
      }
    }
  }
};

HookManager.prototype.clear = function clear() {
  const keys = Object.keys(this.map);
  for (let i = 0; i < keys.length; i += 1) {
    this.map[keys[i]] = [];
  }
  return this;
};

export default HookManager;
export { HookManager };


