'use strict';

export class MemoryNonceStore {
  constructor(options = {}) { this.prefix = options.prefix || 'rawnode:config:patch:nonce:'; this.values = new Map(); }
  async claim(nonce, ttlMs) {
    const key = `${this.prefix}${nonce}`;
    const now = Date.now();
    for (const [entry, expiresAt] of this.values) if (expiresAt <= now) this.values.delete(entry);
    if (this.values.has(key)) return false;
    this.values.set(key, now + Math.max(1, Number(ttlMs) || 300_000));
    return true;
  }
  async close() { this.values.clear(); }
}

export class RedisNonceStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('Redis client is required');
    this.client = client;
    this.prefix = options.prefix || 'rawnode:config:patch:nonce:';
  }
  async claim(nonce, ttlMs) {
    const key = `${this.prefix}${nonce}`;
    const ttl = Math.max(1, Number(ttlMs) || 300_000);
    if (typeof this.client.set === 'function') {
      try {
        const result = await this.client.set(key, '1', { NX: true, PX: ttl });
        if (result === 'OK' || result === true) return true;
        if (result === null || result === false) return false;
      } catch {}
      try {
        const result = await this.client.set(key, '1', 'PX', ttl, 'NX');
        return result === 'OK' || result === true;
      } catch {}
    }
    if (typeof this.client.sendCommand === 'function') {
      const result = await this.client.sendCommand(['SET', key, '1', 'PX', String(ttl), 'NX']);
      return result === 'OK' || result === true;
    }
    throw new Error('Redis client does not support atomic SET NX PX');
  }
}

export default MemoryNonceStore;
