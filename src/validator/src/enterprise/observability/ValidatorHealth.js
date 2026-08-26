'use strict';

class ValidatorHealth {
  constructor(manager) { this.manager = manager; this.startedAt = Date.now(); this.lastSnapshotAt = 0; }
  snapshot() {
    const manager = this.manager;
    const registry = manager.registry.snapshot();
    const workers = manager.workerPool?.snapshot?.() || null;
    const cache = manager.compilerCacheStats();
    const metrics = manager.metrics.snapshot();
    const adapters = [];
    for (const [name, adapter] of manager.adapters || []) {
      let value = { ok: true, available: true };
      try { value = adapter?.health?.() || adapter?.snapshot?.() || value; }
      catch (error) { value = { ok: false, available: true, error: { code: error?.code || null, message: error?.message || String(error) } }; }
      adapters.push({ name, owned: manager._ownedAdapters?.has?.(name) || false, ...value });
    }
    const issues = [];
    if (workers?.failed > 0) issues.push({ code: 'VALIDATOR_WORKER_FAILURES', severity: 'warning', count: workers.failed });
    if (workers && workers.queued >= workers.maxQueued) issues.push({ code: 'VALIDATOR_WORKER_QUEUE_SATURATED', severity: 'error' });
    if (workers && workers.queuedBytes >= workers.maxQueuedBytes) issues.push({ code: 'VALIDATOR_WORKER_QUEUE_BYTES_SATURATED', severity: 'error' });
    if (cache.maxBytes && cache.bytes / cache.maxBytes >= 0.95) issues.push({ code: 'VALIDATOR_COMPILER_CACHE_PRESSURE', severity: 'warning', ratio: cache.bytes / cache.maxBytes });
    if (metrics.droppedSeries > 0) issues.push({ code: 'VALIDATOR_METRIC_SERIES_DROPPED', severity: 'warning', count: metrics.droppedSeries });
    for (const adapter of adapters) if (adapter.ok === false) issues.push({ code: 'VALIDATOR_ADAPTER_UNHEALTHY', severity: 'error', adapter: adapter.name });
    const failed = issues.some((issue) => issue.severity === 'error');
    const degraded = failed || issues.length > 0;
    this.lastSnapshotAt = Date.now();
    return {
      ok: !failed,
      live: true,
      ready: !failed,
      status: failed ? 'unhealthy' : degraded ? 'degraded' : 'healthy',
      profile: manager.configuration.get('profile'),
      uptimeMs: Date.now() - this.startedAt,
      registry: { generation: registry.generation, rules: registry.rules.length, frozen: registry.frozen },
      compilerCache: cache,
      workers,
      adapters,
      metrics,
      issues,
      checkedAt: new Date(this.lastSnapshotAt).toISOString(),
    };
  }
}

module.exports = { ValidatorHealth };
