'use strict';

import { EditorRateLimitError } from '../core/EditorError.js';

export class EditorRateLimiter {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.max = Math.max(1, Number(options.max) || 600);
    this.windowMs = Math.max(1_000, Number(options.windowMs) || 60_000);
    this.maxKeys = Math.max(100, Number(options.maxKeys) || 100_000);
    this.entries = new Map();
  }

  _key(action, context = {}) {
    return `${context.tenantId || '_'}:${context.actorId || context.ip || 'anonymous'}:${action}`;
  }

  consume(action, context = {}, amount = 1) {
    if (!this.enabled) return { allowed: true, remaining: Infinity, resetAt: 0 };
    const now = Date.now();
    const key = this._key(action, context);
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + this.windowMs };
    entry.count += Math.max(1, Number(amount) || 1);
    this.entries.set(key, entry);

    if (this.entries.size > this.maxKeys) {
      for (const [candidate, value] of this.entries) {
        if (value.resetAt <= now || this.entries.size > this.maxKeys) this.entries.delete(candidate);
        if (this.entries.size <= this.maxKeys) break;
      }
    }

    if (entry.count > this.max) {
      throw new EditorRateLimitError('Editor request rate limit exceeded.', {
        details: { limit: this.max, resetAt: entry.resetAt },
      });
    }
    return { allowed: true, remaining: Math.max(0, this.max - entry.count), resetAt: entry.resetAt };
  }

  clear() {
    this.entries.clear();
  }
}
