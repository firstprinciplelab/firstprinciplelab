'use strict';

import { monitorEventLoopDelay } from 'node:perf_hooks';

export class HealthCheck {
  constructor(options = {}) {
    this.startedAt = Date.now();
    this.readyState = options.ready ?? false;
    this.checks = new Map();
    this.timeoutMs = options.timeoutMs ?? 1000;
    this.eventLoop = null;

    if (options.eventLoopDelay !== false && typeof monitorEventLoopDelay === 'function') {
      this.eventLoop = monitorEventLoopDelay({ resolution: options.eventLoopResolution || 20 });
      this.eventLoop.enable();
    }
  }

  ready(value = true) {
    this.readyState = !!value;
    return this;
  }

  register(name, fn, options = {}) {
    if (!name || typeof fn !== 'function') throw new Error('health.register(name, fn) requires a function');
    this.checks.set(String(name), { fn, timeoutMs: options.timeoutMs ?? this.timeoutMs, critical: options.critical !== false });
    return this;
  }

  async snapshot({ deep = false } = {}) {
    const out = {
      ok: true,
      ready: this.readyState,
      uptimeMs: Date.now() - this.startedAt,
      timestamp: new Date().toISOString(),
      checks: {},
      eventLoop: this.eventLoop ? {
        meanMs: nsToMs(this.eventLoop.mean),
        maxMs: nsToMs(this.eventLoop.max),
        p99Ms: nsToMs(this.eventLoop.percentile(99)),
      } : null,
    };

    if (!deep) return out;

    for (const [name, check] of this.checks) {
      const result = await runWithTimeout(check.fn, check.timeoutMs);
      out.checks[name] = result;
      if (check.critical && !result.ok) out.ok = false;
    }

    out.ready = out.ready && out.ok;
    return out;
  }

  middleware(kind = 'live') {
    return async (req, res) => {
      const deep = kind !== 'live';
      const snap = await this.snapshot({ deep });
      const status = kind === 'ready' ? (snap.ready ? 200 : 503) : (snap.ok ? 200 : 503);
      return res.status(status).json(snap);
    };
  }

  close() {
    try { this.eventLoop?.disable?.(); } catch {}
  }
}

async function runWithTimeout(fn, timeoutMs) {
  let timer = null;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`health check timed out after ${timeoutMs}ms`)), timeoutMs);
    });
    const value = await Promise.race([Promise.resolve().then(fn), timeout]);
    return { ok: true, value: value ?? true };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function nsToMs(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round((n / 1e6) * 1000) / 1000 : 0;
}


