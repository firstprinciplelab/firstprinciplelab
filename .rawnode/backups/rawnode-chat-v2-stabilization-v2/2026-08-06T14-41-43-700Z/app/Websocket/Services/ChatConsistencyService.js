'use strict';

/**
 * Bounded, single-process repair queue for derived room metadata.
 *
 * Message persistence remains authoritative. If the follow-up room metadata
 * update fails after a message is committed, this service recalculates the
 * room's message_count and last_activity_at without retrying the message write.
 */
export default class ChatConsistencyService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.metrics = options.metrics || null;
    this.logger = options.logger || console;
    this.enabled = options.enabled !== false;
    this.maximumPendingRooms = Math.max(1, Number(options.maximumPendingRooms) || 512);
    this.flushDelayMs = Math.max(10, Number(options.flushDelayMs) || 250);
    this.concurrency = Math.max(1, Number(options.concurrency) || 4);
    this.maximumAttempts = Math.max(1, Number(options.maximumAttempts) || 5);
    this.pending = new Map();
    this.timer = null;
    this.flushing = null;
    this.closed = false;
    this.lastError = null;
  }

  schedule(room, options = {}) {
    if (!this.enabled || this.closed) return false;
    const slug = String(room || '').trim();
    if (!slug) return false;

    const current = this.pending.get(slug) || {
      room: slug,
      attempts: 0,
      reasons: new Set(),
      requestedAt: Date.now(),
      nextAttemptAt: Date.now(),
    };

    current.reasons.add(String(options.reason || 'room-metadata'));
    current.requestedAt = Math.min(current.requestedAt, Date.now());
    current.nextAttemptAt = Math.min(current.nextAttemptAt, Date.now());
    this.pending.set(slug, current);

    while (this.pending.size > this.maximumPendingRooms) {
      const oldest = this.pending.keys().next().value;
      this.pending.delete(oldest);
      this.metrics?.increment?.('roomMetadataRepairDropped');
    }

    this._scheduleFlush();
    return true;
  }

  async flush(options = {}) {
    if (!this.enabled || this.closed || this.pending.size === 0) {
      return { repaired: 0, failed: 0, pending: this.pending.size };
    }
    if (this.flushing) return await this.flushing;

    this.flushing = this._flush(options).finally(() => {
      this.flushing = null;
      if (!this.closed && this.pending.size > 0) this._scheduleFlush();
    });

    return await this.flushing;
  }

  snapshot() {
    return Object.freeze({
      enabled: this.enabled,
      closed: this.closed,
      pending: this.pending.size,
      flushing: Boolean(this.flushing),
      maximumPendingRooms: this.maximumPendingRooms,
      maximumAttempts: this.maximumAttempts,
      lastError: this.lastError ? { ...this.lastError } : null,
      at: Date.now(),
    });
  }

  async close() {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = null;
    await this.flush({ force: true }).catch(() => {});
    this.closed = true;
    this.pending.clear();
  }

  async _flush(options = {}) {
    clearTimeout(this.timer);
    this.timer = null;

    const now = Date.now();
    const records = Array.from(this.pending.values())
      .filter((record) => options.force === true || record.nextAttemptAt <= now)
      .slice(0, this.maximumPendingRooms);

    let repaired = 0;
    let failed = 0;
    let cursor = 0;

    const workers = Array.from({ length: Math.min(this.concurrency, records.length) }, async () => {
      while (cursor < records.length) {
        const record = records[cursor++];
        try {
          await this.repository.reconcileRoom(record.room);
          this.pending.delete(record.room);
          repaired++;
          this.metrics?.increment?.('roomMetadataRepairs');
        } catch (error) {
          failed++;
          record.attempts++;
          this.metrics?.increment?.('roomMetadataRepairFailures');
          this.lastError = {
            room: record.room,
            code: error?.code || null,
            message: error?.message || String(error),
            at: Date.now(),
          };

          if (record.attempts >= this.maximumAttempts) {
            this.pending.delete(record.room);
            this.logger?.error?.('[Chat] Room metadata repair exhausted.', {
              room: record.room,
              attempts: record.attempts,
              code: error?.code || null,
              message: error?.message || String(error),
            });
          } else {
            record.nextAttemptAt = Date.now() + Math.min(30_000, 500 * (2 ** (record.attempts - 1)));
            this.pending.set(record.room, record);
          }
        }
      }
    });

    await Promise.all(workers);
    return { repaired, failed, pending: this.pending.size };
  }

  _scheduleFlush() {
    if (this.timer || this.closed) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch((error) => {
        this.lastError = {
          code: error?.code || null,
          message: error?.message || String(error),
          at: Date.now(),
        };
      });
    }, this.flushDelayMs);
    this.timer.unref?.();
  }
}
