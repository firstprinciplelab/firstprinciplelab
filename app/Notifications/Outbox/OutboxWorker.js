'use strict';

import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import RetryPolicy from './RetryPolicy.js';
import LatencyHistogram from '../Operations/LatencyHistogram.js';
import { NotificationLeaseLostError, NotificationPermanentDeliveryError } from '../Errors/NotificationErrors.js';
import { dateValue, nowIso, safeError, sleep } from '../Support/canonical.js';

export class OutboxWorker {
  constructor(options = {}) {
    this.sources = options.sources;
    this.delivery = options.delivery;
    this.config = options.config || {};
    this.clock = options.clock || Date;
    this.owner = options.owner || `${hostname()}:${process.pid}:${randomUUID()}`;
    this.retryPolicy = options.retryPolicy || new RetryPolicy(this.config.retry || {});
    this.healthRepository = options.healthRepository || options.repository || null;
    this.state = 'idle';
    this.controller = null;
    this.loopPromise = null;
    this.inflight = new Set();
    this.healthTimer = null;
    this.startedAt = null;
    this.stoppedAt = null;
    this.lastLoopAt = null;
    this.lastClaimedAt = null;
    this.lastDeliveredAt = null;
    this.lastErrorAt = null;
    this.lastError = null;
    const buckets = this.config.health?.latencyBucketsMs;
    this.processingLatency = new LatencyHistogram(buckets);
    this.endToEndLatency = new LatencyHistogram(buckets);
    this.metrics = {
      claimed: 0, delivered: 0, ignored: 0, suppressed: 0,
      retried: 0, deadLettered: 0, failed: 0, leaseLost: 0, loops: 0,
      heartbeatWrites: 0, heartbeatFailures: 0,
    };
  }

  async start(options = {}) {
    if (this.state === 'running') return this;
    if (this.loopPromise) return this;
    this.state = 'running';
    this.startedAt ||= nowIso(this.clock);
    this.stoppedAt = null;
    this.controller = new AbortController();
    if (options.signal) options.signal.addEventListener('abort', () => this.controller.abort(options.signal.reason), { once: true });
    await this.persistHeartbeat({ initial: true });
    this.startHealthHeartbeat();
    this.loopPromise = this.loop(this.controller.signal).finally(async () => {
      this.loopPromise = null;
      this.state = this.state === 'failed' ? 'failed' : 'stopped';
      await this.persistHeartbeat().catch(() => {});
    });
    return this;
  }

  startHealthHeartbeat() {
    if (this.config.health?.enabled === false || !this.healthRepository?.saveWorkerHeartbeat || this.healthTimer) return;
    const interval = Math.max(1_000, Number(this.config.health?.heartbeatPersistMs) || 10_000);
    this.healthTimer = setInterval(() => void this.persistHeartbeat(), interval);
    this.healthTimer.unref?.();
  }

  async loop(signal) {
    try {
      while (!signal.aborted) {
        const result = await this.runOnce({ signal });
        if (!result.claimed) await sleep(this.config.pollMs || 500, signal);
      }
    } catch (error) {
      if (!signal.aborted) {
        this.state = 'failed';
        this.lastErrorAt = nowIso(this.clock);
        this.lastError = safeError(error);
        await this.persistHeartbeat().catch(() => {});
        throw error;
      }
    }
  }

  async runOnce(options = {}) {
    this.metrics.loops++;
    this.lastLoopAt = nowIso(this.clock);
    const sources = this.sources.all();
    if (!sources.length) {
      await this.persistHeartbeat().catch(() => {});
      return { claimed: 0, results: [] };
    }
    const totalLimit = Math.max(1, Number(this.config.batchSize) || 50);
    const perSource = Math.max(1, Math.ceil(totalLimit / sources.length));
    const now = nowIso(this.clock);
    const claimed = [];
    for (const source of sources) {
      const messages = await source.claim({
        owner: this.owner,
        limit: perSource,
        now,
        leaseMs: this.config.leaseMs,
      });
      for (const message of messages) claimed.push({ source, message });
      if (claimed.length >= totalLimit) break;
    }
    this.metrics.claimed += claimed.length;
    if (claimed.length) this.lastClaimedAt = now;
    const results = await mapLimit(claimed.slice(0, totalLimit), this.config.concurrency || 8, async (entry) => {
      const operation = this.process(entry, options.signal);
      this.inflight.add(operation);
      try { return await operation; }
      finally { this.inflight.delete(operation); }
    });
    await this.persistHeartbeat().catch(() => {});
    return { claimed: claimed.length, results };
  }

  async process({ source, message }, signal = null) {
    if (signal?.aborted) throw signal.reason;
    const processingStarted = clockNow(this.clock);
    let heartbeat = null;
    if (Number(this.config.heartbeatMs) > 0) {
      heartbeat = setInterval(() => {
        void source.renew(message, {
          owner: this.owner,
          leaseMs: this.config.leaseMs,
          now: nowIso(this.clock),
        }).catch(() => { this.metrics.leaseLost++; });
      }, Number(this.config.heartbeatMs));
      heartbeat.unref?.();
    }

    try {
      const result = await this.delivery.handle(message);
      const deliveredAt = nowIso(this.clock);
      await source.delivered(message, result, { owner: this.owner, deliveredAt });
      if (result.status === 'IGNORED') this.metrics.ignored++;
      else if (result.status === 'SUPPRESSED') this.metrics.suppressed++;
      else this.metrics.delivered++;
      this.lastDeliveredAt = deliveredAt;
      this.observeLatency(message, processingStarted, clockNow(this.clock));
      return { message: message.id, status: result.status };
    } catch (error) {
      this.metrics.failed++;
      this.lastErrorAt = nowIso(this.clock);
      this.lastError = safeError(error);
      this.processingLatency.observe(clockNow(this.clock) - processingStarted);
      if (error instanceof NotificationLeaseLostError) {
        this.metrics.leaseLost++;
        return { message: message.id, status: 'LEASE_LOST', error: safeError(error) };
      }
      const attempts = message.attempts + 1;
      const permanent = error instanceof NotificationPermanentDeliveryError || error?.retryable === false;
      if (permanent || this.retryPolicy.exhausted(attempts)) {
        await source.deadLetter(message, safeError(error), {
          owner: this.owner,
          attempts,
          deadLetteredAt: nowIso(this.clock),
        });
        this.metrics.deadLettered++;
        return { message: message.id, status: 'DEAD_LETTER', attempts, error: safeError(error) };
      }
      const nextAttemptAt = this.retryPolicy.nextAttemptAt(attempts, clockNow(this.clock));
      await source.retry(message, safeError(error), {
        owner: this.owner,
        attempts,
        nextAttemptAt,
        updatedAt: nowIso(this.clock),
      });
      this.metrics.retried++;
      return { message: message.id, status: 'RETRY', attempts, nextAttemptAt, error: safeError(error) };
    } finally {
      if (heartbeat) clearInterval(heartbeat);
    }
  }

  observeLatency(message, startedAt, finishedAt) {
    this.processingLatency.observe(finishedAt - startedAt);
    const created = dateValue(message.createdAt, NaN);
    if (Number.isFinite(created)) this.endToEndLatency.observe(Math.max(0, finishedAt - created));
  }

  async drain(options = {}) {
    const maxBatches = Math.max(1, Number(options.maxBatches) || 1_000);
    let batches = 0;
    let messages = 0;
    while (batches < maxBatches) {
      const result = await this.runOnce(options);
      batches++;
      messages += result.claimed;
      if (!result.claimed) break;
    }
    return { batches, messages, metrics: this.metricsSnapshot() };
  }

  async stop(reason = 'notification-worker-stop') {
    if (this.state === 'stopped' || this.state === 'idle') return this;
    this.state = 'stopping';
    if (this.healthTimer) clearInterval(this.healthTimer);
    this.healthTimer = null;
    this.controller?.abort?.(Object.assign(new Error(reason), { code: 'NOTIFICATION_WORKER_STOP' }));
    try { await this.loopPromise; } catch {}
    await Promise.allSettled([...this.inflight]);
    this.state = 'stopped';
    this.stoppedAt = nowIso(this.clock);
    await this.persistHeartbeat().catch(() => {});
    return this;
  }

  metricsSnapshot() {
    return {
      ...this.metrics,
      processingLatency: this.processingLatency.snapshot(),
      endToEndLatency: this.endToEndLatency.snapshot(),
    };
  }

  heartbeatRecord() {
    const now = clockNow(this.clock);
    const running = this.state === 'running' || this.state === 'stopping';
    const ttl = running
      ? Math.max(10_000, Number(this.config.health?.ttlMs) || 90_000)
      : Math.max(60_000, Number(this.config.health?.stoppedTtlMs) || 24 * 60 * 60_000);
    return {
      id: `notification-worker:${this.owner}`,
      owner: this.owner,
      state: this.state,
      host: hostname(),
      pid: process.pid,
      startedAt: this.startedAt,
      stoppedAt: this.stoppedAt,
      heartbeatAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttl).toISOString(),
      lastLoopAt: this.lastLoopAt,
      lastClaimedAt: this.lastClaimedAt,
      lastDeliveredAt: this.lastDeliveredAt,
      lastErrorAt: this.lastErrorAt,
      lastError: this.lastError,
      metrics: this.metricsSnapshot(),
      config: {
        pollMs: this.config.pollMs,
        batchSize: this.config.batchSize,
        concurrency: this.config.concurrency,
        leaseMs: this.config.leaseMs,
        heartbeatMs: this.config.heartbeatMs,
      },
    };
  }

  async persistHeartbeat(options = {}) {
    if (this.config.health?.enabled === false || !this.healthRepository?.saveWorkerHeartbeat) return null;
    try {
      const result = await this.healthRepository.saveWorkerHeartbeat(this.heartbeatRecord());
      this.metrics.heartbeatWrites++;
      return result;
    } catch (error) {
      this.metrics.heartbeatFailures++;
      this.lastErrorAt = nowIso(this.clock);
      this.lastError = safeError(error);
      if (options.initial === true && this.config.health?.required === true) throw error;
      return null;
    }
  }

  async diagnostics() {
    const sources = [];
    for (const source of this.sources.all()) sources.push(await source.diagnostics());
    return {
      state: this.state,
      owner: this.owner,
      startedAt: this.startedAt,
      stoppedAt: this.stoppedAt,
      lastLoopAt: this.lastLoopAt,
      lastClaimedAt: this.lastClaimedAt,
      lastDeliveredAt: this.lastDeliveredAt,
      lastErrorAt: this.lastErrorAt,
      lastError: this.lastError,
      config: {
        pollMs: this.config.pollMs,
        batchSize: this.config.batchSize,
        concurrency: this.config.concurrency,
        leaseMs: this.config.leaseMs,
        heartbeatMs: this.config.heartbeatMs,
        health: this.config.health || {},
      },
      metrics: this.metricsSnapshot(),
      sources,
    };
  }
}

function clockNow(clock) {
  return typeof clock?.now === 'function' ? Number(clock.now()) : Date.now();
}

async function mapLimit(items, limit, operation) {
  const output = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, Number(limit) || 1), items.length || 1) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await operation(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

export default OutboxWorker;
