'use strict';

// src/session/keyed-mutex.js
// Tiny keyed async mutex. It never spins and cleans idle key state eagerly.

import { SessionBackpressureError } from './errors.js';

export class KeyedMutex {
  constructor(options = {}) {
    this.name = options.name || 'session-mutex';
    this.maxKeys = Number.isSafeInteger(options.maxKeys) ? Math.max(1, options.maxKeys) : 100_000;
    this.entries = new Map();
  }

  async run(key, callback, options = {}) {
    const normalized = String(key ?? '');
    if (!normalized) return callback();

    let entry = this.entries.get(normalized);
    if (!entry) {
      if (this.entries.size >= this.maxKeys) {
        throw new SessionBackpressureError(`${this.name} key budget is exhausted.`, {
          code: 'SESSION_MUTEX_KEY_BUDGET',
          details: { maxKeys: this.maxKeys },
        });
      }
      entry = { tail: Promise.resolve(), waiting: 0 };
      this.entries.set(normalized, entry);
    }

    entry.waiting++;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const previous = entry.tail;
    entry.tail = previous.then(() => gate, () => gate);

    const timeoutMs = Number(options.timeoutMs) || 0;
    let timer = null;
    try {
      if (timeoutMs > 0) {
        await Promise.race([
          previous,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new SessionBackpressureError(`Timed out waiting for ${this.name}.`, {
              code: 'SESSION_LOCK_TIMEOUT',
              details: { key: normalized, timeoutMs },
            })), timeoutMs);
            timer.unref?.();
          }),
        ]);
      } else {
        await previous;
      }
      return await callback();
    } finally {
      if (timer) clearTimeout(timer);
      release();
      entry.waiting--;
      queueMicrotask(() => {
        if (entry.waiting === 0 && this.entries.get(normalized) === entry) this.entries.delete(normalized);
      });
    }
  }

  stats() {
    let waiting = 0;
    for (const entry of this.entries.values()) waiting += entry.waiting;
    return { name: this.name, keys: this.entries.size, waiting, maxKeys: this.maxKeys };
  }
}

export default KeyedMutex;
