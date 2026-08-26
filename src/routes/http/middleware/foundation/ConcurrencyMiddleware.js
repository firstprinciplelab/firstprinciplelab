'use strict';

import { parseDuration, parseInteger } from './support.js';
import { MiddlewareConcurrencyError } from './errors.js';

export class ConcurrencyGate {
  constructor(options = {}) {
    this.limit = parseInteger(options.limit, 32, 1, 1_000_000);
    this.maxQueue = parseInteger(options.maxQueue, this.limit * 4, 0, 1_000_000);
    this.waitTimeoutMs = parseDuration(options.waitTimeoutMs ?? 5_000, 5_000);
    this.active = 0;
    this.queue = [];
    this.stats = { admitted: 0, queued: 0, rejected: 0, timedOut: 0, released: 0, maximumActive: 0, maximumQueued: 0 };
  }

  async acquire() {
    if (this.active < this.limit) return this._grant();
    if (this.queue.length >= this.maxQueue) {
      this.stats.rejected += 1;
      throw new MiddlewareConcurrencyError('Route concurrency queue is full.', {
        details: { limit: this.limit, maxQueue: this.maxQueue },
      });
    }
    this.stats.queued += 1;
    this.stats.maximumQueued = Math.max(this.stats.maximumQueued, this.queue.length + 1);
    return await new Promise((resolve, reject) => {
      const entry = { resolve, reject, timer: null };
      if (this.waitTimeoutMs > 0) {
        entry.timer = setTimeout(() => {
          const index = this.queue.indexOf(entry);
          if (index >= 0) this.queue.splice(index, 1);
          this.stats.timedOut += 1;
          reject(new MiddlewareConcurrencyError('Timed out waiting for route concurrency capacity.', {
            details: { limit: this.limit, timeoutMs: this.waitTimeoutMs },
          }));
        }, this.waitTimeoutMs);
        entry.timer.unref?.();
      }
      this.queue.push(entry);
    });
  }

  snapshot() {
    return Object.freeze({ limit: this.limit, maxQueue: this.maxQueue, active: this.active, queued: this.queue.length, stats: Object.freeze({ ...this.stats }) });
  }

  _grant() {
    this.active += 1;
    this.stats.admitted += 1;
    this.stats.maximumActive = Math.max(this.stats.maximumActive, this.active);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      this.stats.released += 1;
      const entry = this.queue.shift();
      if (!entry) return;
      if (entry.timer) clearTimeout(entry.timer);
      entry.resolve(this._grant());
    };
  }
}

export class ConcurrencyMiddleware {
  constructor(options = {}) {
    this.gate = options.gate || new ConcurrencyGate(options);
  }

  async handle(_request, _response, next) {
    const release = await this.gate.acquire();
    try { return await next(); }
    finally { release(); }
  }
}

export function createConcurrencyMiddleware(limit, maxQueue = null, waitTimeoutMs = null, defaults = {}) {
  return new ConcurrencyMiddleware({
    ...defaults,
    limit: parseInteger(limit, defaults.limit || 32, 1, 1_000_000),
    maxQueue: maxQueue == null ? defaults.maxQueue : parseInteger(maxQueue, defaults.maxQueue || 128, 0, 1_000_000),
    waitTimeoutMs: waitTimeoutMs == null ? defaults.waitTimeoutMs : parseDuration(waitTimeoutMs, defaults.waitTimeoutMs || 5_000),
  });
}

export default ConcurrencyMiddleware;
