'use strict';

// src/session/registry.js
// Bounded process-local registry used for device inventory and targeted revocation.

function idOf(value) { return value == null ? null : String(value); }
function nowMs() { return globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now(); }

export class MemorySessionRegistry {
  constructor(options = {}) {
    this.name = options.name || 'memory-registry';
    this.maxEntries = positive(options.maxEntries, 250_000);
    this.pruneBudgetMs = positive(options.pruneBudgetMs, 4);
    this.pruneMaxPerTick = positive(options.pruneMaxPerTick, 2000);
    this.checkIntervalMs = nonNegative(options.checkIntervalMs, 60_000);
    this.sessions = new Map();
    this.byUser = new Map();
    this.byTenant = new Map();
    this._iterator = null;
    this._timer = null;
    this._stats = { touches: 0, forgets: 0, pruned: 0, evicted: 0, createdAt: Date.now() };
    if (this.checkIntervalMs > 0) {
      this._timer = setInterval(() => { void this.pruneExpired(); }, this.checkIntervalMs);
      this._timer.unref?.();
    }
  }

  _unlink(sid, meta) {
    if (meta?.userId) { const set = this.byUser.get(meta.userId); set?.delete(sid); if (set?.size === 0) this.byUser.delete(meta.userId); }
    if (meta?.tenantId) { const set = this.byTenant.get(meta.tenantId); set?.delete(sid); if (set?.size === 0) this.byTenant.delete(meta.tenantId); }
  }

  _forget(sid, reason = 'forget') {
    const meta = this.sessions.get(sid);
    if (!meta) return false;
    this._unlink(sid, meta);
    this.sessions.delete(sid);
    if (reason === 'prune') this._stats.pruned++;
    else if (reason === 'evict') this._stats.evicted++;
    else this._stats.forgets++;
    return true;
  }

  async touch(sessionId, meta = {}) {
    const sid = idOf(sessionId);
    if (!sid) return null;
    const previous = this.sessions.get(sid) || Object.create(null);
    const userId = idOf(meta.userId ?? meta.user_id ?? previous.userId);
    const tenantId = idOf(meta.tenantId ?? meta.tenant_id ?? previous.tenantId);
    const now = Date.now();
    if (previous.userId !== userId || previous.tenantId !== tenantId) this._unlink(sid, previous);

    while (!this.sessions.has(sid) && this.sessions.size >= this.maxEntries) {
      const oldest = this.sessions.keys().next();
      if (oldest.done) break;
      this._forget(oldest.value, 'evict');
    }

    const next = {
      ...previous,
      ...meta,
      sessionId: sid,
      userId,
      tenantId,
      createdAt: previous.createdAt || meta.createdAt || now,
      lastActivityAt: now,
      expiresAt: meta.expiresAt ?? previous.expiresAt ?? null,
    };
    this.sessions.delete(sid);
    this.sessions.set(sid, next);
    if (userId) { if (!this.byUser.has(userId)) this.byUser.set(userId, new Set()); this.byUser.get(userId).add(sid); }
    if (tenantId) { if (!this.byTenant.has(tenantId)) this.byTenant.set(tenantId, new Set()); this.byTenant.get(tenantId).add(sid); }
    this._stats.touches++;
    return { ...next };
  }

  async forget(sessionId) { return this._forget(idOf(sessionId), 'forget'); }
  async sessionsForUser(userId) { const id = idOf(userId); return id ? [...(this.byUser.get(id) || [])] : []; }
  async sessionsForTenant(tenantId) { const id = idOf(tenantId); return id ? [...(this.byTenant.get(id) || [])] : []; }
  async meta(sessionId) { const value = this.sessions.get(idOf(sessionId)); return value ? { ...value } : null; }
  async all(options = {}) { const limit = Math.max(0, Number(options.limit) || this.sessions.size); return [...this.sessions.values()].slice(0, limit).map((entry) => ({ ...entry })); }

  async pruneExpired(now = Date.now(), options = {}) {
    const start = nowMs();
    const budgetMs = Number(options.budgetMs) || this.pruneBudgetMs;
    const max = Number(options.max) || this.pruneMaxPerTick;
    if (!this._iterator) this._iterator = this.sessions.entries();
    let count = 0;
    while (count < max && nowMs() - start < budgetMs) {
      const next = this._iterator.next();
      if (next.done) { this._iterator = this.sessions.entries(); break; }
      const [sid, meta] = next.value;
      if (meta.expiresAt && Number(meta.expiresAt) <= now) { this._forget(sid, 'prune'); count++; }
    }
    return count;
  }

  stats() { return { sessions: this.sessions.size, users: this.byUser.size, tenants: this.byTenant.size, ...this._stats, uptimeMs: Date.now() - this._stats.createdAt }; }
  health() { return { ok: true, driver: this.name, stats: this.stats() }; }
  async close() { if (this._timer) clearInterval(this._timer); this._timer = null; this._iterator = null; }
}

function positive(value, fallback) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : fallback; }
function nonNegative(value, fallback) { const n = Number(value); return Number.isSafeInteger(n) && n >= 0 ? n : fallback; }
export default MemorySessionRegistry;
