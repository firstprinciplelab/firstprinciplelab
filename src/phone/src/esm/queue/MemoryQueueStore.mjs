
'use strict';

import { EventEmitter } from 'node:events';
import { QueueFullError } from '../errors/PhoneError.mjs';
import { createId, safeClone } from '../support/utilities.mjs';

export class MemoryQueueStore {
  constructor(options = {}) {
    this.maxJobs = Math.max(1, Number(options.maxJobs || 100_000));
    this.jobs = new Map();
    this.events = new EventEmitter();
    this.closed = false;
  }

  async enqueue(message, options = {}) {
    if (this.closed) throw new QueueFullError('Phone queue store is closed');
    if (this.jobs.size >= this.maxJobs) throw new QueueFullError();
    const now = Date.now();
    const availableAt = options.availableAt ? new Date(options.availableAt).getTime() : now;
    const job = {
      id: options.id || createId('phone_job'),
      message: typeof message.toJSON === 'function' ? message.toJSON() : safeClone(message),
      status: 'pending', priority: Number(options.priority ?? message.priority ?? 0),
      availableAt: Number.isFinite(availableAt) ? availableAt : now,
      attempts: 0, maxAttempts: Math.max(1, Number(options.maxAttempts || 5)),
      leaseUntil: 0, workerId: null, lastError: null, result: null,
      createdAt: now, updatedAt: now, completedAt: null,
    };
    this.jobs.set(job.id, job);
    this.events.emit('available');
    return safeClone(job);
  }

  async reserve(options = {}) {
    const now = Date.now();
    const limit = Math.max(1, Number(options.limit || 1));
    const leaseMs = Math.max(1000, Number(options.leaseMs || 30_000));
    const candidates = Array.from(this.jobs.values())
      .filter((job) => (job.status === 'pending' && job.availableAt <= now) || (job.status === 'reserved' && job.leaseUntil <= now))
      .sort((a, b) => b.priority - a.priority || a.availableAt - b.availableAt || a.createdAt - b.createdAt)
      .slice(0, limit);
    for (const job of candidates) {
      job.status = 'reserved'; job.workerId = options.workerId || null; job.leaseUntil = now + leaseMs; job.updatedAt = now; job.attempts += 1;
    }
    return safeClone(candidates);
  }

  async ack(id, result = null) {
    const job = this.jobs.get(String(id));
    if (!job) return false;
    Object.assign(job, { status: 'completed', result: safeClone(result), completedAt: Date.now(), updatedAt: Date.now(), leaseUntil: 0, workerId: null });
    return true;
  }

  async fail(id, error, options = {}) {
    const jobId = typeof id === 'object' ? id.id : id;
    const job = this.jobs.get(String(jobId));
    if (!job) return null;
    job.lastError = { name: error?.name, code: error?.code, message: error?.message || String(error), at: Date.now() };
    job.updatedAt = Date.now(); job.leaseUntil = 0; job.workerId = null;
    const maxAttempts = Number(options.maxAttempts || job.maxAttempts);
    if (job.attempts >= maxAttempts || options.deadLetter === true) {
      job.status = 'failed'; job.completedAt = Date.now();
    } else {
      job.status = 'pending'; job.availableAt = Number(options.retryAt || Date.now()); this.events.emit('available');
    }
    return safeClone(job);
  }

  async release(id, options = {}) {
    const job = this.jobs.get(String(id));
    if (!job) return false;
    job.status = 'pending'; job.availableAt = Number(options.availableAt || Date.now()); job.leaseUntil = 0; job.workerId = null; job.updatedAt = Date.now(); this.events.emit('available');
    return true;
  }
  async cancel(id) { const job = this.jobs.get(String(id)); if (!job || ['completed', 'failed'].includes(job.status)) return false; job.status = 'cancelled'; job.completedAt = Date.now(); job.updatedAt = Date.now(); return true; }
  async get(id) { const job = this.jobs.get(String(id)); return job ? safeClone(job) : null; }
  async list(options = {}) { let values = Array.from(this.jobs.values()); if (options.status) values = values.filter((job) => job.status === options.status); return safeClone(values.slice(0, Number(options.limit || 1000))); }
  async purge(options = {}) { const before = Number(options.before || Date.now()); let count = 0; for (const [id, job] of this.jobs) if (['completed', 'failed', 'cancelled'].includes(job.status) && (job.completedAt || job.updatedAt) <= before) { this.jobs.delete(id); count += 1; } return count; }
  async wait(timeoutMs = 1000, signal = null) {
    if (signal?.aborted) return false;
    return new Promise((resolve) => {
      let timer;
      const done = (value) => { cleanup(); resolve(value); };
      const onAvailable = () => done(true); const onAbort = () => done(false);
      const cleanup = () => { if (timer) clearTimeout(timer); this.events.off('available', onAvailable); signal?.removeEventListener?.('abort', onAbort); };
      this.events.once('available', onAvailable); signal?.addEventListener?.('abort', onAbort, { once: true });
      timer = setTimeout(() => done(false), timeoutMs); timer.unref?.();
    });
  }
  snapshot() {
    const statuses = {};
    for (const job of this.jobs.values()) statuses[job.status] = (statuses[job.status] || 0) + 1;
    return { type: 'memory', jobs: this.jobs.size, maxJobs: this.maxJobs, statuses };
  }
  async close() { this.closed = true; this.events.removeAllListeners(); }
}

export default MemoryQueueStore;
