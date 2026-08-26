'use strict';

import { PhoneJob } from './PhoneJob.mjs';
import { MemoryQueueStore } from './MemoryQueueStore.mjs';

export class PhoneQueue {
  constructor(options = {}) { this.store = options.store || new MemoryQueueStore(options); this.events = options.events || null; this.metrics = options.metrics || null; this.defaultMaxAttempts = Math.max(1, Number(options.maxAttempts) || 5); }
  async enqueue(payload, options = {}) {
    const availableAt = options.availableAt || payload.scheduleTime || Date.now();
    const job = await this.store.enqueue(new PhoneJob({ type: options.type || 'phone:send', payload, priority: options.priority ?? payload.priority ?? 0, availableAt, maxAttempts: options.maxAttempts || this.defaultMaxAttempts }));
    this.metrics?.increment('queue_enqueued_total'); this.metrics?.gauge('queue_depth', this.store.stats?.().total || 0);
    this.events?.emit('phone:message:queued', { jobId: job.id, messageId: payload.id || null, availableAt: job.availableAt, tenantId: payload.tenantId || null });
    return job;
  }
  claim(options) { return this.store.claim(options); }
  ack(id) { return this.store.ack(id); }
  fail(id, error, options) { this.metrics?.increment('queue_failed_total'); return this.store.fail(id, error, options); }
  cancel(id) { return this.store.cancel(id); }
  get(id) { return this.store.get(id); }
  list(options) { return this.store.list(options); }
  retryDead(id) { return this.store.retryDead(id); }
  stats() { return this.store.stats?.() || {}; }
  close() { return this.store.close?.(); }
}
export default PhoneQueue;
