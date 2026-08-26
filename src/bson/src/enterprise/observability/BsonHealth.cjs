'use strict';

class BsonHealth {
  constructor(runtime) { this.runtime = runtime; }

  check() {
    const arena = this.runtime?.arena?.snapshot?.() || null;
    const workers = this.runtime?.workerPool?.snapshot?.() || null;
    const profile = this.runtime?.profile?.name || 'unknown';
    const issues = [];

    if (arena?.leasedBytes > this.runtime.profile.memory.maxLeaseBytes) {
      issues.push({ code: 'BSON_ARENA_LEASE_PRESSURE', leasedBytes: arena.leasedBytes });
    }
    if (arena?.retainedBytes > this.runtime.profile.memory.maxRetainedBytes) {
      issues.push({ code: 'BSON_ARENA_RETENTION_PRESSURE', retainedBytes: arena.retainedBytes });
    }
    if (workers?.queued > this.runtime.profile.workers.maxQueued) {
      issues.push({ code: 'BSON_WORKER_QUEUE_PRESSURE', queued: workers.queued });
    }

    return Object.freeze({
      ok: issues.length === 0 && this.runtime?.closed !== true,
      state: this.runtime?.closed ? 'closed' : (issues.length ? 'degraded' : 'ready'),
      profile,
      issues: Object.freeze(issues),
      arena,
      workers,
      metrics: this.runtime?.metrics?.snapshot?.() || null,
    });
  }
}

module.exports = { BsonHealth };
