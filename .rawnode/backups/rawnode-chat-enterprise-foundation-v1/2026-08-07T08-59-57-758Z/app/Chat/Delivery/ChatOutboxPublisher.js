'use strict';

import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import ChatOutbox from '#models/ChatOutbox.js';
import { CHAT_DELIVERY_STATE } from './ChatDeliveryState.js';
import { boundedInteger, cloneSafe, safeError, safeLog } from '../Support/safe.js';

export default class ChatOutboxPublisher {
  constructor(options = {}) {
    this.ws = options.ws || null;
    this.delivery = options.delivery || null;
    this.metrics = options.metrics || null;
    this.logger = options.logger || console;
    this.enabled = options.enabled === true;
    this.required = options.required === true;
    this.intervalMs = boundedInteger(options.intervalMs, 1_000, 100, 60_000);
    this.batchSize = boundedInteger(options.batchSize, 100, 1, 1_000);
    this.leaseMs = boundedInteger(options.leaseMs, 15_000, 1_000, 300_000);
    this.maximumAttempts = boundedInteger(options.maximumAttempts, 8, 1, 100);
    this.nodeId = String(options.nodeId || `${hostname() || 'rawnode'}:${process.pid || 0}:${randomUUID().slice(0, 8)}`);
    this.timer = null;
    this.flushing = null;
    this.closed = false;
    this.stats = { flushes: 0, claimed: 0, delivered: 0, retried: 0, dead: 0, failures: 0 };
    this.lastError = null;
  }

  start() {
    if (!this.enabled || this.closed || this.timer) return this;
    this.timer = setInterval(() => void this.flush().catch((error) => this._record(error, 'interval')), this.intervalMs);
    this.timer.unref?.();
    void this.flush().catch((error) => this._record(error, 'initial'));
    return this;
  }

  async flush() {
    if (!this.enabled || this.closed) return { delivered: 0, failed: 0 };
    if (this.flushing) return await this.flushing;
    this.flushing = this._flush().finally(() => { this.flushing = null; });
    return await this.flushing;
  }

  async _flush() {
    this.stats.flushes++;
    const now = new Date();
    const records = await ChatOutbox.query()
      .where({
        status: { $in: [CHAT_DELIVERY_STATE.PENDING, CHAT_DELIVERY_STATE.PROCESSING] },
        available_at: { $lte: now },
        $or: [{ lock_expires_at: null }, { lock_expires_at: { $lte: now } }, { lock_expires_at: { $exists: false } }],
      })
      .orderBy('created_at', 'asc')
      .limit(this.batchSize)
      .get();
    let delivered = 0;
    let failed = 0;
    for (const record of records) {
      const id = record?.get?.('id') || record?.id;
      const claimed = await this._claim(id);
      if (!claimed) continue;
      this.stats.claimed++;
      try {
        await this._publish(claimed);
        await this.delivery?.markDelivered?.(id, { publisher: this.nodeId, replayed: true });
        this.metrics?.increment?.('outboxReplayed');
        this.stats.delivered++;
        delivered++;
      } catch (error) {
        failed++;
        await this._fail(claimed, error);
      }
    }
    return { delivered, failed };
  }

  async _claim(id) {
    const now = new Date();
    return await ChatOutbox.findOneAndUpdate(
      {
        id,
        status: { $in: [CHAT_DELIVERY_STATE.PENDING, CHAT_DELIVERY_STATE.PROCESSING] },
        $or: [{ lock_expires_at: null }, { lock_expires_at: { $lte: now } }, { lock_expires_at: { $exists: false } }],
      },
      {
        $set: {
          status: CHAT_DELIVERY_STATE.PROCESSING,
          locked_by: this.nodeId,
          lock_expires_at: new Date(now.getTime() + this.leaseMs),
          updated_at: now,
        },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' },
    );
  }

  async _publish(record) {
    const namespaceName = record?.namespace || record?.get?.('namespace') || '/chat';
    const room = record?.room_slug || record?.get?.('room_slug');
    const event = record?.event || record?.get?.('event');
    const payload = record?.payload || record?.get?.('payload');
    const namespace = this.ws?.of?.(namespaceName);
    if (!namespace || typeof namespace.to !== 'function') {
      const error = new Error('The Chat WebSocket runtime is unavailable to the outbox publisher.');
      error.code = 'CHAT_OUTBOX_RUNTIME_UNAVAILABLE';
      throw error;
    }
    namespace.to(room).emit(event, cloneSafe(payload));
  }

  async _fail(record, error) {
    const id = record?.id || record?.get?.('id');
    const attempts = Number(record?.attempts || record?.get?.('attempts') || 1);
    const terminal = attempts >= this.maximumAttempts;
    const now = new Date();
    const delay = Math.min(60_000, 500 * (2 ** Math.max(0, attempts - 1)));
    await ChatOutbox.updateOne(
      { id },
      { $set: {
        status: terminal ? CHAT_DELIVERY_STATE.DEAD : CHAT_DELIVERY_STATE.PENDING,
        available_at: terminal ? now : new Date(now.getTime() + delay),
        locked_by: null,
        lock_expires_at: null,
        last_error: safeError(error),
        updated_at: now,
      } },
    );
    if (terminal) this.stats.dead++; else this.stats.retried++;
    this.metrics?.increment?.('outboxFailures');
    this._record(error, terminal ? 'dead' : 'retry');
  }

  _record(error, phase) {
    this.stats.failures++;
    this.lastError = { ...safeError(error), phase };
    safeLog(this.logger, this.required ? 'error' : 'warn', '[ChatOutboxPublisher] Delivery attempt failed.', this.lastError);
  }

  snapshot() {
    return Object.freeze({
      enabled: this.enabled, required: this.required, running: Boolean(this.timer),
      flushing: Boolean(this.flushing), nodeId: this.nodeId, stats: { ...this.stats },
      lastError: this.lastError, at: Date.now(),
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.timer = null;
    await this.flushing?.catch?.(() => {});
  }
}
