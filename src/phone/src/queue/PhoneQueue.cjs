"use strict";

const { MessageResult } = require('../message/MessageResult.cjs');

class PhoneQueue {
  constructor(store, dependencies = {}) {
    this.store = store;
    this.metrics = dependencies.metrics || null;
    this.events = dependencies.events || null;
  }

  async enqueue(message, options = {}) {
    const payload = typeof message.toJSON === 'function' ? message.toJSON() : message;
    const scheduledAt = Number(options.availableAt || message.scheduleTime || Date.now());
    const job = await this.store.enqueue(payload, {
      priority: options.priority ?? message.priority,
      availableAt: scheduledAt,
      maxAttempts: options.maxAttempts,
      tenantId: message.tenantId,
    });
    this.metrics?.recordQueued?.({ jobId: job.id, messageId: message.id });
    this.events?.emitIsolated?.('phone:message:queued', { message, job });
    return new MessageResult({
      ok: true,
      status: 'queued',
      queued: true,
      jobId: job.id,
      messageId: message.id,
      to: message.to,
      scheduledAt,
      segments: message.encoding?.segments || 0,
      encoding: message.encoding?.encoding || null,
      raw: job,
    });
  }

  async failed() { return this.store.failed?.() || []; }
  async retryFailed(id, options) { return this.store.retryFailed?.(id, options); }
  async size() { return this.store.size?.() || 0; }
  snapshot() { return this.store.snapshot?.() || null; }
  async close() { await this.store.close?.(); }
}

module.exports = { PhoneQueue };
