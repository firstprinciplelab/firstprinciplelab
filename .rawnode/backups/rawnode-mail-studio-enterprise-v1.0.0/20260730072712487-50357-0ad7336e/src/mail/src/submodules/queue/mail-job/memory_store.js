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

  async close() {}
}

module.exports = MemoryStore;


