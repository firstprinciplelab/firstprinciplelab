"use strict";

const { QueueFullError } = require('../errors/index.cjs');
const { createId, serializeForStore } = require('../support/utilities.cjs');

class MemoryQueueStore {
  constructor(options = {}) {
    this.maxItems = Number(options.maxItems || 100_000);
    this.maxAttempts = Number(options.maxAttempts || 8);
    this.leaseMs = Number(options.leaseMs || 30_000);
    this.jobs = new Map();
    this.dead = new Map();
    this.closed = false;
  }

  async enqueue(payload, options = {}) {
    if (this.closed) throw new QueueFullError('Phone queue is closed.', { code: 'PHONE_QUEUE_CLOSED' });
    if (this.jobs.size >= this.maxItems) throw new QueueFullError();
    const now = Date.now();
    const job = {
      id: options.id || createId('phone_job'),
      payload: serializeForStore(payload),
      priority: Number(options.priority || 0),
      availableAt: Number(options.availableAt || now),
      createdAt: now,
      updatedAt: now,
      attempts: Number(options.attempts || 0),
      maxAttempts: Number(options.maxAttempts || this.maxAttempts),
      status: 'pending',
      leaseUntil: 0,
      leaseOwner: null,
      lastError: null,
      tenantId: options.tenantId || null,
    };
    this.jobs.set(job.id, job);
    return clone(job);
  }

  async claim(options = {}) {
    const now = Number(options.now || Date.now());
    const limit = Math.max(1, Number(options.limit || 1));
    const owner = options.owner || `worker:${process.pid}`;
    const leaseMs = Number(options.leaseMs || this.leaseMs);
    for (const job of this.jobs.values()) {
      if (job.status === 'processing' && job.leaseUntil <= now) {
        job.status = 'pending';
        job.leaseOwner = null;
        job.leaseUntil = 0;
      }
    }
    const ready = Array.from(this.jobs.values())
      .filter((job) => job.status === 'pending' && job.availableAt <= now)
      .sort((a, b) => b.priority - a.priority || a.availableAt - b.availableAt || a.createdAt - b.createdAt)
      .slice(0, limit);
    for (const job of ready) {
      job.status = 'processing';
      job.leaseOwner = owner;
      job.leaseUntil = now + leaseMs;
      job.updatedAt = now;
    }
    return ready.map(clone);
  }

  async ack(id, owner = null) {
    const job = this.jobs.get(String(id));
    if (!job || (owner && job.leaseOwner !== owner)) return false;
    this.jobs.delete(String(id));
    return true;
  }

  async fail(id, error, options = {}) {
    const job = this.jobs.get(String(id));
    if (!job) return null;
    job.attempts++;
    job.lastError = { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error), at: Date.now() };
    job.updatedAt = Date.now();
    job.leaseOwner = null;
    job.leaseUntil = 0;
    if (job.attempts >= job.maxAttempts || options.deadLetter === true) {
      job.status = 'failed';
      this.jobs.delete(job.id);
      this.dead.set(job.id, job);
      return { deadLettered: true, job: clone(job) };
    }
    const delayMs = Number(options.delayMs ?? Math.min(60_000, 500 * Math.pow(2, Math.max(0, job.attempts - 1))));
    job.status = 'pending';
    job.availableAt = Date.now() + delayMs;
    return { deadLettered: false, retryAt: job.availableAt, job: clone(job) };
  }

  async heartbeat(id, owner, leaseMs = this.leaseMs) {
    const job = this.jobs.get(String(id));
    if (!job || job.status !== 'processing' || job.leaseOwner !== owner) return false;
    job.leaseUntil = Date.now() + leaseMs;
    job.updatedAt = Date.now();
    return true;
  }

  async failed() { return Array.from(this.dead.values()).map(clone); }
  async retryFailed(id, options = {}) {
    const job = this.dead.get(String(id));
    if (!job) return null;
    this.dead.delete(job.id);
    job.status = 'pending';
    job.attempts = options.resetAttempts === false ? job.attempts : 0;
    job.availableAt = Number(options.availableAt || Date.now());
    job.updatedAt = Date.now();
    this.jobs.set(job.id, job);
    return clone(job);
  }
  async size() { return this.jobs.size; }
  snapshot() { return { type: 'memory', pending: Array.from(this.jobs.values()).filter((job) => job.status === 'pending').length, processing: Array.from(this.jobs.values()).filter((job) => job.status === 'processing').length, failed: this.dead.size, maxItems: this.maxItems }; }
  async close() { this.closed = true; }
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }
module.exports = { MemoryQueueStore };
