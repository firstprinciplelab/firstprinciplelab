'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { RNFSError, tooLarge } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

const SECRET_KEY = /(?:secret|token|password|private.?key|access.?key|credential|account.?key|authorization|cookie|signature|presign)/i;

function nowIso() { return new Date().toISOString(); }
function hashPayload(previousHash, payload) {
  return crypto.createHash('sha256').update(previousHash).update('\n').update(JSON.stringify(payload)).digest('hex');
}
function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 8) return '[truncated]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') {
    const query = value.indexOf('?');
    const safe = query === -1 ? value : `${value.slice(0, query)}?[redacted]`;
    return safe.length > 4096 ? `${safe.slice(0, 4096)}…` : safe;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => redact(entry, depth + 1, seen));
  const output = {};
  for (const [key, entry] of Object.entries(value).slice(0, 100)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(entry, depth + 1, seen);
  }
  return output;
}

export class AuditLogger {
  constructor(options = {}) {
    this.dir = options.dir || './storage/logs/rnfs';
    this.enabled = options.enabled !== false;
    this.logger = options.logger || console;
    this.stateFile = path.join(this.dir, options.stateFile || 'audit.state.json');
    this.logFile = path.join(this.dir, options.logFile || 'audit.log');
    this.maxQueueItems = Math.max(1, Number(options.maxQueueItems || options.maxQueued || 4096));
    this.maxQueueBytes = Math.max(1024, parseBytes(options.maxQueueBytes ?? options.maxQueuedBytes, 4 * 1024 * 1024));
    this.maxEventBytes = Math.max(256, parseBytes(options.maxEventBytes, 64 * 1024));
    this.maxLineBytes = Math.max(this.maxEventBytes, parseBytes(options.maxLineBytes, 128 * 1024));
    this.overflow = ['reject', 'drop', 'drop-oldest'].includes(options.overflow) ? options.overflow : 'reject';
    this.failurePolicy = options.failurePolicy === 'error' ? 'error' : 'isolate';
    this.fsync = options.fsync === true;
    this.prevHash = '0'.repeat(64);
    this._ready = false;
    this._closed = false;
    this._queue = [];
    this._queuedBytes = 0;
    this._pumpPromise = null;
    this._initPromise = null;
    this.stats = { appended: 0, failed: 0, rejected: 0, dropped: 0, highWaterItems: 0, highWaterBytes: 0 };
  }

  init() {
    if (!this.enabled || this._ready) return Promise.resolve(this);
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      await fsp.mkdir(this.dir, { recursive: true, mode: 0o750 });
      try {
        const state = JSON.parse(await fsp.readFile(this.stateFile, 'utf8'));
        if (typeof state.prevHash === 'string' && /^[a-f0-9]{64}$/i.test(state.prevHash)) this.prevHash = state.prevHash;
      } catch (error) {
        if (error?.code !== 'ENOENT') this.logger?.warn?.('[RNFS:Audit] state could not be loaded', { error: error?.message || String(error) });
      }
      this._ready = true;
      return this;
    })().catch((error) => { this._initPromise = null; throw error; });
    return this._initPromise;
  }

  append(event) {
    if (!this.enabled) return Promise.resolve(null);
    if (this._closed) return Promise.reject(new RNFSError('RNFS audit logger is closed', { code: 'RNFS_AUDIT_CLOSED', status: 503 }));
    const safeEvent = redact(event || {});
    const bytes = Buffer.byteLength(JSON.stringify(safeEvent));
    if (bytes > this.maxEventBytes) return Promise.reject(tooLarge('RNFS audit event exceeds the configured size limit', { bytes, maxEventBytes: this.maxEventBytes }));
    if (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes) {
      if (this.overflow === 'drop') {
        this.stats.dropped++;
        return Promise.resolve(null);
      }
      if (this.overflow === 'drop-oldest') {
        while (
          this._queue.length &&
          (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes)
        ) {
          const dropped = this._queue.shift();
          this._queuedBytes = Math.max(0, this._queuedBytes - dropped.bytes);
          this.stats.dropped++;
          dropped.completion.resolve(null);
        }
      }
      if (this._queue.length >= this.maxQueueItems || this._queuedBytes + bytes > this.maxQueueBytes) {
        this.stats.rejected++;
        return Promise.reject(new RNFSError('RNFS audit queue is full', {
          code: 'RNFS_AUDIT_BACKPRESSURE', status: 503, retryable: true,
          details: this.snapshot(),
        }));
      }
    }
    const completion = deferred();
    this._queue.push({ event: safeEvent, bytes, completion });
    this._queuedBytes += bytes;
    this.stats.highWaterItems = Math.max(this.stats.highWaterItems, this._queue.length);
    this.stats.highWaterBytes = Math.max(this.stats.highWaterBytes, this._queuedBytes);
    this._pump();
    return completion.promise;
  }

  async flush() {
    if (!this.enabled) return;
    await this._pump();
  }

  async close() {
    if (this._closed) return;
    await this.flush();
    this._closed = true;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      ready: this._ready,
      closed: this._closed,
      queueDepth: this._queue.length,
      queuedBytes: this._queuedBytes,
      limits: { maxQueueItems: this.maxQueueItems, maxQueueBytes: this.maxQueueBytes, maxEventBytes: this.maxEventBytes },
      stats: { ...this.stats },
    };
  }

  async verify() {
    if (!this.enabled) return { ok: true, entries: 0 };
    await this.init();
    let previous = '0'.repeat(64);
    let entries = 0;
    let buffer = '';
    const stream = fs.createReadStream(this.logFile, { encoding: 'utf8' });
    try {
      for await (const chunk of stream) {
        buffer += chunk;
        if (Buffer.byteLength(buffer) > this.maxLineBytes * 2) {
          return { ok: false, entries, error: 'Audit line exceeds maximum size' };
        }
        let index;
        while ((index = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
          if (!line.trim()) continue;
          if (Buffer.byteLength(line) > this.maxLineBytes) return { ok: false, entries, error: 'Audit line exceeds maximum size' };
          const document = JSON.parse(line);
          const { hash, ...payload } = document;
          const expected = hashPayload(previous, payload);
          if (hash !== expected) return { ok: false, entries, expected, actual: hash };
          previous = hash; entries++;
        }
      }
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, entries: 0, prevHash: previous };
      throw error;
    }
    return { ok: true, entries, prevHash: previous };
  }

  _pump() {
    if (this._pumpPromise) return this._pumpPromise;
    if (!this._queue.length) return Promise.resolve();
    this._pumpPromise = (async () => {
      await this.init();
      while (this._queue.length) {
        const entry = this._queue.shift();
        this._queuedBytes = Math.max(0, this._queuedBytes - entry.bytes);
        try {
          const hash = await this._appendNow(entry.event);
          this.stats.appended++;
          entry.completion.resolve(hash);
        } catch (error) {
          this.stats.failed++;
          entry.completion.reject(error);
          this.logger?.error?.('[RNFS:Audit] append failed', { error: error?.message || String(error) });
          if (this.failurePolicy === 'error') {
            for (const pending of this._queue.splice(0)) {
              this._queuedBytes = Math.max(0, this._queuedBytes - pending.bytes);
              pending.completion.reject(error);
            }
            throw error;
          }
        }
      }
    })().finally(() => { this._pumpPromise = null; if (this._queue.length) this._pump(); });
    return this._pumpPromise;
  }

  async _appendNow(event) {
    const payload = { ts: nowIso(), ...event };
    const hash = hashPayload(this.prevHash, payload);
    const line = `${JSON.stringify({ ...payload, hash })}\n`;
    await fsp.appendFile(this.logFile, line, { encoding: 'utf8', mode: 0o640 });
    if (this.fsync) {
      const handle = await fsp.open(this.logFile, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    }
    this.prevHash = hash;
    const temporary = `${this.stateFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fsp.writeFile(temporary, JSON.stringify({ prevHash: hash, updatedAt: nowIso() }), { encoding: 'utf8', mode: 0o640 });
    await fsp.rename(temporary, this.stateFile);
    return hash;
  }
}

export default AuditLogger;
