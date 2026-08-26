'use strict';

export class EditorOutboxWorker {
  constructor(options = {}) {
    this.outbox = options.outbox || null;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.config = options.config || {};
    this.running = false;
    this.timer = null;
    this.inflight = false;
  }

  start() {
    if (this.running || !this.outbox) return this;
    this.running = true;
    this._schedule(0);
    return this;
  }

  _schedule(delay = this.config.pollIntervalMs || 1_000) {
    if (!this.running) return;
    this.timer = setTimeout(() => this.drain().finally(() => this._schedule()), Math.max(0, Number(delay) || 0));
    this.timer.unref?.();
  }

  async drain() {
    if (this.inflight || !this.running) return { processed: 0 };
    this.inflight = true;
    let processed = 0;
    try {
      const events = await this.outbox.pending({ limit: this.config.batchSize || 100 });
      for (const entry of events) {
        try {
          const payload = { ...entry.payload, outboxId: entry.id };
          if (typeof this.events?.dispatchAsync === 'function') await this.events.dispatchAsync(entry.event, payload);
          else if (typeof this.events?.dispatch === 'function') this.events.dispatch(entry.event, payload);
          else this.events?.emit?.(entry.event, payload);
          await this.outbox.markPublished(entry.id);
          processed++;
        } catch (error) {
          await this.outbox.markFailed(entry.id, error, {
            attempts: Number(entry.attempts || 0) + 1,
            maxAttempts: this.config.maxAttempts || 10,
          });
          this.logger?.warn?.('[editor.outbox] dispatch failed', { id: entry.id, event: entry.event, error: error?.message });
        }
      }
      return { processed };
    } finally {
      this.inflight = false;
    }
  }

  async close() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.inflight) await new Promise((resolve) => setImmediate(resolve));
  }
}
