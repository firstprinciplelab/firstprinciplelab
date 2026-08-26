'use strict';

import { createHash } from 'node:crypto';
import { FakerConfigurationError } from './errors.js';
import { stableStringify } from './utils.js';

const MISS = Symbol('rawnode.faker.memo.miss');

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 24);
}

function cacheHit(value) {
  return value !== undefined && value !== null;
}

/**
 * Seed/tenant-aware two-level memoizer.
 * L1 is the bounded in-process cache; L2 can be RawNodeCache or another
 * get/set-compatible async store. Values are never logged or emitted.
 */
export class FakerMemoizer {
  constructor(options = {}) {
    if (!options.local) throw new FakerConfigurationError('FakerMemoizer requires a local bounded cache.');
    this.local = options.local;
    this.external = options.external || null;
    this.prefix = String(options.prefix || 'rawnode:faker:memo:');
    this.context = typeof options.context === 'function' ? options.context : () => ({});
    this._inflight = new Map();
    this._stats = {
      localHits: 0,
      externalHits: 0,
      misses: 0,
      sets: 0,
      deduped: 0,
      externalErrors: 0,
    };
  }

  key(key, options = {}) {
    const context = this.context() || {};
    const namespace = options.namespace || 'default';
    const tenant = options.tenant ?? context.tenant ?? 'global';
    const locale = options.locale ?? context.locale ?? 'default';
    const seed = options.seedAware === false ? 'shared' : digest(stableStringify(context.seed ?? 'secure'));
    return `${this.prefix}${encodeURIComponent(String(tenant))}:${encodeURIComponent(String(locale))}:${seed}:${encodeURIComponent(String(namespace))}:${digest(stableStringify(key))}`;
  }

  async get(key, options = {}) {
    const resolvedKey = this.key(key, options);
    const local = this.local.get(resolvedKey, MISS);
    if (local !== MISS) {
      this._stats.localHits++;
      return local;
    }

    if (options.localOnly !== true && this.external?.get) {
      try {
        const external = await this.external.get(resolvedKey);
        if (cacheHit(external)) {
          this._stats.externalHits++;
          this.local.set(resolvedKey, external, options);
          return external;
        }
      } catch (error) {
        this._stats.externalErrors++;
        if (options.failOpen === false) throw error;
      }
    }

    this._stats.misses++;
    return options.fallback;
  }

  async set(key, value, options = {}) {
    const resolvedKey = this.key(key, options);
    this.local.set(resolvedKey, value, options);

    if (options.localOnly !== true && this.external?.set) {
      try {
        const ttlMs = Number(options.ttlMs || 0);
        if (ttlMs > 0) {
          try {
            await this.external.set(resolvedKey, value, { ttlMs });
          } catch {
            // Compatibility with stores whose third argument is a TTL number.
            await this.external.set(resolvedKey, value, ttlMs);
          }
        } else {
          await this.external.set(resolvedKey, value);
        }
      } catch (error) {
        this._stats.externalErrors++;
        if (options.failOpen === false) throw error;
      }
    }

    this._stats.sets++;
    return value;
  }

  async remember(key, producer, options = {}) {
    if (typeof producer !== 'function') throw new TypeError('memo.remember() requires a producer function.');
    const resolvedKey = this.key(key, options);
    const existing = await this.get(key, options);
    if (existing !== undefined) return existing;

    if (this._inflight.has(resolvedKey)) {
      this._stats.deduped++;
      return await this._inflight.get(resolvedKey);
    }

    const pending = Promise.resolve()
      .then(() => producer({ key, resolvedKey, options }))
      .then((value) => this.set(key, value, options))
      .finally(() => this._inflight.delete(resolvedKey));

    this._inflight.set(resolvedKey, pending);
    return await pending;
  }

  async forget(key, options = {}) {
    const resolvedKey = this.key(key, options);
    const local = this.local.delete(resolvedKey);
    if (options.localOnly !== true && this.external) {
      const remove = this.external.delete || this.external.del || this.external.remove;
      if (typeof remove === 'function') {
        try { await remove.call(this.external, resolvedKey); }
        catch (error) {
          this._stats.externalErrors++;
          if (options.failOpen === false) throw error;
        }
      }
    }
    return local;
  }

  stats() {
    return { ...this._stats, inflight: this._inflight.size, local: this.local.metrics?.() || null };
  }

  close() { this._inflight.clear(); }
}

export default FakerMemoizer;
