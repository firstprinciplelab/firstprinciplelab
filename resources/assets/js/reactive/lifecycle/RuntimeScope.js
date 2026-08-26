
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { createId, once } from '../internal/utils.js';
import { DisposableStack } from './DisposableStack.js';
import { AbortScope } from './AbortScope.js';

export class RuntimeScope extends EventBus {
  constructor(options = {}) {
    super({ maxListeners: options.maxListeners || 200, errorHandler: options.errorHandler });
    this.id = options.id || createId(options.type || 'scope');
    this.type = options.type || 'scope';
    this.name = options.name || this.id;
    this.parent = options.parent || null;
    this.runtime = options.runtime || this.parent?.runtime || null;
    this.createdAt = Date.now();
    this.state = 'active';
    this.children = new Set();
    this.resources = new Map();
    this.disposables = new DisposableStack();
    this.abortScope = new AbortScope({ parentSignal: options.signal || this.parent?.signal, timeoutMs: options.timeoutMs || 0 });
    this.signal = this.abortScope.signal;
    if (this.parent) this.parent.children.add(this);
    this.disposables.defer(() => this.abortScope.close());
    this.disposables.defer(() => this.parent?.children.delete(this));
  }

  child(type, options = {}) {
    if (this.state !== 'active') throw new Error(`Cannot create child scope from ${this.state} scope.`);
    return new RuntimeScope({ ...options, type, parent: this, runtime: this.runtime });
  }

  own(resource, metadata = {}) {
    if (resource == null) return resource;
    const key = metadata.id || createId(metadata.type || 'resource');
    this.resources.set(key, { type: metadata.type || resource?.constructor?.name || typeof resource, createdAt: Date.now(), metadata });
    const dispose = this.disposables.use(resource);
    this.disposables.defer(() => this.resources.delete(key));
    return dispose;
  }

  defer(fn, metadata = {}) {
    const key = metadata.id || createId(metadata.type || 'cleanup');
    const wrapped = once(async () => { try { return await fn(); } finally { this.resources.delete(key); } });
    this.resources.set(key, { type: metadata.type || 'cleanup', createdAt: Date.now(), metadata });
    this.disposables.defer(wrapped);
    return wrapped;
  }

  event(target, type, listener, options = undefined) {
    target?.addEventListener?.(type, listener, options);
    this.defer(() => target?.removeEventListener?.(type, listener, options), { type: 'event-listener', event: type });
    return listener;
  }

  timer(fn, delay, options = {}) {
    const repeat = options.repeat === true;
    const timer = repeat ? setInterval(fn, delay) : setTimeout(fn, delay);
    if (options.unref) timer.unref?.();
    this.defer(() => repeat ? clearInterval(timer) : clearTimeout(timer), { type: repeat ? 'interval' : 'timeout' });
    return timer;
  }

  animationFrame(fn) {
    const id = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(() => fn(Date.now()), 0);
    this.defer(() => typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id), { type: 'animation-frame' });
    return id;
  }

  observer(observer, target = null, options = undefined) {
    if (target && typeof observer.observe === 'function') observer.observe(target, options);
    this.defer(() => observer.disconnect?.(), { type: 'observer' });
    return observer;
  }

  effect(stop) { this.defer(stop, { type: 'effect' }); return stop; }

  async fetch(input, init = {}) {
    const controller = new AbortController();
    const onAbort = () => controller.abort(this.signal.reason);
    this.signal?.addEventListener?.('abort', onAbort, { once: true });
    this.defer(() => { this.signal?.removeEventListener?.('abort', onAbort); controller.abort(); }, { type: 'fetch' });
    return fetch(input, { ...init, signal: init.signal || controller.signal });
  }

  snapshot() {
    const counts = {};
    for (const resource of this.resources.values()) counts[resource.type] = (counts[resource.type] || 0) + 1;
    return { id: this.id, type: this.type, name: this.name, state: this.state, ageMs: Date.now() - this.createdAt, children: this.children.size, resources: counts };
  }

  async close(reason = undefined) {
    if (this.state === 'closed' || this.state === 'closing') return;
    this.state = 'closing';
    this.abortScope.abort(reason);
    const errors = [];
    for (const child of [...this.children]) {
      try { await child.close(reason); } catch (error) { errors.push(error); }
    }
    try { await this.disposables.dispose(); } catch (error) { errors.push(error); }
    this.state = 'closed';
    this.emit('closed', this);
    super.close();
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `Scope ${this.id} failed to close cleanly.`);
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default RuntimeScope;
