'use strict';

import { defineStoreCapabilities, storeCapabilities } from '../store-capabilities.js';

/** Store decorator for deterministic delay, failure, corruption, and ambiguity tests. */
export class FaultInjectingStore {
  constructor(store, options = {}) {
    if (!store) throw new TypeError('FaultInjectingStore requires a store.');
    this.store = store;
    this.name = options.name || `fault:${store.name || 'store'}`;
    this.rules = new Map();
    this.calls = [];
    this.maxHistory = Math.max(1, Number(options.maxHistory) || 1_000);
    defineStoreCapabilities(this, storeCapabilities(store));
    for (const [operation, rule] of Object.entries(options.rules || {})) this.when(operation, rule);
  }

  when(operation, rule) { this.rules.set(String(operation), normalizeRule(rule)); return this; }
  clear(operation = null) { if (operation == null) this.rules.clear(); else this.rules.delete(String(operation)); return this; }
  history(operation = null) { return this.calls.filter((entry) => !operation || entry.operation === operation).map((entry) => ({ ...entry })); }

  async _invoke(operation, args) {
    const record = { operation, at: Date.now(), arguments: args.length };
    this.calls.push(record);
    if (this.calls.length > this.maxHistory) this.calls.splice(0, this.calls.length - this.maxHistory);
    const rule = this.rules.get(operation);
    if (rule) {
      rule.calls++;
      if (rule.delayMs > 0) await sleep(rule.delayMs);
      if (rule.onCall && !rule.onCall.includes(rule.calls)) return this.store[operation](...args);
      if (rule.error) throw typeof rule.error === 'function' ? rule.error({ operation, args, calls: rule.calls }) : rule.error;
      if (rule.returnValueSet) return typeof rule.returnValue === 'function' ? rule.returnValue({ operation, args, calls: rule.calls }) : rule.returnValue;
      if (rule.corrupt === true && operation.startsWith('get')) return { data: '{corrupt', version: 1 };
    }
    const method = this.store?.[operation];
    if (typeof method !== 'function') return undefined;
    return method.apply(this.store, args);
  }

  get(id) { return this._invoke('get', [id]); }
  getWithMeta(id) { return this._invoke('getWithMeta', [id]); }
  set(id, data, ttlMs, options) { return this._invoke('set', [id, data, ttlMs, options]); }
  compareAndSwap(id, data, ttlMs, expectedVersion, options) { return this._invoke('compareAndSwap', [id, data, ttlMs, expectedVersion, options]); }
  rotate(oldId, newId, data, ttlMs, options) { return this._invoke('rotate', [oldId, newId, data, ttlMs, options]); }
  destroy(id) { return this._invoke('destroy', [id]); }
  destroyMany(ids) { return this._invoke('destroyMany', [ids]); }
  touch(id, ttlMs) { return this._invoke('touch', [id, ttlMs]); }
  has(id) { return this._invoke('has', [id]); }
  ttl(id) { return this._invoke('ttl', [id]); }
  withLock(id, callback, options) { return this._invoke('withLock', [id, callback, options]); }
  health() { return this._invoke('health', []); }
  stats() { return { driver: this.name, calls: this.calls.length, rules: Object.fromEntries([...this.rules].map(([key, value]) => [key, { calls: value.calls, delayMs: value.delayMs, failing: !!value.error }])) }; }
  close() { return this.store.close?.(); }
}

function normalizeRule(rule) {
  if (rule instanceof Error || typeof rule === 'function') return { error: rule, calls: 0, delayMs: 0, onCall: null, returnValueSet: false };
  const source = rule && typeof rule === 'object' ? rule : {};
  return {
    error: source.error || null,
    delayMs: Math.max(0, Number(source.delayMs) || 0),
    onCall: source.onCall == null ? null : (Array.isArray(source.onCall) ? source.onCall.map(Number) : [Number(source.onCall)]),
    returnValue: source.returnValue,
    returnValueSet: Object.prototype.hasOwnProperty.call(source, 'returnValue'),
    corrupt: source.corrupt === true,
    calls: 0,
  };
}
function sleep(ms) { return new Promise((resolve) => { setTimeout(resolve, ms); }); }
export default FaultInjectingStore;
