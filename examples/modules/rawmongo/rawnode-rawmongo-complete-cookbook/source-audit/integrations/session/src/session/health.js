'use strict';

// src/session/health.js
// Readiness/liveness policy over the manager's store, queues, and distributed services.

export class SessionHealth {
  constructor(manager, options = {}) {
    if (!manager) throw new TypeError('SessionHealth requires a SessionManager.');
    this.manager = manager;
    this.options = {
      maxQueueUtilization: Number(options.maxQueueUtilization) || 0.90,
      maxQueuedBytesUtilization: Number(options.maxQueuedBytesUtilization) || 0.90,
      requireInvalidation: options.requireInvalidation === true,
      requireRevocation: options.requireRevocation === true,
      ...options,
    };
  }

  async check() {
    const base = await this.manager.health();
    const queue = base.commitQueue || {};
    const queueRatio = queue.maxQueued ? Number(queue.queued || 0) / queue.maxQueued : 0;
    const byteRatio = queue.maxQueuedBytes ? Number(queue.queuedBytes || 0) / queue.maxQueuedBytes : 0;
    const checks = {
      store: base.store?.ok !== false,
      registry: base.registry?.ok !== false,
      revocation: !this.options.requireRevocation || base.revocation?.ok === true,
      invalidation: !this.options.requireInvalidation || base.invalidation?.ok === true,
      queue: queueRatio < this.options.maxQueueUtilization,
      queueBytes: byteRatio < this.options.maxQueuedBytesUtilization,
      open: queue.closed !== true,
    };
    const ready = Object.values(checks).every(Boolean);
    return {
      ok: ready,
      live: base.live !== false,
      ready,
      checks,
      utilization: { queue: queueRatio, queueBytes: byteRatio },
      base,
    };
  }

  async liveness() { const result = await this.check(); return { ok: result.live, live: result.live }; }
  async readiness() { const result = await this.check(); return { ok: result.ready, ready: result.ready, checks: result.checks }; }
}

export default SessionHealth;
