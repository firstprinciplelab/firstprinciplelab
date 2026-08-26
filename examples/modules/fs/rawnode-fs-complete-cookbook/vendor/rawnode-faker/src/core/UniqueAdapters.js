'use strict';

import { createHash } from 'node:crypto';

function namespaced(prefix, scope, key) {
  return `${String(prefix || 'rawnode:faker:unique:')}${encodeURIComponent(scope)}:${createHash('sha256').update(key).digest('hex')}`;
}

/** Adapter for RawNodeCache-compatible stores. */
export class CacheUniqueAdapter {
  constructor(cache, options = {}) {
    if (!cache) throw new TypeError('CacheUniqueAdapter requires a cache instance.');
    this.cache = cache;
    this.prefix = options.prefix || 'rawnode:faker:unique:';
    this.ttlMs = Number(options.ttlMs || 0);
  }

  key(scope, value) { return namespaced(this.prefix, scope, value); }

  async has(scope, value) {
    const result = await this.cache.get?.(this.key(scope, value));
    return result !== undefined && result !== null;
  }

  async add(scope, value) {
    const key = this.key(scope, value);
    if (typeof this.cache.set === 'function') {
      await this.cache.set(key, 1, this.ttlMs > 0 ? { ttlMs: this.ttlMs } : undefined);
      return true;
    }
    return false;
  }

  async reserve(scope, value) {
    const key = this.key(scope, value);
    if (typeof this.cache.add === 'function') {
      const result = await this.cache.add(key, 1, this.ttlMs > 0 ? { ttlMs: this.ttlMs } : undefined);
      return result === true || result === 1 || result === 'OK';
    }
    if (await this.has(scope, value)) return false;
    return await this.add(scope, value);
  }
}

/** Atomic distributed uniqueness via a RawNode Redis-compatible client. */
export class RedisUniqueAdapter {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisUniqueAdapter requires a Redis client.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:faker:unique:';
    this.ttlMs = Number(options.ttlMs || 24 * 60 * 60 * 1_000);
  }

  key(scope, value) { return namespaced(this.prefix, scope, value); }

  async has(scope, value) {
    const key = this.key(scope, value);
    if (typeof this.redis.exists === 'function') return Number(await this.redis.exists(key)) > 0;
    if (typeof this.redis.get === 'function') return (await this.redis.get(key)) != null;
    return false;
  }

  async add(scope, value) { return await this.reserve(scope, value); }

  async reserve(scope, value) {
    const key = this.key(scope, value);
    let result;

    if (typeof this.redis.set === 'function') {
      try {
        result = await this.redis.set(key, '1', { NX: true, PX: this.ttlMs > 0 ? this.ttlMs : undefined });
      } catch {
        const args = [key, '1'];
        if (this.ttlMs > 0) args.push('PX', this.ttlMs);
        args.push('NX');
        result = await this.redis.set(...args);
      }
    } else if (typeof this.redis.command === 'function') {
      const args = ['SET', key, '1'];
      if (this.ttlMs > 0) args.push('PX', this.ttlMs);
      args.push('NX');
      result = await this.redis.command(args);
    } else if (typeof this.redis.sendCommand === 'function') {
      const args = ['SET', key, '1'];
      if (this.ttlMs > 0) args.push('PX', String(this.ttlMs));
      args.push('NX');
      result = await this.redis.sendCommand(args);
    } else {
      throw new TypeError('Redis client does not expose set(), command(), or sendCommand().');
    }

    return result === 'OK' || result === true || result === 1;
  }
}

/** Memory-efficient approximate uniqueness for very large synthetic runs. */
export class BloomUniqueAdapter {
  constructor(options = {}) {
    this.bits = Math.max(1_024, Number(options.bits || 8_388_608));
    this.hashes = Math.max(1, Math.min(16, Number(options.hashes || 7)));
    this.buffer = new Uint8Array(Math.ceil(this.bits / 8));
    this.items = 0;
  }

  _positions(scope, value) {
    const digest = createHash('sha256').update(`${scope}:${value}`).digest();
    const positions = [];
    const h1 = digest.readUInt32LE(0);
    const h2 = digest.readUInt32LE(4) || 0x9e3779b9;
    for (let i = 0; i < this.hashes; i++) positions.push((h1 + i * h2 + i * i) % this.bits);
    return positions;
  }

  async has(scope, value) {
    return this._positions(scope, value).every((position) => {
      const byte = position >> 3;
      const bit = position & 7;
      return (this.buffer[byte] & (1 << bit)) !== 0;
    });
  }

  async add(scope, value) {
    for (const position of this._positions(scope, value)) {
      const byte = position >> 3;
      const bit = position & 7;
      this.buffer[byte] |= 1 << bit;
    }
    this.items++;
    return true;
  }

  async reserve(scope, value) {
    if (await this.has(scope, value)) return false;
    await this.add(scope, value);
    return true;
  }

  clear() { this.buffer.fill(0); this.items = 0; }

  estimatedFalsePositiveRate() {
    return (1 - Math.exp((-this.hashes * this.items) / this.bits)) ** this.hashes;
  }
}
