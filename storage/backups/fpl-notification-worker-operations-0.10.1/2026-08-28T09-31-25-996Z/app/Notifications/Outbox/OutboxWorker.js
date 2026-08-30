'use strict';

import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import RetryPolicy from './RetryPolicy.js';
import { NotificationLeaseLostError, NotificationPermanentDeliveryError } from '../Errors/NotificationErrors.js';
import { nowIso, safeError, sleep } from '../Support/canonical.js';

export class OutboxWorker {
  constructor(options = {}) {
    this.sources = options.sources;
    this.delivery = options.delivery;
    this.config = options.config || {};
    this.clock = options.clock || Date;
    this.owner = options.owner || `${hostname()}:${process.pid}:${randomUUID()}`;
    this.retryPolicy = options.retryPolicy || new RetryPolicy(this.config.retry || {});
    this.state = 'idle';
    this.controller = null;
    this.loopPromise = null;
    this.inflight = new Set();
    this.metrics = {
      claimed: 0, delivered: 0, ignored: 0, suppressed: 0,
      retried: 0, deadLettered: 0, failed: 0, leaseLost: 0, loops: 0,
    };
  }

  async start(options = {}) {
    if (this.state === 'running') return this;
    if (this.loopPromise) return this;
    this.state = 'running';
    this.controller = new AbortController();
    if (options.signal) options.signal.addEventListener('abort', () => this.controller.abort(options.signal.reason), { once: true });
    this.loopPromise = this.loop(this.controller.signal).finally(() => {
      this.loopPromise = null;
      this.state = this.state === 'failed' ? 'failed' : 'stopped';
    });
    return this;
  }

  async loop(signal) {
    try {
      while (!signal.aborted) {
        const result = await this.runOnce({ signal });
        if (!result.claimed) await sleep(this.config.pollMs || 500, signal);
      }
    } catch (error) {
      if (!signal.aborted) { this.state = 'failed'; throw error; }
    }
  }

  async runOnce(options = {}) {
    this.metrics.loops++;
    const sources = this.sources.all();
    if (!sources.length) return { claimed: 0, results: [] };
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
    const results = await mapLimit(claimed.slice(0, totalLimit), this.config.concurrency || 8, async (entry) => this.process(entry, options.signal));
    return { claimed: claimed.length, results };
  }

  async process({ source, message }, signal = null) {
    if (signal?.aborted) throw signal.reason;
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
      await source.delivered(message, result, { owner: this.owner, deliveredAt: nowIso(this.clock) });
      if (result.status === 'IGNORED') this.metrics.ignored++;
      else if (result.status === 'SUPPRESSED') this.metrics.suppressed++;
      else this.metrics.delivered++;
      return { message: message.id, status: result.status };
    } catch (error) {
      this.metrics.failed++;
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
      const nextAttemptAt = this.retryPolicy.nextAttemptAt(attempts, this.clock.now());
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
    return { batches, messages, metrics: { ...this.metrics } };
  }

  async stop(reason = 'notification-worker-stop') {
    if (this.state === 'stopped' || this.state === 'idle') return this;
    this.state = 'stopping';
    this.controller?.abort?.(Object.assign(new Error(reason), { code: 'NOTIFICATION_WORKER_STOP' }));
    try { await this.loopPromise; } catch {}
    await Promise.allSettled([...this.inflight]);
    this.state = 'stopped';
    return this;
  }

  async diagnostics() {
    const sources = [];
    for (const source of this.sources.all()) sources.push(await source.diagnostics());
    return {
      state: this.state,
      owner: this.owner,
      config: {
        pollMs: this.config.pollMs,
        batchSize: this.config.batchSize,
        concurrency: this.config.concurrency,
        leaseMs: this.config.leaseMs,
        heartbeatMs: this.config.heartbeatMs,
      },
      metrics: { ...this.metrics },
      sources,
    };
  }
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
