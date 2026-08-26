'use strict';

import { SessionAbortError } from './errors.js';

function abortError(reason = 'Session lock aborted.') {
  return new SessionAbortError(reason, { code: 'SESSION_LOCK_ABORTED' });
}

export class KeyedAsyncLock {
  constructor(options = {}) {
    this.name = options.name || 'session-lock';
    this.timeoutMs = Number.isFinite(Number(options.timeoutMs)) ? Math.max(0, Number(options.timeoutMs)) : 10_000;
    this._tails = new Map();
    this._stats = { acquired: 0, queued: 0, timedOut: 0, aborted: 0, maxQueued: 0 };
  }

  async run(key, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('KeyedAsyncLock.run requires a callback.');
    const id = String(key ?? '');
    if (!id) return callback();
    const signal = options.signal;
    if (signal?.aborted) throw abortError();

    const previous = this._tails.get(id) || Promise.resolve();
    let release;
    const turn = new Promise((resolve) => { release = resolve; });
    const tail = previous.catch(() => {}).then(() => turn);
    this._tails.set(id, tail);
    if (previous !== Promise.resolve()) this._stats.queued++;
    this._stats.maxQueued = Math.max(this._stats.maxQueued, this._tails.size);

    let timer = null;
    let onAbort = null;
    const timeoutMs = Number.isFinite(Number(options.timeoutMs)) ? Math.max(0, Number(options.timeoutMs)) : this.timeoutMs;
    const gate = new Promise((resolve, reject) => {
      previous.then(resolve, resolve);
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          this._stats.timedOut++;
          reject(new SessionAbortError(`Session lock timed out after ${timeoutMs}ms.`, { code: 'SESSION_LOCK_TIMEOUT' }));
        }, timeoutMs);
        timer.unref?.();
      }
      if (signal) {
        onAbort = () => {
          this._stats.aborted++;
          reject(abortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });

    let acquired = false;
    try {
      await gate;
      acquired = true;
      this._stats.acquired++;
      return await callback();
    } finally {
      if (timer) clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      release();
      if (this._tails.get(id) === tail) this._tails.delete(id);
      if (!acquired) {
        // The queued turn must still be released so later waiters cannot deadlock.
        release();
      }
    }
  }

  stats() {
    return { ...this._stats, activeKeys: this._tails.size };
  }
}

export default KeyedAsyncLock;
