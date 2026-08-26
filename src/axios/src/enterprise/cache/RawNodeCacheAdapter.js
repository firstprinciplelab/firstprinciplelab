'use strict';

/** Optional adapter for RawNode Cache-compatible stores. */
export class RawNodeCacheAdapter {
  constructor(cache, options = {}) {
    if (!cache || typeof cache.get !== 'function' || typeof cache.set !== 'function') throw new TypeError('RawNodeCacheAdapter requires get() and set().');
    this.cache = cache;
    this.prefix = options.prefix || 'rawnode:http:';
  }
  _key(key) { return `${this.prefix}${Buffer.from(String(key)).toString('base64url')}`; }
  async get(key) {
    const value = await this.cache.get(this._key(key));
    if (!value) return null;
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (parsed.body?.type === 'base64') parsed.body = Buffer.from(parsed.body.value, 'base64');
    return parsed;
  }
  async set(key, value, ttlMs = 0) {
    const serializable = { ...value, body: value.body ? { type: 'base64', value: Buffer.from(value.body).toString('base64') } : null };
    return await this.cache.set(this._key(key), JSON.stringify(serializable), ttlMs);
  }
  async delete(key) { return await (this.cache.delete?.(this._key(key)) ?? this.cache.forget?.(this._key(key))); }
  async clear() { return await this.cache.clear?.(); }
}
