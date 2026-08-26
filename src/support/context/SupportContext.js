'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { SupportContextError } from '../errors/SupportError.js';

const CONTEXT_MARKER = Symbol.for('rawnode.support.context');

export class SupportExecutionContext {
  constructor(input = {}, parent = null) {
    this[CONTEXT_MARKER] = true;
    this.id = String(input.id || input.requestId || `support-${randomUUID()}`);
    this.parent = parent || null;
    this.app = input.app || input.application || parent?.app || null;
    this.container = input.container || this.app?.container || parent?.container || null;
    this.request = input.request || input.req || parent?.request || null;
    this.response = input.response || input.res || parent?.response || null;
    this.signal = input.signal || this.request?.signal || parent?.signal || null;
    this.protocol = input.protocol || parent?.protocol || null;
    this.tenantId = input.tenantId ?? input.tenant ?? parent?.tenantId ?? null;
    this.userId = input.userId ?? input.subjectId ?? parent?.userId ?? null;
    this.correlationId = input.correlationId || this.request?.correlationId || parent?.correlationId || this.id;
    this.createdAt = Date.now();
    this.metadata = Object.freeze({ ...(parent?.metadata || {}), ...(input.metadata || {}) });
    this.values = new Map(parent?.values || []);
    for (const [key, value] of Object.entries(input.values || {})) this.values.set(key, value);
  }

  get(key, fallback = undefined) { return this.values.has(key) ? this.values.get(key) : fallback; }
  has(key) { return this.values.has(key); }
  set(key, value) { this.values.set(key, value); return this; }
  delete(key) { return this.values.delete(key); }
  child(input = {}) { return new SupportExecutionContext(input, this); }
  throwIfAborted() {
    if (!this.signal?.aborted) return;
    if (this.signal.reason instanceof Error) throw this.signal.reason;
    throw new SupportContextError('Support execution context was aborted.', { code: 'SUPPORT_CONTEXT_ABORTED', details: { reason: this.signal.reason ?? null } });
  }
  snapshot() {
    return Object.freeze({
      id: this.id,
      parentId: this.parent?.id || null,
      protocol: this.protocol,
      tenantId: this.tenantId,
      userId: this.userId,
      correlationId: this.correlationId,
      createdAt: this.createdAt,
      aborted: this.signal?.aborted === true,
      metadata: this.metadata,
      values: Object.freeze(Object.fromEntries(this.values)),
    });
  }
}

export class SupportContextManager {
  constructor(options = {}) {
    this.storage = options.storage || new AsyncLocalStorage();
    this.metrics = options.metrics || null;
    this.recorder = options.recorder || null;
    this.active = new Set();
    this.closed = false;
  }

  current() { return this.storage.getStore() || null; }
  create(input = {}) { return input?.[CONTEXT_MARKER] === true ? input : new SupportExecutionContext(input, this.current()); }

  run(input, callback) {
    if (this.closed) throw new SupportContextError('Support context manager is closed.', { code: 'SUPPORT_CONTEXT_MANAGER_CLOSED' });
    if (typeof callback !== 'function') throw new TypeError('SupportContextManager.run(context, callback) requires a callback.');
    const context = this.create(input);
    this.active.add(context);
    this.metrics?.gauge?.('active_contexts', this.active.size);
    this.metrics?.increment?.('contexts_started_total');
    this.recorder?.record?.('context:started', context.snapshot());
    let result;
    try {
      result = this.storage.run(context, callback);
    } catch (error) {
      this._finish(context, error);
      throw error;
    }
    return Promise.resolve(result).then(
      (value) => { this._finish(context); return value; },
      (error) => { this._finish(context, error); throw error; },
    );
  }

  runSync(input, callback) {
    if (this.closed) throw new SupportContextError('Support context manager is closed.', { code: 'SUPPORT_CONTEXT_MANAGER_CLOSED' });
    const context = this.create(input);
    this.active.add(context);
    this.metrics?.gauge?.('active_contexts', this.active.size);
    try { return this.storage.run(context, callback); }
    finally { this._finish(context); }
  }

  bind(callback, input = null) {
    if (typeof callback !== 'function') throw new TypeError('SupportContextManager.bind(callback) requires a function.');
    const captured = input ? this.create(input) : this.current();
    const storage = this.storage;
    return function boundSupportContext(...args) {
      if (!captured) return Reflect.apply(callback, this, args);
      return storage.run(captured, () => Reflect.apply(callback, this, args));
    };
  }

  _finish(context, error = null) {
    if (!this.active.delete(context)) return;
    this.metrics?.gauge?.('active_contexts', this.active.size);
    this.metrics?.increment?.('contexts_completed_total', { result: error ? 'error' : 'ok' });
    this.recorder?.record?.('context:completed', { id: context.id, durationMs: Date.now() - context.createdAt, error: error?.code || error?.name || null });
  }

  snapshot() {
    return Object.freeze({
      active: this.active.size,
      contexts: Object.freeze(Array.from(this.active, (context) => context.snapshot())),
      closed: this.closed,
    });
  }

  close() {
    this.closed = true;
    const leaked = this.active.size;
    if (leaked) this.metrics?.increment?.('context_leaks_total', { count: String(Math.min(leaked, 100)) });
    this.active.clear();
    this.storage.disable?.();
    return { closed: true, leaked };
  }
}

export function isSupportContext(value) { return value?.[CONTEXT_MARKER] === true; }
export default SupportContextManager;
