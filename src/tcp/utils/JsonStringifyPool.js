'use strict';

import { Worker } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { TcpCapacityError, TcpTimeoutError } from '../errors/TcpError.js';

const pools = new Map();

function poolKey(size, maxPending, options) {
  return [size, maxPending, options.maxPendingBytes || 64 * 1024 * 1024, options.maxOutputBytes || 8 * 1024 * 1024, options.timeoutMs || 30_000, options.unref === false ? 0 : 1].join(':');
}

function shallowEstimate(value, options = {}) {
  if (Number.isFinite(options.estimatedBytes) && options.estimatedBytes > 0) return Math.ceil(options.estimatedBytes);
  const maxNodes = Math.max(16, Number(options.estimateNodes) || 256);
  const maxOutputBytes = Math.max(1, Number(options.maxOutputBytes) || 8 * 1024 * 1024);
  const stack = [value];
  const seen = new WeakSet();
  let nodes = 0;
  let bytes = 2;
  while (stack.length) {
    const current = stack.pop();
    nodes++;
    if (nodes > maxNodes) return maxOutputBytes;
    if (current == null) { bytes += 4; continue; }
    if (typeof current === 'string') { bytes += Buffer.byteLength(current) + 2; continue; }
    if (typeof current === 'number' || typeof current === 'boolean' || typeof current === 'bigint') { bytes += 24; continue; }
    if (typeof current !== 'object') { bytes += 8; continue; }
    if (seen.has(current)) return Math.min(maxOutputBytes, Math.max(bytes, 1024));
    seen.add(current);
    if (Array.isArray(current)) {
      bytes += current.length + 2;
      for (let index = 0; index < current.length; index++) stack.push(current[index]);
    } else {
      const keys = Object.keys(current);
      bytes += 2;
      for (const key of keys) { bytes += Buffer.byteLength(key) + 3; stack.push(current[key]); }
    }
    if (bytes >= maxOutputBytes) return maxOutputBytes;
  }
  return Math.max(1, Math.min(maxOutputBytes, bytes));
}

export function getJsonStringifyPool(size = 2, maxPending = 1000, options = {}) {
  const key = poolKey(size, maxPending, options);
  let pool = pools.get(key);
  if (!pool || pool.closed) {
    pool = new JsonStringifyPool({ ...options, size, maxPending });
    pools.set(key, pool);
  }
  return pool;
}

export async function closeJsonStringifyPools() {
  const current = Array.from(pools.values());
  pools.clear();
  await Promise.allSettled(current.map((pool) => pool.close()));
}

export class JsonStringifyPool {
  constructor(options = {}) {
    this.size = Math.max(1, Number(options.size) || 2);
    this.maxPending = Math.max(1, Number(options.maxPending) || 1000);
    this.maxPendingBytes = Math.max(1, Number(options.maxPendingBytes) || 64 * 1024 * 1024);
    this.maxOutputBytes = Math.max(1, Number(options.maxOutputBytes) || 8 * 1024 * 1024);
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 30_000);
    this.maxRespawns = Math.max(0, Number(options.maxRespawns) || 5);
    this.unref = options.unref !== false;
    this.unrefTimers = options.unrefTimers === true;
    this.closed = false;
    this.pendingBytes = 0;
    this.maxPendingSeen = 0;
    this.maxPendingBytesSeen = 0;
    this.respawns = 0;
    this._nextId = 0;
    this._rr = 0;
    this._pending = new Map();
    this._records = Array.from({ length: this.size }, (_, index) => this._spawn(index));
  }

  _spawn(index) {
    const worker = new Worker(new URL('./json-stringify-worker.js', import.meta.url), { type: 'module' });
    if (this.unref) worker.unref?.();
    const record = { worker, index, jobs: new Set(), failed: false };
    worker.on('message', (message) => this._onMessage(record, message));
    worker.on('error', (error) => this._onWorkerFailure(record, error));
    worker.on('messageerror', (error) => this._onWorkerFailure(record, error));
    worker.on('exit', (code) => { if (!this.closed && code !== 0) this._onWorkerFailure(record, new Error(`JSON stringify worker exited with code ${code}`)); });
    return record;
  }

  _onMessage(_record, [id, status, payload, length]) {
    const entry = this._pending.get(id);
    if (!entry) return;
    this._settle(entry);
    if (status === 0) entry.resolve(Buffer.from(payload, 0, length));
    else entry.reject(new Error(payload || 'JSON_STRINGIFY_WORKER_ERROR'));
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
    if (!this.closed && this.respawns < this.maxRespawns) {
      this.respawns++;
      this._records[record.index] = this._spawn(record.index);
    }
  }

  _settle(entry) {
    this._pending.delete(entry.id);
    entry.record.jobs.delete(entry.id);
    this.pendingBytes = Math.max(0, this.pendingBytes - entry.bytes);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.onAbort) entry.signal?.removeEventListener?.('abort', entry.onAbort);
  }

  stringify(value, options = {}) {
    if (this.closed) return Promise.reject(new Error('JSON_STRINGIFY_POOL_CLOSED'));
    if (options.signal?.aborted) return Promise.reject(options.signal.reason || new Error('ABORTED'));
    const bytes = shallowEstimate(value, { ...options, maxOutputBytes: options.maxOutputBytes || this.maxOutputBytes });
    if (this._pending.size >= this.maxPending || this.pendingBytes + bytes > this.maxPendingBytes) {
      throw new TcpCapacityError('JSON stringify pool overloaded', {
        code: 'TCP_JSON_STRINGIFY_OVERLOADED',
        meta: { pending: this._pending.size, pendingBytes: this.pendingBytes, incomingBytes: bytes, maxPending: this.maxPending, maxPendingBytes: this.maxPendingBytes },
      });
    }
    let record = null;
    for (let offset = 0; offset < this._records.length; offset++) {
      const candidate = this._records[this._rr++ % this._records.length];
      if (!candidate.failed && (!record || candidate.jobs.size < record.jobs.size)) record = candidate;
    }
    if (!record) return Promise.reject(new Error('JSON_STRINGIFY_WORKER_UNAVAILABLE'));
    const id = ++this._nextId;
    return new Promise((resolve, reject) => {
      const entry = { id, record, bytes, resolve, reject, timer: null, signal: options.signal, onAbort: null };
      const timeoutMs = options.timeoutMs ?? this.timeoutMs;
      if (timeoutMs > 0) {
        entry.timer = setTimeout(() => {
          if (!this._pending.has(id)) return;
          this._settle(entry);
          reject(new TcpTimeoutError('JSON stringify worker timed out', { code: 'TCP_JSON_STRINGIFY_TIMEOUT' }));
        }, timeoutMs);
        if (this.unrefTimers) entry.timer.unref?.();
      }
      if (options.signal) {
        entry.onAbort = () => {
          if (!this._pending.has(id)) return;
          this._settle(entry);
          reject(options.signal.reason || new Error('ABORTED'));
        };
        options.signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this._pending.set(id, entry);
      record.jobs.add(id);
      this.pendingBytes += bytes;
      this.maxPendingSeen = Math.max(this.maxPendingSeen, this._pending.size);
      this.maxPendingBytesSeen = Math.max(this.maxPendingBytesSeen, this.pendingBytes);
      try { record.worker.postMessage([id, value, options.maxOutputBytes || this.maxOutputBytes]); }
      catch (error) { this._settle(entry); reject(error); }
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of Array.from(this._pending.values())) { this._settle(entry); entry.reject(new Error('JSON_STRINGIFY_POOL_CLOSED')); }
    const terminations = this._records.map((record) => record.worker.terminate().catch(() => {}));
    this._records = [];
    await Promise.allSettled(terminations);
  }

  ref() { for (const record of this._records) record.worker.ref?.(); return this; }
  unrefWorkers() { for (const record of this._records) record.worker.unref?.(); return this; }
  snapshot() { return { size: this.size, pending: this._pending.size, pendingBytes: this.pendingBytes, maxPending: this.maxPending, maxPendingBytes: this.maxPendingBytes, maxPendingSeen: this.maxPendingSeen, maxPendingBytesSeen: this.maxPendingBytesSeen, respawns: this.respawns, closed: this.closed }; }
}
