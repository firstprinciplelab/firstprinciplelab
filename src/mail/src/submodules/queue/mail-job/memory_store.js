"use strict";

const EventEmitter = require("events");

/**
 * MemoryStore — in-process durability (fast, O(1)/O(logN) via Queue’s heap).
 * API surface used by the queue; FSJournal provides persistence across restarts.
 */
class MemoryStore extends EventEmitter {
  constructor() {
    super();
    this._jobs = new Map(); // id -> job (latest view)
    this._seen = new Map(); // idempotency key -> expiresAt
  }
  async init() {
    return { pending: [], seen: [] };
  }
  async put(job) {
    this._jobs.set(job.id, JSON.parse(JSON.stringify(job)));
  }
  async update(job) {
    this._jobs.set(job.id, JSON.parse(JSON.stringify(job)));
  }
  async markDone(id /*, meta */) {
    const j = this._jobs.get(id);
    if (j) {
      j.state = "done";
      j.updatedAt = Date.now();
      this._jobs.set(id, j);
    }
  }
  async dead(job, reason) {
    const j = this._jobs.get(job.id) || job;
    j.state = "dead";
    j.reason = reason;
    j.updatedAt = Date.now();
    this._jobs.set(job.id, j);
  }

  async markSeen(key, expiresAt) {
    this._seen.set(String(key), Number(expiresAt) | 0);
  }

  async get(id) {
    const value = this._jobs.get(String(id));
    return value ? JSON.parse(JSON.stringify(value)) : null;
  }

  async list(options = {}) {
    let jobs = Array.from(this._jobs.values());
    const states = normalizeStates(options.state ?? options.states);
    if (states.size) jobs = jobs.filter((job) => states.has(String(job.state)));
    if (options.tenant != null) jobs = jobs.filter((job) => String(job.tenant) === String(options.tenant));
    if (options.before != null) jobs = jobs.filter((job) => Number(job.updatedAt || job.createdAt || 0) < Number(options.before));
    jobs.sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
    const offset = Math.max(0, Number(options.offset) || 0);
    const limit = Math.max(1, Math.min(10000, Number(options.limit) || 100));
    return { total: jobs.length, offset, limit, jobs: jobs.slice(offset, offset + limit).map((job) => JSON.parse(JSON.stringify(job))) };
  }

  async remove(id) {
    return { id: String(id), removed: this._jobs.delete(String(id)) };
  }

  async prune(options = {}) {
    const before = Number(options.before ?? Date.now());
    const states = normalizeStates(options.states ?? options.state ?? ['done', 'dead']);
    const limit = Math.max(1, Math.min(100000, Number(options.limit) || 10000));
    const removed = [];
    for (const [id, job] of this._jobs) {
      if (removed.length >= limit) break;
      if (states.size && !states.has(String(job.state))) continue;
      if (Number(job.updatedAt || job.createdAt || 0) >= before) continue;
      this._jobs.delete(id);
      removed.push(id);
    }
    return { ok: true, count: removed.length, removed };
  }

  async close() {}
}

function normalizeStates(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : String(value).split(',');
  return new Set(list.map((item) => String(item).trim()).filter(Boolean));
}

module.exports = MemoryStore;
