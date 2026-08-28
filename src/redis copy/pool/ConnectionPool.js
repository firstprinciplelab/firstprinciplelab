'use strict';
// src/redis/pool/ConnectionPool.js
import { EventEmitter } from 'node:events';
import { RedisPoolError } from '../public/errors.js';

let NEXT_LEASE_ID = 0;

function unref(timer) {
  if (timer && typeof timer.unref === 'function') timer.unref();
}

export class ConnectionLease {
  constructor(pool, resource, options = {}) {
    this.id = ++NEXT_LEASE_ID;
    this.pool = pool;
    this.resource = resource;
    this.role = options.role || pool.name;
    this.acquiredAt = Date.now();
    this.releasedAt = 0;
    this.released = false;
    this.dirty = false;
  }

  get client() {
    return this.resource;
  }

  markDirty() {
    this.dirty = true;
    return this;
  }

  async release(options = {}) {
    if (this.released) return;
    this.released = true;
    this.releasedAt = Date.now();
    await this.pool.release(this.resource, { destroy: options.destroy === true || this.dirty });
  }

  async [Symbol.asyncDispose]() {
    await this.release();
  }
}

export class ConnectionPool extends EventEmitter {
  constructor(options = {}) {
    super();
    if (typeof options.factory !== 'function') throw new TypeError('ConnectionPool requires a factory function.');

    this.name = options.name || 'connection';
    this.factory = options.factory;
    this.destroyer = typeof options.destroyer === 'function' ? options.destroyer : async (resource) => {
      if (typeof resource?.close === 'function') await resource.close().catch(() => resource.disconnect?.());
      else resource?.disconnect?.();
    };
    this.validator = typeof options.validator === 'function'
      ? options.validator
      : (resource) => resource?.isReady?.() === true || resource?.ready === true;

    this.min = Math.max(0, Number(options.min || 0));
    this.max = Math.max(this.min || 1, Number(options.max || 8));
    this.acquireTimeoutMs = Math.max(0, Number(options.acquireTimeoutMs || 5_000));
    this.idleTimeoutMs = Math.max(0, Number(options.idleTimeoutMs || 30_000));
    this.maxWaiters = Math.max(0, Number(options.maxWaiters || 2_048));

    this.idle = [];
    this.active = new Set();
    this.waiters = [];
    this.creating = 0;
    this.closed = false;
    this.stats = {
      created: 0,
      destroyed: 0,
      acquired: 0,
      released: 0,
      timeouts: 0,
      aborted: 0,
      validationFailures: 0,
      maxActive: 0,
      maxWaiters: 0,
    };

    this._sweepTimer = null;
    if (this.idleTimeoutMs > 0) {
      this._sweepTimer = setInterval(() => this._sweep().catch(() => {}), Math.min(this.idleTimeoutMs, 10_000));
      unref(this._sweepTimer);
    }

    if (this.min > 0) queueMicrotask(() => this._warm().catch((error) => this.emit('error', error)));
  }

  get size() {
    return this.idle.length + this.active.size + this.creating;
  }

  async acquire(options = {}) {
    if (this.closed) throw new RedisPoolError(`Redis ${this.name} pool is closed.`, { code: 'REDIS_POOL_CLOSED' });
    const signal = options.signal;
    if (signal?.aborted) throw new RedisPoolError(`Redis ${this.name} pool acquisition was aborted.`, { code: 'REDIS_POOL_ABORTED' });

    while (this.idle.length) {
      const entry = this.idle.pop();
      if (this.validator(entry.resource)) return this._lease(entry.resource);
      this.stats.validationFailures++;
      await this._destroy(entry.resource);
    }

    if (this.size < this.max) {
      const resource = await this._create();
      return this._lease(resource);
    }

    if (this.waiters.length >= this.maxWaiters) {
      throw new RedisPoolError(`Redis ${this.name} pool waiter limit exceeded.`, {
        code: 'REDIS_POOL_WAITERS_EXCEEDED',
        details: { maxWaiters: this.maxWaiters },
      });
    }

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null, signal, abortHandler: null, createdAt: Date.now() };
      const timeoutMs = Number(options.timeoutMs ?? this.acquireTimeoutMs);
      const cleanup = () => {
        if (waiter.timer) clearTimeout(waiter.timer);
        if (signal && waiter.abortHandler) signal.removeEventListener('abort', waiter.abortHandler);
      };
      waiter.cleanup = cleanup;

      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const index = this.waiters.indexOf(waiter);
          if (index !== -1) this.waiters.splice(index, 1);
          cleanup();
          this.stats.timeouts++;
          reject(new RedisPoolError(`Redis ${this.name} pool acquisition timed out after ${timeoutMs}ms.`, {
            code: 'REDIS_POOL_ACQUIRE_TIMEOUT',
          }));
        }, timeoutMs);
        unref(waiter.timer);
      }

      if (signal) {
        waiter.abortHandler = () => {
          const index = this.waiters.indexOf(waiter);
          if (index !== -1) this.waiters.splice(index, 1);
          cleanup();
          this.stats.aborted++;
          reject(new RedisPoolError(`Redis ${this.name} pool acquisition was aborted.`, {
            code: 'REDIS_POOL_ABORTED',
          }));
        };
        signal.addEventListener('abort', waiter.abortHandler, { once: true });
      }

      this.waiters.push(waiter);
      if (this.waiters.length > this.stats.maxWaiters) this.stats.maxWaiters = this.waiters.length;
    });
  }

  async release(resource, options = {}) {
    if (!resource || !this.active.has(resource)) return false;
    this.active.delete(resource);
    this.stats.released++;

    if (this.closed || options.destroy === true || !this.validator(resource)) {
      await this._destroy(resource);
      await this._serveWaiters();
      return true;
    }

    const waiter = this.waiters.shift();
    if (waiter) {
      waiter.cleanup?.();
      const lease = this._lease(resource);
      waiter.resolve(lease);
      return true;
    }

    this.idle.push({ resource, lastUsedAt: Date.now() });
    return true;
  }

  async withResource(handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('ConnectionPool.withResource(handler) requires a function.');
    const lease = await this.acquire(options);
    try {
      return await handler(lease.resource, lease);
    } catch (error) {
      if (options.destroyOnError === true) lease.markDirty();
      throw error;
    } finally {
      await lease.release();
    }
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    if (this._sweepTimer) clearInterval(this._sweepTimer);
    this._sweepTimer = null;

    const error = new RedisPoolError(`Redis ${this.name} pool closed.`, { code: 'REDIS_POOL_CLOSED' });
    for (const waiter of this.waiters.splice(0)) {
      waiter.cleanup?.();
      waiter.reject(error);
    }

    const resources = [...this.idle.map((entry) => entry.resource), ...this.active];
    this.idle.length = 0;
    this.active.clear();
    const concurrency = Math.max(1, Number(options.concurrency || 8));
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, resources.length || 1) }, async () => {
      while (cursor < resources.length) {
        const resource = resources[cursor++];
        await this._destroy(resource);
      }
    }));
  }

  snapshot() {
    return {
      name: this.name,
      closed: this.closed,
      min: this.min,
      max: this.max,
      size: this.size,
      idle: this.idle.length,
      active: this.active.size,
      creating: this.creating,
      waiters: this.waiters.length,
      stats: { ...this.stats },
    };
  }

  health() {
    const pressure = this.max > 0 ? this.active.size / this.max : 0;
    return {
      status: this.closed ? 'closed' : (pressure >= 1 || this.waiters.length > 0 ? 'pressure' : 'ok'),
      pressure,
      ...this.snapshot(),
    };
  }

  _lease(resource) {
    this.active.add(resource);
    this.stats.acquired++;
    if (this.active.size > this.stats.maxActive) this.stats.maxActive = this.active.size;
    return new ConnectionLease(this, resource, { role: this.name });
  }

  async _create() {
    this.creating++;
    try {
      const resource = await this.factory();
      this.stats.created++;
      this.emit('create', resource);
      return resource;
    } catch (error) {
      throw new RedisPoolError(`Failed to create Redis ${this.name} pool resource: ${error?.message || error}`, {
        code: 'REDIS_POOL_CREATE_FAILED',
        cause: error,
      });
    } finally {
      this.creating--;
    }
  }

  async _destroy(resource) {
    try { await this.destroyer(resource); }
    finally {
      this.stats.destroyed++;
      this.emit('destroy', resource);
    }
  }

  async _serveWaiters() {
    while (this.waiters.length && !this.closed && this.size < this.max) {
      const waiter = this.waiters.shift();
      waiter.cleanup?.();
      try {
        const resource = await this._create();
        waiter.resolve(this._lease(resource));
      } catch (error) {
        waiter.reject(error);
      }
    }
  }

  async _warm() {
    while (!this.closed && this.size < this.min) {
      const resource = await this._create();
      this.idle.push({ resource, lastUsedAt: Date.now() });
    }
  }

  async _sweep() {
    if (this.closed || this.idleTimeoutMs <= 0) return;
    const cutoff = Date.now() - this.idleTimeoutMs;
    const keep = [];
    const destroy = [];
    for (const entry of this.idle) {
      if (this.size - destroy.length <= this.min || entry.lastUsedAt > cutoff) keep.push(entry);
      else destroy.push(entry.resource);
    }
    this.idle = keep;
    for (const resource of destroy) await this._destroy(resource);
    await this._warm();
  }
}

export default ConnectionPool;
