'use strict';

// src/session/registry-redis.js
// Distributed session inventory using Redis strings and user/tenant sets.

export class RedisSessionRegistry {
  constructor(clientOrOptions = {}, maybeOptions = {}) {
    const options = clientOrOptions?.client ? clientOrOptions : { ...maybeOptions, client: clientOrOptions };
    if (!options.client) throw new TypeError('RedisSessionRegistry requires a Redis client.');
    this.client = options.client;
    this.name = options.name || 'redis-registry';
    this.prefix = options.prefix || 'rawnode:sessions:registry:';
    this.defaultTtlMs = Math.max(1000, Number(options.ttlMs) || 7 * 24 * 60 * 60 * 1000);
    this.ownsClient = options.owned === true;
    this._stats = { touches: 0, forgets: 0, reads: 0, stale: 0, createdAt: Date.now() };
  }

  sessionKey(id) { return `${this.prefix}s:${encodeURIComponent(String(id))}`; }
  userKey(id) { return `${this.prefix}u:${encodeURIComponent(String(id))}`; }
  tenantKey(id) { return `${this.prefix}t:${encodeURIComponent(String(id))}`; }

  async touch(sessionId, meta = {}) {
    const sid = String(sessionId || '');
    if (!sid) return null;
    const previous = await this.meta(sid);
    const now = Date.now();
    const userId = value(meta.userId ?? meta.user_id ?? previous?.userId);
    const tenantId = value(meta.tenantId ?? meta.tenant_id ?? previous?.tenantId);
    const expiresAt = Number(meta.expiresAt ?? previous?.expiresAt) || now + this.defaultTtlMs;
    const ttlMs = Math.max(1000, expiresAt - now);
    const next = { ...previous, ...meta, sessionId: sid, userId, tenantId, createdAt: previous?.createdAt || meta.createdAt || now, lastActivityAt: now, expiresAt };

    if (previous?.userId && previous.userId !== userId) await this.client.srem?.(this.userKey(previous.userId), sid);
    if (previous?.tenantId && previous.tenantId !== tenantId) await this.client.srem?.(this.tenantKey(previous.tenantId), sid);
    await setPx(this.client, this.sessionKey(sid), JSON.stringify(next), ttlMs);
    if (userId) { await this.client.sadd?.(this.userKey(userId), sid); await expirePx(this.client, this.userKey(userId), ttlMs); }
    if (tenantId) { await this.client.sadd?.(this.tenantKey(tenantId), sid); await expirePx(this.client, this.tenantKey(tenantId), ttlMs); }
    this._stats.touches++;
    return next;
  }

  async meta(sessionId) {
    const raw = await this.client.get(this.sessionKey(sessionId));
    this._stats.reads++;
    if (raw == null) return null;
    try { return JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)); }
    catch { return null; }
  }

  async forget(sessionId) {
    const sid = String(sessionId || '');
    if (!sid) return false;
    const previous = await this.meta(sid);
    if (previous?.userId) await this.client.srem?.(this.userKey(previous.userId), sid);
    if (previous?.tenantId) await this.client.srem?.(this.tenantKey(previous.tenantId), sid);
    const result = await this.client.del(this.sessionKey(sid));
    this._stats.forgets++;
    return Number(result) > 0;
  }

  async sessionsForUser(userId) { return this._members(this.userKey(userId)); }
  async sessionsForTenant(tenantId) { return this._members(this.tenantKey(tenantId)); }

  async _members(key) {
    const members = await this.client.smembers?.(key) || [];
    const output = [];
    for (const sid of members) {
      const id = Buffer.isBuffer(sid) ? sid.toString('utf8') : String(sid);
      if (await this.meta(id)) output.push(id);
      else { this._stats.stale++; await this.client.srem?.(key, id); }
    }
    return output;
  }

  stats() { return { ...this._stats, ownsClient: this.ownsClient, uptimeMs: Date.now() - this._stats.createdAt }; }
  async health() { try { await this.client.ping?.(); return { ok: true, driver: this.name, stats: this.stats() }; } catch (error) { return { ok: false, driver: this.name, error: error?.message || String(error), stats: this.stats() }; } }
  async close() { if (this.ownsClient) await (this.client.quit?.() || this.client.close?.()); }
}

function value(input) { return input == null ? null : String(input); }
async function setPx(client, key, value, ttlMs) {
  try { return await client.set(key, value, 'PX', ttlMs); }
  catch { try { return await client.set(key, value, { PX: ttlMs }); } catch { await client.set(key, value); return expirePx(client, key, ttlMs); } }
}
async function expirePx(client, key, ttlMs) { return client.pexpire ? client.pexpire(key, ttlMs) : client.expire?.(key, Math.ceil(ttlMs / 1000)); }
export default RedisSessionRegistry;
