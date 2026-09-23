'use strict';

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import FILE_EVENTS from '../Events/FileEvents.js';
import { FileLeaseError } from '../Errors/FileErrors.js';
import LatencyHistogram from '../Operations/LatencyHistogram.js';

function retryDelay(attempt, config) {
  return Math.min(config.retryMaxMs, config.retryBaseMs * (2 ** Math.max(0, attempt - 1)));
}

export class FileProcessingWorker {
  constructor(options = {}) {
    this.repository = options.repository;
    this.lifecycle = options.lifecycle;
    this.handoffs = options.handoffs;
    this.retention = options.retention;
    this.health = options.health || null;
    this.failureInjector = options.failureInjector || null;
    this.config = options.config;
    this.owner = options.owner || `file-worker-${process.pid}-${randomUUID()}`;
    this.running = false;
    this.stopping = false;
    this.startedAt = null;
    this.inflight = 0;
    this.healthTimer = null;
    this.processingLatency = new LatencyHistogram();
    this.endToEndLatency = new LatencyHistogram();
    this.metrics = {
      claimed: 0,
      delivered: 0,
      retried: 0,
      deadLettered: 0,
      failed: 0,
      renewed: 0,
      leaseLost: 0,
      reclaimed: 0,
    };
  }

  async handle(record) {
    await this.failureInjector?.beforeHandle?.(record, this);
    if (record.event === FILE_EVENTS.PROCESS_VERSION) {
      return this.lifecycle.processVersion(record.payload.versionId);
    }
    if (record.event === FILE_EVENTS.HANDOFF_REQUESTED) {
      const handoff = await this.repository.getHandoff(record.payload.handoffId);
      return this.handoffs.build(handoff);
    }
    if (record.event === FILE_EVENTS.RETENTION_DUE) return true;
    return true;
  }

  async withLease(record, operation) {
    let stopped = false;
    let lost = false;
    let renewing = false;
    const interval = Math.max(
      10,
      Math.min(Number(this.config.heartbeatMs || 15_000), Math.floor(this.config.leaseMs / 2)),
    );
    const timer = setInterval(async () => {
      if (stopped || renewing) return;
      renewing = true;
      try {
        await this.repository.renewOutboxLease(
          record.id,
          this.owner,
          record.fence,
          this.config.leaseMs,
        );
        this.metrics.renewed += 1;
      } catch {
        lost = true;
        this.metrics.leaseLost += 1;
      } finally {
        renewing = false;
      }
    }, interval);
    timer.unref?.();
    try {
      const result = await operation();
      if (lost) throw new FileLeaseError();
      return result;
    } finally {
      stopped = true;
      clearInterval(timer);
    }
  }

  async processRecord(record) {
    const started = performance.now();
    this.inflight += 1;
    if (Number(record.fence || 0) > 1) this.metrics.reclaimed += 1;
    try {
      await this.withLease(record, () => this.handle(record));
      await this.repository.completeOutbox(record.id, this.owner, record.fence);
      this.metrics.delivered += 1;
      this.endToEndLatency.observe(
        Date.now() - Date.parse(record.createdAt || new Date().toISOString()),
      );
    } catch (error) {
      const attempts = Number(record.attempts || 0) + 1;
      this.metrics.failed += 1;
      if (error instanceof FileLeaseError) return;
      try {
        if (attempts >= this.config.maxAttempts || error?.retryable === false || error?.status === 422) {
          await this.repository.deadLetterOutbox(record.id, this.owner, record.fence, error);
          this.metrics.deadLettered += 1;
        } else {
          await this.repository.retryOutbox(
            record.id,
            this.owner,
            record.fence,
            error,
            new Date(Date.now() + retryDelay(attempts, this.config)),
          );
          this.metrics.retried += 1;
        }
      } catch (updateError) {
        if (updateError instanceof FileLeaseError) this.metrics.leaseLost += 1;
        else throw updateError;
      }
    } finally {
      this.processingLatency.observe(performance.now() - started);
      this.inflight -= 1;
      void this.persistHealth('RUNNING');
    }
  }

  async drainOnce() {
    const records = await this.repository.claimOutbox({
      owner: this.owner,
      limit: this.config.batchSize,
      leaseMs: this.config.leaseMs,
    });
    this.metrics.claimed += records.length;
    let cursor = 0;
    const count = Math.min(this.config.concurrency, records.length || 1);
    const workers = Array.from({ length: count }, async () => {
      while (cursor < records.length && !this.stopping) {
        const record = records[cursor++];
        await this.processRecord(record);
      }
    });
    await Promise.all(workers);
    return Object.freeze({ claimed: records.length, metrics: { ...this.metrics } });
  }

  async persistHealth(state = 'RUNNING') {
    try { await this.health?.record(this, state); } catch {}
  }

  async start() {
    if (this.running) return this;
    this.running = true;
    this.stopping = false;
    this.startedAt = this.startedAt || new Date().toISOString();
    await this.persistHealth('STARTING');
    this.healthTimer = setInterval(
      () => void this.persistHealth('RUNNING'),
      Math.max(1_000, Number(this.config.healthPersistMs || 10_000)),
    );
    this.healthTimer.unref?.();
    try {
      await this.persistHealth('RUNNING');
      while (!this.stopping) {
        const result = await this.drainOnce();
        if (!result.claimed) {
          await sleep(this.config.pollMs, undefined, { ref: false }).catch(() => {});
        }
      }
    } finally {
      this.running = false;
      clearInterval(this.healthTimer);
      this.healthTimer = null;
      await this.persistHealth('STOPPED');
    }
    return this;
  }

  stop() { this.stopping = true; return this; }
  async close(options = {}) {
    this.stop();
    const timeoutMs = Math.max(100, Number(options.timeoutMs || this.config.leaseMs || 60_000));
    const deadline = Date.now() + timeoutMs;
    while (this.running && Date.now() < deadline) await sleep(25);
    await this.persistHealth('STOPPED');
    return this;
  }
  snapshot() {
    return Object.freeze({
      owner: this.owner,
      running: this.running,
      stopping: this.stopping,
      startedAt: this.startedAt,
      inflight: this.inflight,
      config: {
        batchSize: this.config.batchSize,
        concurrency: this.config.concurrency,
        leaseMs: this.config.leaseMs,
        heartbeatMs: this.config.heartbeatMs,
        healthPersistMs: this.config.healthPersistMs,
      },
      metrics: {
        ...this.metrics,
        processingLatency: this.processingLatency.snapshot(),
        endToEndLatency: this.endToEndLatency.snapshot(),
      },
    });
  }
}

export default FileProcessingWorker;
