'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { hashError, normalizeHashError } from '../errors/HashError.js';

export const HASH_HOOKS = Object.freeze([
  'beforeHash', 'afterHash', 'beforeVerify', 'afterVerify', 'onRehash',
  'beforeSum', 'afterSum', 'onSum', 'beforeHmac', 'afterHmac', 'onHmac',
  'onError', 'onClose',
]);

export class HookBus {
  constructor(options = {}) {
    this.errorPolicy = options.errorPolicy || 'isolate';
    this.defaultTimeoutMs = Math.max(0, Number(options.timeoutMs) || 0);
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 16);
    this._hooks = new Map(HASH_HOOKS.map((name) => [name, []]));
    this._sequence = 0;
    this._syncDepth = 0;
    this._storage = new AsyncLocalStorage();
    this._errorHandler = typeof options.onError === 'function' ? options.onError : null;
  }

  on(name, handler, options = {}) {
    this._assertHook(name, handler);
    const entry = {
      id: ++this._sequence,
      handler,
      priority: Number.isFinite(options.priority) ? Number(options.priority) : 10,
      once: options.once === true,
      timeoutMs: options.timeoutMs == null ? this.defaultTimeoutMs : Math.max(0, Number(options.timeoutMs) || 0),
      mode: options.mode || 'both',
      name: options.name || handler.name || null,
    };
    const list = this._hooks.get(name);
    list.push(entry);
    list.sort((left, right) => left.priority - right.priority || left.id - right.id);
    return () => this.off(name, entry.id);
  }

  once(name, handler, options = {}) { return this.on(name, handler, { ...options, once: true }); }

  off(name, handlerOrId) {
    const list = this._hooks.get(name);
    if (!list) return false;
    const index = list.findIndex((entry) => entry.id === handlerOrId || entry.handler === handlerOrId);
    if (index === -1) return false;
    list.splice(index, 1);
    return true;
  }

  register(handlers, options = {}) {
    if (handlers == null) return () => {};
    if (typeof handlers !== 'object') throw hashError('PolicyViolationError', 'Hook registration requires an object');
    const disposers = [];
    for (const [name, value] of Object.entries(handlers)) {
      if (!this._hooks.has(name)) throw hashError('PolicyViolationError', `Unknown hook: ${name}`);
      for (const handler of (Array.isArray(value) ? value : [value])) disposers.push(this.on(name, handler, options));
    }
    return () => { for (const dispose of disposers.splice(0)) dispose(); };
  }

  async dispatch(name, payload, context) {
    const list = this._hooks.get(name);
    if (!list?.length) return [];
    const inheritedDepth = this._storage.getStore()?.depth || 0;
    if (inheritedDepth >= this.maxDepth) throw hashError('StateError', `Hook recursion exceeds ${this.maxDepth}`);

    return this._storage.run({ depth: inheritedDepth + 1, hook: name }, async () => {
      const output = [];
      for (const entry of list.slice()) {
        if (entry.mode === 'sync') continue;
        if (entry.once) this.off(name, entry.id);
        try {
          const operation = Promise.resolve(entry.handler(payload, context));
          const value = entry.timeoutMs > 0 ? await deadline(operation, entry.timeoutMs, name) : await operation;
          output.push(value);
        } catch (error) {
          await this._handleError(name, error, payload, context);
          if (this.errorPolicy === 'propagate') throw error;
          if (this.errorPolicy === 'collect') output.push({ error });
        }
      }
      return output;
    });
  }

  dispatchSync(name, payload, context) {
    const list = this._hooks.get(name);
    if (!list?.length) return [];
    const inheritedDepth = (this._storage.getStore()?.depth || 0) + this._syncDepth;
    if (inheritedDepth >= this.maxDepth) throw hashError('StateError', `Hook recursion exceeds ${this.maxDepth}`);
    this._syncDepth++;
    const output = [];
    try {
      for (const entry of list.slice()) {
        if (entry.mode === 'async') continue;
        if (entry.once) this.off(name, entry.id);
        try {
          const value = entry.handler(payload, context);
          if (value && typeof value.then === 'function') {
            value.catch((error) => this._handleError(name, error, payload, context));
          } else {
            output.push(value);
          }
        } catch (error) {
          void this._handleError(name, error, payload, context);
          if (this.errorPolicy === 'propagate') throw error;
          if (this.errorPolicy === 'collect') output.push({ error });
        }
      }
    } finally {
      this._syncDepth--;
    }
    return output;
  }

  listeners(name) { return (this._hooks.get(name) || []).map((entry) => entry.handler); }
  clear(name) { if (name == null) for (const list of this._hooks.values()) list.length = 0; else this._hooks.get(name)?.splice(0); }
  snapshot() {
    return Object.fromEntries(Array.from(this._hooks, ([name, entries]) => [name, Object.freeze({
      count: entries.length,
      priorities: Object.freeze(entries.map((entry) => entry.priority)),
    })]));
  }

  _assertHook(name, handler) {
    if (!this._hooks.has(name)) throw hashError('PolicyViolationError', `Unknown hook: ${name}`);
    if (typeof handler !== 'function') throw hashError('PolicyViolationError', `Hook ${name} must be a function`);
  }

  async _handleError(name, error, payload, context) {
    const normalized = normalizeHashError(error, 'HASH_HOOK_ERROR', `hook:${name}`);
    if (name !== 'onError' && this._hooks.get('onError')?.length) {
      try { await this.dispatch('onError', { error: normalized, hook: name }, context); } catch {}
    }
    try { await this._errorHandler?.(normalized, { hook: name, payload, context }); } catch {}
  }
}

function deadline(promise, timeoutMs, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(hashError('TimeoutError', `Hook ${name} exceeded ${timeoutMs} ms`)), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export default HookBus;
