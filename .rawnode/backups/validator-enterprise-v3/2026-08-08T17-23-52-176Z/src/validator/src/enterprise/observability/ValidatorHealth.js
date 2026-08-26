'use strict';

class ValidatorHealth {
  constructor(manager) { this.manager = manager; }
  snapshot() {
    const manager = this.manager;
    const registry = manager.registry.snapshot();
    const workers = manager.workerPool?.snapshot?.() || null;
    const cache = manager.compilerCacheStats();
    return {
      ok: !workers || workers.failed === 0,
      status: !workers || workers.failed === 0 ? 'healthy' : 'degraded',
      registry: { generation: registry.generation, rules: registry.rules.length, frozen: registry.frozen },
      compilerCache: cache,
      workers,
      metrics: manager.metrics.snapshot(),
    };
  }
}

module.exports = { ValidatorHealth };
