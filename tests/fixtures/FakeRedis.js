'use strict';

export class FakeRedis {
  constructor() {
    this.values = new Map();
    this.sets = new Map();
    this.channels = new Map();
    this.closed = false;
    this.quitCalls = 0;
    this.evalTail = Promise.resolve();
  }

  _entry(key) {
    const entry = this.values.get(String(key));
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.values.delete(String(key));
      return null;
    }
    return entry;
  }

  async get(key) { return this._entry(key)?.value ?? null; }

  async set(key, value, ...args) {
    key = String(key);
    let nx = false;
    let ttlMs = 0;
    if (args.length === 1 && args[0] && typeof args[0] === 'object') {
      nx = args[0].NX === true || args[0].nx === true;
      ttlMs = Number(args[0].PX ?? args[0].px) || 0;
    } else {
      for (let index = 0; index < args.length; index++) {
        const token = String(args[index]).toUpperCase();
        if (token === 'NX') nx = true;
        if (token === 'PX') ttlMs = Number(args[++index]) || 0;
      }
    }
    if (nx && this._entry(key)) return null;
    this.values.set(key, { value: String(value), expiresAt: ttlMs ? Date.now() + ttlMs : null });
    return 'OK';
  }

  async del(...keys) {
    let count = 0;
    for (const key of keys.flat()) if (this.values.delete(String(key)) || this.sets.delete(String(key))) count++;
    return count;
  }
  async exists(key) { return this._entry(key) ? 1 : 0; }
  async pexpire(key, ttlMs) { const entry = this._entry(key); if (!entry) return 0; entry.expiresAt = Date.now() + Number(ttlMs); return 1; }
  async expire(key, seconds) { return this.pexpire(key, Number(seconds) * 1000); }
  async pttl(key) { const entry = this._entry(key); if (!entry) return -2; return entry.expiresAt == null ? -1 : Math.max(0, entry.expiresAt - Date.now()); }
  async ttl(key) { const value = await this.pttl(key); return value < 0 ? value : Math.ceil(value / 1000); }
  async incr(key) { const next = (Number(await this.get(key)) || 0) + 1; await this.set(key, String(next)); return next; }
  async ping() { if (this.closed) throw new Error('closed'); return 'PONG'; }

  async sadd(key, ...members) { const set = this.sets.get(String(key)) || new Set(); const before = set.size; for (const member of members.flat()) set.add(String(member)); this.sets.set(String(key), set); return set.size - before; }
  async srem(key, ...members) { const set = this.sets.get(String(key)); if (!set) return 0; let count = 0; for (const member of members.flat()) if (set.delete(String(member))) count++; if (!set.size) this.sets.delete(String(key)); return count; }
  async smembers(key) { return [...(this.sets.get(String(key)) || [])]; }

  async subscribe(channel, handler) {
    const key = String(channel);
    const listeners = this.channels.get(key) || new Set();
    listeners.add(handler);
    this.channels.set(key, listeners);
    return {
      ready: async () => true,
      unsubscribe: async () => { listeners.delete(handler); if (!listeners.size) this.channels.delete(key); },
    };
  }
  async unsubscribe(channel, handler) { const listeners = this.channels.get(String(channel)); if (!listeners) return 0; if (handler) listeners.delete(handler); else listeners.clear(); return 1; }
  async publish(channel, message) { const listeners = [...(this.channels.get(String(channel)) || [])]; for (const listener of listeners) queueMicrotask(() => listener(message)); return listeners.length; }

  eval(script, keys, args) {
    // Redis executes each script atomically. The promise tail preserves that
    // property in this deterministic in-process conformance backend.
    if (!Array.isArray(keys)) return Promise.reject(new TypeError('FakeRedis expects eval(script, keys, args).'));
    const operation = this.evalTail.catch(() => {}).then(() => this._evalDirect(script, keys, args));
    this.evalTail = operation;
    return operation;
  }

  async _evalDirect(script, keys, args) {
    if (script.includes("redis.call('GET', KEYS[1]) == ARGV[1]")) {
      const current = await this.get(keys[0]);
      return current === String(args[0]) ? this.del(keys[0]) : 0;
    }
    if (script.includes('KEYS[2]')) return this._rotate(keys, args);
    if (script.includes('local expected')) return this._cas(keys[0], args);
    return this._write(keys[0], args);
  }

  async _write(key, args) {
    const current = parse(await this.get(key));
    const actual = Number(current?.version) || 0;
    const now = Number(args[2]);
    const ttl = Number(args[1]) || 0;
    const record = JSON.parse(String(args[0]));
    record.version = actual + 1;
    record.createdAt = Number(current?.createdAt) || now;
    record.updatedAt = now;
    if (ttl > 0) record.expiresAt = now + ttl;
    await this.set(key, JSON.stringify(record), ...(ttl ? ['PX', ttl] : []));
    return [1, actual + 1];
  }

  async _cas(key, args) {
    const current = parse(await this.get(key));
    const actual = Number(current?.version) || 0;
    const expected = Number(args[0]) || 0;
    if (actual !== expected) return [0, actual];
    const record = JSON.parse(String(args[1]));
    const ttl = Number(args[2]) || 0;
    const now = Number(args[3]);
    record.version = actual + 1;
    record.createdAt = Number(current?.createdAt) || now;
    record.updatedAt = now;
    if (ttl > 0) record.expiresAt = now + ttl;
    await this.set(key, JSON.stringify(record), ...(ttl ? ['PX', ttl] : []));
    return [1, actual + 1];
  }

  async _rotate(keys, args) {
    const current = keys[0] ? parse(await this.get(keys[0])) : null;
    const actual = Number(current?.version) || 0;
    const expected = Number(args[0]);
    if (expected >= 0 && expected !== actual) return [0, actual];
    const record = JSON.parse(String(args[1]));
    const ttl = Number(args[2]) || 0;
    const now = Number(args[3]);
    record.version = 1;
    record.createdAt = now;
    record.updatedAt = now;
    if (ttl > 0) record.expiresAt = now + ttl;
    await this.set(keys[1], JSON.stringify(record), ...(ttl ? ['PX', ttl] : []));
    if (keys[0] && keys[0] !== keys[1]) await this.del(keys[0]);
    return [1, 1];
  }

  async quit() { this.quitCalls++; this.closed = true; return 'OK'; }
  async close() { return this.quit(); }
}

function parse(value) { try { return value == null ? null : JSON.parse(String(value)); } catch { return null; } }
export default FakeRedis;
