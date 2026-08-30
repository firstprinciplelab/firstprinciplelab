'use strict';

import LatencyHistogram from './LatencyHistogram.js';
import OutboxHealthPolicy from './OutboxHealthPolicy.js';
import { deepFreeze, nowIso } from '../Support/canonical.js';

export class WorkerHealthService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.sources = options.sources;
    this.worker = options.worker || null;
    this.clock = options.clock || Date;
    this.config = options.config || {};
    this.policy = options.policy || new OutboxHealthPolicy(this.config.alerts || {});
  }

  async snapshot() {
    const now = typeof this.clock?.now === 'function' ? this.clock.now() : Date.now();
    const [workers, sources] = await Promise.all([
      this.repository.listWorkerHeartbeats({ limit: 1_000 }),
      Promise.all(this.sources.all().map((source) => source.diagnostics())),
    ]);
    const health = this.policy.evaluate({ workers, sources, now });
    const processing = LatencyHistogram.merge(workers.map((worker) => worker.metrics?.processingLatency));
    const endToEnd = LatencyHistogram.merge(workers.map((worker) => worker.metrics?.endToEndLatency));
    return deepFreeze({
      checkedAt: nowIso(this.clock),
      ...health,
      workers: workers.map(safeWorker),
      sources: sources.map(safeSource),
      latency: { processing, endToEnd },
      localWorker: this.worker ? await this.worker.diagnostics() : null,
    });
  }
}

function safeWorker(worker) {
  return deepFreeze({
    owner: worker.owner,
    state: worker.state,
    host: worker.host || null,
    pid: worker.pid || null,
    startedAt: worker.startedAt || null,
    heartbeatAt: worker.heartbeatAt || null,
    stoppedAt: worker.stoppedAt || null,
    expiresAt: worker.expiresAt || null,
    metrics: worker.metrics || {},
  });
}
function safeSource(source) {
  return deepFreeze({
    id: source.id,
    type: source.type,
    driver: source.driver,
    total: Number(source.total || 0),
    states: source.states || {},
    due: Number(source.due || 0),
    expiredLeases: Number(source.expiredLeases || 0),
    oldestPendingAt: source.oldestPendingAt || null,
    oldestPendingAgeMs: Number(source.oldestPendingAgeMs || 0),
    oldestDeadLetterAt: source.oldestDeadLetterAt || null,
    oldestDeadLetterAgeMs: Number(source.oldestDeadLetterAgeMs || 0),
  });
}

export default WorkerHealthService;
