'use strict';

import { QueueOverflowError } from '../errors/index.mjs';
import { PhoneJob } from './PhoneJob.mjs';

export class MemoryQueueStore {
  constructor(options = {}) {
    this.maxJobs = Math.max(1, Number(options.maxJobs) || 100_000);
    this.leaseMs = Math.max(1000, Number(options.leaseMs) || 30_000);
    this.deadLetterLimit = Math.max(1, Number(options.deadLetterLimit) || 10_000);
    this.jobs = new Map(); this.dead = new Map(); this.closed = false;
  }
  async enqueue(data) {
    if (this.closed) throw new QueueOverflowError('Phone queue store is closed');
    if (this.jobs.size >= this.maxJobs) throw new QueueOverflowError();
    const job = data instanceof PhoneJob ? data : new PhoneJob(data);
    this.jobs.set(job.id, job);
    return new PhoneJob(job.toJSON());
  }
  _reclaim(now) {
    for (const job of this.jobs.values()) if (job.status === 'processing' && job.leaseUntil && job.leaseUntil.getTime() <= now) { job.status = 'pending'; job.workerId = null; job.leaseUntil = null; job.updatedAt = new Date(now); }
  }
  async claim(options = {}) {
    const now = Number(options.now || Date.now()); this._reclaim(now);
    const count = Math.max(1, Number(options.count) || 1); const workerId = options.workerId || `worker-${process.pid}`;
    const due = Array.from(this.jobs.values()).filter((job) => job.status === 'pending' && job.availableAt.getTime() <= now)
      .sort((a, b) => b.priority - a.priority || a.availableAt - b.availableAt || a.createdAt - b.createdAt).slice(0, count);
    for (const job of due) { job.status = 'processing'; job.workerId = workerId; job.leaseUntil = new Date(now + (options.leaseMs || this.leaseMs)); job.updatedAt = new Date(now); }
    return due.map((job) => new PhoneJob(job.toJSON()));
  }
  async ack(id) { return this.jobs.delete(String(id)); }
  async release(id, options = {}) { const job = this.jobs.get(String(id)); if (!job) return false; job.status = 'pending'; job.workerId = null; job.leaseUntil = null; job.availableAt = new Date(options.availableAt || Date.now()); job.updatedAt = new Date(); return true; }
  async fail(id, error, options = {}) {
    const job = this.jobs.get(String(id)); if (!job) return null;
    job.attempts += 1; job.lastError = { message: error?.message || String(error), code: error?.code || null, at: new Date() }; job.updatedAt = new Date(); job.workerId = null; job.leaseUntil = null;
    if (job.attempts >= job.maxAttempts || options.deadLetter === true) {
      job.status = 'dead'; this.jobs.delete(job.id);
      if (this.dead.size >= this.deadLetterLimit) this.dead.delete(this.dead.keys().next().value);
      this.dead.set(job.id, job);
      return { deadLettered: true, job: new PhoneJob(job.toJSON()) };
    }
    job.status = 'pending'; job.availableAt = new Date(options.availableAt || Date.now() + Math.min(60_000, 1000 * (2 ** Math.max(0, job.attempts - 1))));
    return { retry: true, job: new PhoneJob(job.toJSON()) };
  }
  async cancel(id) { const job = this.jobs.get(String(id)); if (!job) return false; job.status = 'cancelled'; this.jobs.delete(job.id); return true; }
  async get(id) { const job = this.jobs.get(String(id)) || this.dead.get(String(id)); return job ? new PhoneJob(job.toJSON()) : null; }
  async list(options = {}) { const source = options.dead ? this.dead : this.jobs; return Array.from(source.values()).filter((job) => !options.status || job.status === options.status).slice(0, options.limit || 100).map((job) => new PhoneJob(job.toJSON())); }
  async retryDead(id) { const job = this.dead.get(String(id)); if (!job) return false; this.dead.delete(job.id); job.status = 'pending'; job.attempts = 0; job.lastError = null; job.availableAt = new Date(); this.jobs.set(job.id, job); return true; }
  stats() { const counts = {}; for (const job of this.jobs.values()) counts[job.status] = (counts[job.status] || 0) + 1; return { ...counts, total: this.jobs.size, dead: this.dead.size, maxJobs: this.maxJobs }; }
  close() { this.closed = true; }
}
export default MemoryQueueStore;
