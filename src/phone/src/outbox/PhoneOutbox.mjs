'use strict';

import { MemoryOutboxStore } from './MemoryOutboxStore.mjs';
import { PhoneJob } from '../queue/PhoneJob.mjs';

export class PhoneOutbox {
  constructor(options = {}) { this.store = options.store || new MemoryOutboxStore(options); this.publisher = options.publisher || null; }
  async add(event, payload, options = {}) { return this.store.enqueue(new PhoneJob({ type: event, payload, availableAt: options.availableAt || Date.now(), priority: options.priority || 0, maxAttempts: options.maxAttempts || 10 })); }
  async flush(options = {}) {
    if (typeof this.publisher !== 'function') throw new TypeError('Phone outbox publisher is not configured');
    const jobs = await this.store.claim({ count: options.count || 100, workerId: options.workerId || `outbox-${process.pid}` });
    for (const job of jobs) { try { await this.publisher(job.type, job.payload, { job }); await this.store.ack(job.id); } catch (error) { await this.store.fail(job.id, error); } }
    return jobs.length;
  }
  stats() { return this.store.stats?.() || {}; }
}
export default PhoneOutbox;
