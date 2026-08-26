'use strict';

import { setImmediate as yieldImmediate } from 'node:timers/promises';
import { RawNodeCache } from '../RawNodeCache.js';
import { CacheManager } from '../manager.js';
import { FakeClock } from './FakeClock.js';
import { MemoryRedis } from './MemoryRedis.js';
import { CacheRecorder } from './CacheRecorder.js';
import { FaultInjector } from './FaultInjector.js';

/** Zero-dependency deterministic harness for cache unit, fault and integration tests. */
export class CacheHarness {
  constructor(options = {}) {
    this.clock = options.clock || new FakeClock(options.now ?? Date.now());
    this.ownsRedis = !options.redis;
    this.redis = options.redis || new MemoryRedis({ clock: this.clock });
    this.caches = new Set();
    this.managers = new Set();
    this.recorders = new Set();
    this.closed = false;
  }

  createCache(options = {}) {
    this._assertOpen();
    const useRedis = options.redis === false ? false : (options.redis || this.redis);
    const cache = new RawNodeCache({
      profile: 'compat', checkperiod: 0, ttlEngine: 'heap', clock: this.clock,
      ...options,
      ...(useRedis ? { redis: useRedis } : { redis: false }),
    });
    this.caches.add(cache);
    return cache;
  }

  createManager(config = {}, app = null) {
    this._assertOpen();
    const harness = this;
    const application = app || {
      resolve(key) {
        if (key === 'redis' || key === 'redis.client') return harness.redis;
        if (key === 'logger') return { info() {}, warn() {}, error() {} };
        return null;
      },
    };
    const manager = new CacheManager(application, {
      config: {
        default: 'app', profile: 'compat', clock: this.clock,
        redis: { enabled: true, reuse: true, binding: 'redis' },
        invalidation: { enabled: false },
        stores: { app: { checkperiod: 0, ttlEngine: 'heap', clock: this.clock, redis: { enabled: true, reuse: true, binding: 'redis' } } },
        ...config,
      },
    });
    this.managers.add(manager);
    return manager;
  }

  recorder(cache, options = {}) { const recorder = new CacheRecorder(cache, options); this.recorders.add(recorder); return recorder; }
  faultInjector(options = {}) { return new FaultInjector(options); }

  async advance(milliseconds, options = {}) {
    this.clock.advance(milliseconds);
    const maxPasses = Math.max(1, Number(options.maxPasses) || 100);
    for (let pass = 0; pass < maxPasses; pass++) {
      let pending = false;
      for (const cache of this._allCaches()) {
        const before = cache.getStats().ttlIndexSize;
        cache._checkExpiryBudgeted?.();
        const after = cache.getStats().ttlIndexSize;
        if (after < before || (cache.ttlHeap?.peek?.()?.expiry ?? Infinity) <= this.clock.now()) pending = true;
      }
      if (!pending) break;
      await yieldImmediate();
    }
    if (options.settle !== false) await this.settle(options);
    return this.clock.now();
  }

  async settle(options = {}) {
    const passes = Math.max(1, Number(options.passes) || 3);
    for (let index = 0; index < passes; index++) await yieldImmediate();
    for (const cache of this._allCaches()) {
      await cache.drainBackground?.({ timeoutMs: options.timeoutMs || 1_000 });
      await cache._flushL2Queue?.(true);
    }
  }

  *_allCaches() {
    yield* this.caches;
    for (const manager of this.managers) for (const name of manager.instantiatedStores()) yield manager.store(name);
  }

  _assertOpen() { if (this.closed) throw new Error('CacheHarness is closed.'); }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const recorder of this.recorders) recorder.close();
    await Promise.allSettled(Array.from(this.managers, (manager) => manager.close()));
    await Promise.allSettled(Array.from(this.caches, (cache) => cache.close({ closeRedis: false })));
    this.managers.clear(); this.caches.clear(); this.recorders.clear();
    if (this.ownsRedis) await this.redis?.close?.();
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default CacheHarness;
