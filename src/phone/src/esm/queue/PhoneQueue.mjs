
'use strict';

import { MessageResult, DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { PHONE_EVENTS } from '../events/PhoneEvents.mjs';

export class PhoneQueue {
  constructor(options = {}) { this.store = options.store; this.events = options.events; this.metrics = options.metrics; this.enabled = options.enabled === true; }
  async enqueue(message, options = {}) {
    const availableAt = options.availableAt || message.scheduleAt || Date.now();
    const job = await this.store.enqueue(message, { ...options, availableAt, priority: options.priority ?? message.priority });
    this.metrics?.increment?.('queued_total');
    this.metrics?.gauge?.('queue_depth', this.store.snapshot?.().jobs || 0);
    await this.events?.dispatch?.(PHONE_EVENTS.QUEUED, { message, job });
    return new MessageResult({ messageId: message.id, provider: null, providerMessageId: job.id, status: DELIVERY_STATUS.QUEUED, queued: true, accepted: false, raw: job, segments: message.segments, encoding: message.encoding, metadata: { jobId: job.id, availableAt } });
  }
  reserve(options) { return this.store.reserve(options); }
  ack(id, result) { return this.store.ack(id, result); }
  fail(job, error, options) { return this.store.fail(job, error, options); }
  cancel(id) { return this.store.cancel?.(id); }
  get(id) { return this.store.get?.(id); }
  snapshot() { return { enabled: this.enabled, store: this.store.snapshot?.() || null }; }
  close() { return this.store.close?.(); }
}

export default PhoneQueue;
