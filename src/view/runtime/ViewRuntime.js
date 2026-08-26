'use strict';

import { randomUUID } from 'node:crypto';

function timeout(promise, timeoutMs, label) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(`Timed out closing ${label}.`), { code: 'VIEW_RUNTIME_CLOSE_TIMEOUT' })), timeoutMs);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
}

export class ViewRuntime {
  constructor(options = {}) {
    this.id = options.id || randomUUID();
    this.configuration = options.configuration || null;
    this.logger = options.logger || null;
    this.events = options.events || null;
    this.state = 'active';
    this.frozen = false;
    this.createdAt = Date.now();
    this.resources = [];
    this._closePromise = null;
    this.stats = { owned: 0, closed: 0, closeErrors: 0 };
  }

  own(resource, options = {}) {
    if (!resource) return resource;
    this._assertMutable();
    const record = {
      resource,
      label: options.label || resource?.constructor?.name || 'resource',
      close: options.close || null,
      owned: options.owned !== false,
    };
    this.resources.push(record);
    this.stats.owned++;
    return resource;
  }

  ownPromise(promise, options = {}) {
    this._assertMutable();
    const record = { resource: null, promise: Promise.resolve(promise), label: options.label || 'async-resource', close: options.close || null, owned: options.owned !== false };
    this.resources.push(record);
    this.stats.owned++;
    record.promise.then((resource) => { record.resource = resource; }).catch((error) => {
      this.logger?.warn?.('[rawnode-view] asynchronous runtime resource failed', { label: record.label, error: error?.message || String(error) });
    });
    return promise;
  }

  _assertMutable() {
    if (this.frozen || this.state !== 'active') {
      throw Object.assign(new Error('RawNode View runtime no longer accepts resource registration.'), {
        code: 'VIEW_RUNTIME_FROZEN',
        state: this.state,
      });
    }
  }

  freeze() {
    if (this.state !== 'active') return this;
    this.frozen = true;
    return this;
  }

  snapshot() {
    return Object.freeze({
      id: this.id,
      state: this.state,
      frozen: this.frozen,
      createdAt: this.createdAt,
      resources: this.resources.map((record) => ({ label: record.label, ready: !!record.resource, owned: record.owned })),
      stats: { ...this.stats },
    });
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      if (this.state === 'closed') return this.snapshot();
      this.state = 'closing';
      const closeTimeoutMs = Number(options.timeoutMs ?? this.configuration?.get?.('lifecycle.closeTimeoutMs') ?? 5_000);
      const errors = [];
      for (const record of [...this.resources].reverse()) {
        if (!record.owned) continue;
        try {
          const resource = record.resource || await record.promise?.catch(() => null);
          if (!resource) continue;
          const close = record.close
            || resource.close
            || resource.dispose
            || resource[Symbol.asyncDispose]
            || resource[Symbol.dispose];
          if (typeof close !== 'function') continue;
          await timeout(Promise.resolve(close.call(resource)), closeTimeoutMs, record.label);
          this.stats.closed++;
        } catch (error) {
          this.stats.closeErrors++;
          errors.push({ label: record.label, error });
          this.logger?.warn?.('[rawnode-view] runtime resource close failed', { label: record.label, error: error?.message || String(error) });
        }
      }
      this.resources.length = 0;
      this.state = 'closed';
      if (errors.length && options.throwOnError === true) {
        throw new AggregateError(errors.map((entry) => entry.error), 'One or more RawNode View resources failed to close.');
      }
      return this.snapshot();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default ViewRuntime;
