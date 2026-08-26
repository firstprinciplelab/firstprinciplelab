'use strict';

export class MemoryNonceStore {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems || 100_000));
    this.items = new Map();
  }

  sweep(now = Date.now()) {
    for (const [key, expiresAt] of this.items) if (expiresAt <= now) this.items.delete(key);
  }

  async claim(key, ttlMs = 600_000) {
    const normalized = String(key || '');
    if (!normalized) return false;
    const now = Date.now();
    this.sweep(now);
    if (this.items.has(normalized)) return false;
    if (this.items.size >= this.maxItems) this.items.delete(this.items.keys().next().value);
    this.items.set(normalized, now + Math.max(1, Number(ttlMs || 1)));
    return true;
  }

  async get(key) { this.sweep(); return this.items.has(String(key)) ? '1' : null; }
  async set(key, _value, ttlMs) { return this.claim(key, ttlMs); }
  snapshot() { this.sweep(); return { type: 'memory', items: this.items.size, maxItems: this.maxItems }; }
  async close() { this.items.clear(); }
}

export class RedisNonceStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('Redis client required');
    this.client = client;
    this.prefix = options.prefix || 'rawnode:config:nonce:';
  }

  async claim(key, ttlMs = 600_000) {
    const command = this.client.set?.bind(this.client);
    if (!command) throw new Error('Redis client does not expose set()');
    const namespaced = `${this.prefix}${String(key)}`;
    let result;
    try { result = await command(namespaced, '1', 'PX', Math.max(1, Number(ttlMs)), 'NX'); }
    catch {
      result = await command(namespaced, '1', { PX: Math.max(1, Number(ttlMs)), NX: true });
    }
    return result === 'OK' || result === true || result === 1;
  }
  async close() {}
}

export default MemoryNonceStore;
