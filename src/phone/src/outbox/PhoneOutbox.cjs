"use strict";

const { createId, serializeForStore } = require('../support/utilities.cjs');
const { MemoryOutboxStore } = require('./MemoryOutboxStore.cjs');

class PhoneOutbox {
  constructor(storeOrOptions = {}, maybeOptions = {}) {
    const legacyStore = storeOrOptions && typeof storeOrOptions.enqueue === 'function' && typeof storeOrOptions.insert !== 'function';
    const options = legacyStore ? maybeOptions : storeOrOptions;
    this.legacyQueueStore = legacyStore ? storeOrOptions : null;
    this.enabled = options.enabled === true;
    this.store = options.store || (legacyStore ? null : new MemoryOutboxStore(options));
    this.queue = options.queue || null;
    this.events = options.events || null;
    this.metrics = options.metrics || null;
    this.leaseMs = Math.max(1000, Number(options.leaseMs || 60_000));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 10));
  }

  async record(message, options = {}) {
    if (!this.store) return this.add(message, options);
    const now = Date.now();
    const payload = typeof message?.toJSON === 'function' ? message.toJSON() : serializeForStore(message);
    const record = {
      id: String(options.id || createId('phone_outbox')),
      message: payload,
      status: 'pending',
      availableAt: Number(options.availableAt || payload.scheduleTime || payload.scheduleAt || now),
      attempts: 0,
      maxAttempts: Math.max(1, Number(options.maxAttempts || this.maxAttempts)),
      leaseUntil: 0,
      workerId: null,
      metadata: serializeForStore(options.metadata || {}),
      lastError: null,
      result: null,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
    const saved = await this.store.insert(record, options);
    this.metrics?.increment?.('outbox_records_total');
    this.events?.emitIsolated?.('phone:message:outboxed', { message, record: saved });
    return saved;
  }

  async flush(options = {}) {
    if (!this.store) throw new Error('Legacy outbox store does not support flush().');
    if (!this.queue || typeof this.queue.enqueue !== 'function') throw new Error('Phone outbox requires a queue with enqueue().');
    const records = await this.store.reserve({ limit: options.limit || 100, leaseMs: options.leaseMs || this.leaseMs, workerId: options.workerId });
    const output = [];
    for (const record of records) {
      try {
        const result = await this.queue.enqueue(record.message, { availableAt: record.availableAt, maxAttempts: record.maxAttempts, id: record.id });
        await this.store.published(record.id, result);
        output.push({ id: record.id, published: true, result });
      } catch (error) {
        await this.store.failed(record.id, error, {
          maxAttempts: record.maxAttempts,
          retryAt: Date.now() + Math.max(0, Number(options.retryDelayMs || 1000)),
        });
        output.push({ id: record.id, published: false, error });
      }
    }
    return output;
  }

  get(id) { return this.store?.get?.(id) || null; }
  list(options = {}) { return this.store?.list?.(options) || []; }

  // Existing compatibility API.
  async add(message, options = {}) {
    if (this.legacyQueueStore) {
      return this.legacyQueueStore.enqueue(typeof message?.toJSON === 'function' ? message.toJSON() : message, { ...options, availableAt: options.availableAt || Date.now() });
    }
    return this.record(message, options);
  }
  async claim(options = {}) {
    if (this.legacyQueueStore) return this.legacyQueueStore.claim(options);
    return this.store.reserve(options);
  }
  async complete(id, ownerOrResult) {
    if (this.legacyQueueStore) return this.legacyQueueStore.ack(id, ownerOrResult);
    return this.store.published(id, ownerOrResult);
  }
  async fail(id, error, options = {}) {
    if (this.legacyQueueStore) return this.legacyQueueStore.fail(id, error, options);
    return this.store.failed(id, error, options);
  }

  snapshot() {
    return { enabled: this.enabled, store: this.store?.snapshot?.() || this.legacyQueueStore?.snapshot?.() || null };
  }
  async close() { await this.store?.close?.(); }
}

module.exports = { PhoneOutbox };
