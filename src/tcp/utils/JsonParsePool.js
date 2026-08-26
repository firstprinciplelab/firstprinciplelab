'use strict';

import { Worker } from 'node:worker_threads';
import { TcpCapacityError, TcpTimeoutError } from '../errors/TcpError.js';

const pools = new Map();

function keyFor(size, maxPending, maxPendingBytes, timeoutMs, maxRespawns, unref) {
  return [size, maxPending, maxPendingBytes, timeoutMs, maxRespawns, unref ? 1 : 0].join(':');
}

export function getJsonParsePool(size = 2, maxPending = 1000, options = {}) {
  const normalized = {
    size: Math.max(1, Number(size) || 2),
    maxPending: Math.max(1, Number(maxPending) || 1000),
    maxPendingBytes: Math.max(1, Number(options.maxPendingBytes) || 64 * 1024 * 1024),
    timeoutMs: Math.max(0, Number(options.timeoutMs) || 30_000),
    maxRespawns: Math.max(0, Number(options.maxRespawns) || 5),
    unref: options.unref !== false,
    unrefTimers: options.unrefTimers === true,
  };
  const key = keyFor(normalized.size, normalized.maxPending, normalized.maxPendingBytes, normalized.timeoutMs, normalized.maxRespawns, normalized.unref);
  let pool = pools.get(key);
  if (!pool || pool.closed) { pool = new JsonParsePool(normalized); pools.set(key, pool); }
  return pool;
}

export async function closeJsonParsePools() {
  const current = Array.from(pools.values()); pools.clear();
  await Promise.allSettled(current.map((pool) => pool.close()));
}

export class JsonParsePool {
  constructor(options = {}) {
    this.size = Math.max(1, Number(options.size) || 2);
    this.maxPending = Math.max(1, Number(options.maxPending) || 1000);
    this.maxPendingBytes = Math.max(1, Number(options.maxPendingBytes) || 64 * 1024 * 1024);
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 30_000);
    this.maxRespawns = Math.max(0, Number(options.maxRespawns) || 5);
    this.unref = options.unref !== false;
    this.unrefTimers = options.unrefTimers === true;
    this.closed = false;
    this.pendingBytes = 0;
    this.maxPendingSeen = 0;
    this.maxPendingBytesSeen = 0;
    this.respawns = 0;
    this._records = [];
    this._pending = new Map();
    this._nextId = 0;
    this._rr = 0;
    for (let i = 0; i < this.size; i++) this._records.push(this._spawn(i));
  }

  _spawn(index) {
    const worker = new Worker(new URL('./json-parse-worker.js', import.meta.url), { type: 'module' });
    if (this.unref) worker.unref?.();
    const record = { index, worker, jobs: new Set(), failed: false };
    worker.on('message', (message) => this._onMessage(record, message));
    worker.on('error', (error) => this._onWorkerFailure(record, error));
    worker.on('messageerror', (error) => this._onWorkerFailure(record, error));
    worker.on('exit', (code) => { if (!this.closed && code !== 0) this._onWorkerFailure(record, new Error(`JSON parse worker exited with code ${code}`)); });
    return record;
  }

  _onMessage(record, message) {
    const [id, status, payload] = message;
    const entry = this._pending.get(id);
    if (!entry) return;
    this._settle(entry);
    if (status === 0) entry.resolve(payload);
    else entry.reject(new Error(payload || 'JSON_PARSE_WORKER_ERROR'));
  }

  _onWorkerFailure(record, error) {
    if (record.failed) return;
    record.failed = true;
    for (const id of Array.from(record.jobs)) {
      const entry = this._pending.get(id);
      if (!entry) continue;
      this._settle(entry);
      entry.reject(error);
    }
    if (this.closed) return;
    if (this.respawns < this.maxRespawns) {
      this.respawns++;
      const replacement = this._spawn(record.index);
      this._records[record.index] = replacement;
    }
  }

  _settle(entry) {
    this._pending.delete(entry.id);
    entry.record.jobs.delete(entry.id);
    this.pendingBytes = Math.max(0, this.pendingBytes - entry.bytes);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort);
  }

  parseArrayBuffer(arrayBuffer, offset = 0, length = arrayBuffer.byteLength, options = {}) {
    if (this.closed) return Promise.reject(new Error('JSON_PARSE_POOL_CLOSED'));
    if (this._pending.size >= this.maxPending || this.pendingBytes + length > this.maxPendingBytes) {
      throw new TcpCapacityError('JSON worker pool overloaded', { code: 'TCP_JSON_WORKER_OVERLOADED', meta: { pending: this._pending.size, pendingBytes: this.pendingBytes, maxPending: this.maxPending, maxPendingBytes: this.maxPendingBytes } });
    }
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new Error('ABORTED'));
    const id = ++this._nextId;
    let record = null;
    for (let n = 0; n < this._records.length; n++) {
      const candidate = this._records[(this._rr++ % this._records.length)];
      if (!candidate.failed && (!record || candidate.jobs.size < record.jobs.size)) record = candidate;
    }
    if (!record) return Promise.reject(new Error('JSON_PARSE_WORKER_UNAVAILABLE'));
    return new Promise((resolve, reject) => {
      const entry = { id, record, resolve, reject, bytes: length, timer: null, signal: options.signal, onAbort: null };
      const timeoutMs = options.timeoutMs ?? this.timeoutMs;
      if (timeoutMs > 0) {
        entry.timer = setTimeout(() => { if (!this._pending.has(id)) return; this._settle(entry); reject(new TcpTimeoutError('JSON parse worker timed out', { code: 'TCP_JSON_PARSE_TIMEOUT' })); }, timeoutMs);
        if (this.unrefTimers) entry.timer.unref?.();
      }
      if (options.signal) {
        entry.onAbort = () => { if (!this._pending.has(id)) return; this._settle(entry); reject(options.signal.reason || new Error('ABORTED')); };
        options.signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this._pending.set(id, entry); record.jobs.add(id); this.pendingBytes += length;
      this.maxPendingSeen = Math.max(this.maxPendingSeen, this._pending.size);
      this.maxPendingBytesSeen = Math.max(this.maxPendingBytesSeen, this.pendingBytes);
      try { record.worker.postMessage([id, arrayBuffer, offset, length], [arrayBuffer]); }
      catch (error) { this._settle(entry); reject(error); }
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of Array.from(this._pending.values())) { this._settle(entry); entry.reject(new Error('JSON_PARSE_POOL_CLOSED')); }
    const terminations = this._records.map((record) => record.worker.terminate().catch(() => {}));
    this._records = [];
    await Promise.allSettled(terminations);
  }

  ref() { for (const record of this._records) record.worker.ref?.(); return this; }
  unrefWorkers() { for (const record of this._records) record.worker.unref?.(); return this; }
  snapshot() { return { size: this.size, pending: this._pending.size, pendingBytes: this.pendingBytes, maxPending: this.maxPending, maxPendingBytes: this.maxPendingBytes, maxPendingSeen: this.maxPendingSeen, maxPendingBytesSeen: this.maxPendingBytesSeen, respawns: this.respawns, closed: this.closed, workers: this._records.map((record) => ({ index: record.index, jobs: record.jobs.size, failed: record.failed })) }; }
}
