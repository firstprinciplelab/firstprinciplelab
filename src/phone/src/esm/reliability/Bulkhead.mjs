
'use strict';

import { BulkheadRejectedError } from '../errors/PhoneError.mjs';
import { abortError, throwIfAborted } from '../support/utilities.mjs';

export class Bulkhead {
  constructor(options = {}) {
    this.defaultConcurrency = Math.max(1, Number(options.concurrency || 20));
    this.defaultQueue = Math.max(0, Number(options.maxQueued || 1000));
    this.providers = options.providers || {};
    this.states = new Map();
  }

  _state(provider) {
    if (!this.states.has(provider)) {
      const config = this.providers[provider] || {};
      this.states.set(provider, { active: 0, queue: [], concurrency: Math.max(1, Number(config.concurrency || this.defaultConcurrency)), maxQueued: Math.max(0, Number(config.maxQueued ?? this.defaultQueue)) });
    }
    return this.states.get(provider);
  }

  async run(provider, task, options = {}) {
    const state = this._state(provider);
    throwIfAborted(options.signal);
    if (state.active >= state.concurrency) await this._wait(provider, state, options.signal);
    state.active += 1;
    try { return await task(); }
    finally {
      state.active = Math.max(0, state.active - 1);
      const next = state.queue.shift();
      next?.resolve();
    }
  }

  _wait(provider, state, signal) {
    if (state.queue.length >= state.maxQueued) throw new BulkheadRejectedError(provider, { details: { active: state.active, queued: state.queue.length } });
    return new Promise((resolve, reject) => {
      const entry = { resolve: () => { cleanup(); resolve(); }, reject };
      const onAbort = () => {
        const index = state.queue.indexOf(entry);
        if (index >= 0) state.queue.splice(index, 1);
        cleanup(); reject(signal.reason instanceof Error ? signal.reason : abortError());
      };
      const cleanup = () => signal?.removeEventListener?.('abort', onAbort);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      state.queue.push(entry);
    });
  }

  snapshot() {
    const output = {};
    for (const [provider, state] of this.states) output[provider] = { active: state.active, queued: state.queue.length, concurrency: state.concurrency, maxQueued: state.maxQueued };
    return output;
  }
}

export default Bulkhead;
