'use strict';

import os from 'node:os';
import FileCapacityPolicy from './FileCapacityPolicy.js';

export class FileWorkerHealthService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.scanners = options.scanners;
    this.capacityPolicy = options.capacityPolicy || new FileCapacityPolicy(options.capacity || {});
    this.heartbeatTtlMs = Math.max(10_000, Number(options.heartbeatTtlMs || 90_000));
  }

  async record(worker, state = 'RUNNING') {
    const snapshot = worker.snapshot();
    const now = new Date();
    const record = {
      id: snapshot.owner,
      owner: snapshot.owner,
      hostname: os.hostname(),
      pid: process.pid,
      state,
      metrics: { ...snapshot.metrics, inflight: snapshot.inflight },
      config: snapshot.config,
      startedAt: snapshot.startedAt || null,
      stoppedAt: state === 'STOPPED' ? now.toISOString() : null,
      updatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + this.heartbeatTtlMs).toISOString(),
    };
    return this.repository.upsertWorkerHeartbeat(record);
  }

  async snapshot(options = {}) {
    const now = new Date(options.now || Date.now());
    const scannerHealthPromise = typeof this.scanners?.health === 'function'
      ? this.scanners.health().catch((error) => ({
        status: 'UNHEALTHY',
        error: String(error?.message || error),
      }))
      : Promise.resolve({ status: 'UNKNOWN', scanners: [] });

    const [workers, outbox, capacity, scannerHealth] = await Promise.all([
      this.repository.listWorkerHeartbeats({}),
      this.repository.outboxDiagnostics(now),
      this.store.capacity().catch((error) => ({
        available: false,
        status: 'UNAVAILABLE',
        error: String(error?.message || error),
      })),
      scannerHealthPromise,
    ]);

    const activeWorkers = workers.filter((worker) => (
      worker.state !== 'STOPPED'
      && Date.parse(worker.expiresAt || '') > now.getTime()
    ));
    const capacityStatus = this.capacityPolicy.evaluate(capacity);
    const issues = [];

    if (!activeWorkers.length) {
      issues.push({ code: 'FILE_WORKER_HEARTBEAT_MISSING', severity: 'critical' });
    }
    if (Number(outbox.expiredProcessing || 0) > 0) {
      issues.push({
        code: 'FILE_OUTBOX_STALLED_LEASES',
        severity: 'critical',
        count: Number(outbox.expiredProcessing || 0),
      });
    }
    if (Number(outbox.deadLetter || 0) > 0) {
      issues.push({
        code: 'FILE_OUTBOX_DEAD_LETTERS',
        severity: 'warning',
        count: Number(outbox.deadLetter || 0),
      });
    }
    if (capacityStatus.status !== 'HEALTHY') issues.push(...capacityStatus.issues);
    if (scannerHealth?.status === 'UNHEALTHY') {
      issues.push({ code: 'FILE_SCANNER_UNHEALTHY', severity: 'critical' });
    } else if (scannerHealth?.status === 'DEGRADED') {
      issues.push({ code: 'FILE_SCANNER_DEGRADED', severity: 'warning' });
    }

    const critical = issues.some((issue) => issue.severity === 'critical');
    const warning = issues.some((issue) => issue.severity === 'warning');

    return Object.freeze({
      status: critical ? 'UNHEALTHY' : warning ? 'DEGRADED' : 'HEALTHY',
      workers: Object.freeze(workers),
      activeWorkers: Object.freeze(activeWorkers),
      outbox,
      capacity: capacityStatus,
      scanners: scannerHealth,
      issues: Object.freeze(issues),
      observedAt: now.toISOString(),
    });
  }
}

export default FileWorkerHealthService;
