"use strict";

/**
 * Simple connection pool per (host:port:secure).
 */
const { SMTPConnection } = require("../smtp-connection");

class SMTPPool {
  constructor(cfg, emitter, metrics) {
    this._cfg = cfg || {};
    this._pools = new Map(); // key -> { active, idle:[], max, idleMs }
    this._emitter = emitter || { emit() {} };
    this._metrics = metrics || { counters: {} };
  }

  _key(t) {
    return `${t.host}:${t.port || (t.secure ? 465 : 587)}:${t.secure === true ? "1" : "0"}`;
  }

  async acquire(target, signal) {
    const key = this._key(target);
    let p = this._pools.get(key);
    if (!p) {
      p = { active: 0, idle: [], max: (this._cfg.pool && this._cfg.pool.max) | 0 || 4, idleMs: (this._cfg.pool && this._cfg.pool.idleMs) | 0 || 30000 };
      this._pools.set(key, p);
    }
    // reuse idle
    while (p.idle.length > 0) {
      const it = p.idle.pop();
      if (it && it._closed !== true) {
        clearTimeout(it._idleTimer);
        p.active++;
        this._metrics.counters.smtp_pool_active = (this._metrics.counters.smtp_pool_active | 0) + 1;
        return it;
      }
    }
    if (p.active >= p.max) {
      // wait for release
      await new Promise((r) => setTimeout(r, 10));
      return this.acquire(target, signal);
    }
    // create new
    const conn = new SMTPConnection(target, this._cfg, this._emitter, this._metrics);
    p.active++;
    this._metrics.counters.smtp_pool_active = (this._metrics.counters.smtp_pool_active | 0) + 1;
    await conn.connect(signal);
    return conn;
  }

  release(target, conn) {
    const key = this._key(target);
    const p = this._pools.get(key);
    if (!p) return;
    p.active = Math.max(0, (p.active | 0) - 1);
    this._metrics.counters.smtp_pool_active = Math.max(0, (this._metrics.counters.smtp_pool_active | 0) - 1);
    if (!conn || conn._closed === true) return;
    // idle timeout
    conn._idleTimer = setTimeout(() => {
      try {
        conn.quit().catch(() => {});
      } catch {}
      try {
        conn.close();
      } catch {}
      conn._closed = true;
    }, p.idleMs | 0 || 30000);
    p.idle.push(conn);
    this._metrics.counters.smtp_pool_idle = (this._metrics.counters.smtp_pool_idle | 0) + 1;
  }

  drain() {
    for (const [, p] of this._pools) {
      for (const c of p.idle) {
        try {
          clearTimeout(c._idleTimer);
          c.quit().catch(() => {});
          c.close();
          c._closed = true;
        } catch {}
      }
      p.idle.length = 0;
    }
  }
}

module.exports = { SMTPPool };


