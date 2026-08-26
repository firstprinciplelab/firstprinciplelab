'use strict';

import { SupportLifecycleError } from '../errors/SupportError.js';

export class SupportHookBus {
  constructor(options = {}) {
    this.hooks = new Map();
    this.errorPolicy = options.errorPolicy || 'isolate';
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 64);
    this.depth = 0;
    this.frozen = false;
    this.errors = 0;
  }
  on(name, listener, options = {}) {
    if (this.frozen) throw new SupportLifecycleError('Support hook registry is frozen.', { code: 'SUPPORT_HOOKS_FROZEN' });
    if (typeof listener !== 'function') throw new TypeError('Support hooks require a function.');
    const key = String(name);
    const list = this.hooks.get(key) || [];
    const entry = { listener, priority: Number(options.priority) || 0, once: options.once === true };
    list.push(entry); list.sort((a, b) => b.priority - a.priority); this.hooks.set(key, list);
    return () => this.off(key, listener);
  }
  off(name, listener) { const key = String(name); const list = this.hooks.get(key); if (!list) return false; const next = list.filter((entry) => entry.listener !== listener); if (next.length) this.hooks.set(key, next); else this.hooks.delete(key); return next.length !== list.length; }
  async dispatch(name, payload) {
    if (this.depth >= this.maxDepth) throw new SupportLifecycleError('Support hook recursion limit exceeded.', { code: 'SUPPORT_HOOK_DEPTH' });
    const key = String(name);
    const list = [
      ...(this.hooks.get(key) || []).map((entry) => ({ entry, owner: key })),
      ...(key === '*' ? [] : (this.hooks.get('*') || []).map((entry) => ({ entry, owner: '*' }))),
    ];
    this.depth++;
    try {
      for (const { entry, owner } of list) {
        try { await entry.listener(payload, name); }
        catch (error) { this.errors++; if (this.errorPolicy === 'propagate') throw error; }
        if (entry.once) this.off(owner, entry.listener);
      }
    } finally { this.depth--; }
  }
  freeze() { this.frozen = true; return this; }
  clear() { if (!this.frozen) this.hooks.clear(); }
  snapshot() { return Object.freeze({ frozen: this.frozen, events: this.hooks.size, listeners: [...this.hooks.values()].reduce((sum, list) => sum + list.length, 0), errors: this.errors, errorPolicy: this.errorPolicy }); }
}

export default SupportHookBus;
