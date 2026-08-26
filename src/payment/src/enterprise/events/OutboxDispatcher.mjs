'use strict';

import { createId } from '../support/stable.mjs';

/** Durable outbox drain with bounded batches and exponential retry metadata. */
export class OutboxDispatcher {
  constructor(options = {}) {
    this.outbox = options.outbox;
    this.events = options.events;
    this.logger = options.logger || null;
    this.batchSize = Math.max(1, Number(options.batchSize || 100));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 10));
    this.baseDelayMs = Math.max(10, Number(options.baseDelayMs || 1_000));
    this.maxDelayMs = Math.max(this.baseDelayMs, Number(options.maxDelayMs || 5 * 60_000));
    this.intervalMs = Math.max(100, Number(options.intervalMs || 5_000));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || options.dispatchLeaseMs || 60_000));
    this.owner = options.owner || createId('outbox_worker');
    this.timer = null;
    this.running = false;
    this.closed = false;
    this.stats = { batches: 0, published: 0, failed: 0, dead: 0 };
  }

  async flush(limit = this.batchSize) {
    if (!this.outbox || !this.events) return [];
    const now = Date.now();
    const records = typeof this.outbox.claimPending === 'function'
      ? await this.outbox.claimPending(limit, { owner: this.owner, leaseMs: this.leaseMs, now })
      : (await this.outbox.pending(limit)).filter((record) => {
          const next = record.nextAttemptAt ? Date.parse(record.nextAttemptAt) : 0;
          return !next || next <= now;
        });
    const results = [];
    this.stats.batches++;
    for (const record of records) {
      try {
        const envelope = record.payload?.name ? record.payload : null;
        await this.events.publish(record.event || record.name || envelope?.name, envelope?.payload ?? record.payload, {
          eventId: record.id,
          operationId: record.operationId,
          tenantId: record.tenantId,
          provider: record.provider,
          occurredAt: envelope?.occurredAt,
          skipOutbox: true,
        });
        const sent = await this.outbox.markSent(record.id, this.owner);
        if (!sent) throw new Error('Payment outbox dispatch lease was lost before acknowledgement.');
        this.stats.published++;
        results.push({ id: record.id, published: true });
      } catch (error) {
        const attempts = Number(record.attempts || 0) + 1;
        const dead = attempts >= this.maxAttempts;
        const delayMs = Math.min(this.maxDelayMs, this.baseDelayMs * (2 ** Math.max(0, attempts - 1)));
        await this.outbox.markFailed(record.id, error, {
          owner: this.owner,
          dead,
          nextAttemptAt: dead ? null : new Date(Date.now() + delayMs).toISOString(),
        });
        if (dead) this.stats.dead++;
        else this.stats.failed++;
        this.logger?.error?.('Payment outbox delivery failed.', {
          id: record.id,
          attempts,
          dead,
          error: error?.message || String(error),
        });
        results.push({ id: record.id, published: false, dead, error: error?.message || String(error) });
      }
    }
    return results;
  }

  start() {
    if (this.timer || this.closed) return this;
    const tick = async () => {
      if (this.running || this.closed) return;
      this.running = true;
      try { await this.flush(); }
      catch (error) { this.logger?.error?.('Payment outbox batch failed.', { error: error?.message || String(error) }); }
      finally { this.running = false; }
    };
    this.timer = setInterval(tick, this.intervalMs);
    this.timer.unref?.();
    return this;
  }

  async close(options = {}) {
    this.closed = true;
    clearInterval(this.timer);
    this.timer = null;
    if (options.flush !== false) await this.flush(options.limit || this.batchSize);
  }

  snapshot() { return { running: this.running, closed: this.closed, intervalMs: this.intervalMs, leaseMs: this.leaseMs, owner: this.owner, stats: { ...this.stats } }; }
}

export default OutboxDispatcher;
