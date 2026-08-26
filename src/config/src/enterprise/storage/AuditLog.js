'use strict';

import crypto from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { estimateBytes, safeClone, stableStringify } from '../internal/primitives.js';

export class MemoryAuditSink {
  constructor(options = {}) {
    this.maxItems = Math.max(1, Number(options.maxItems || 2048));
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 16 * 1024 * 1024));
    this.items = [];
    this.bytes = 0;
  }
  async append(record) {
    const bytes = estimateBytes(record);
    if (bytes > this.maxBytes) return false;
    this.items.push({ record: safeClone(record), bytes });
    this.bytes += bytes;
    while (this.items.length > this.maxItems || this.bytes > this.maxBytes) {
      const removed = this.items.shift();
      this.bytes -= removed?.bytes || 0;
    }
    return true;
  }
  list(limit = this.items.length) { return this.items.slice(-Math.max(0, Number(limit))).map((entry) => safeClone(entry.record)); }
  snapshot() { return { type: 'memory', items: this.items.length, bytes: this.bytes, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
}

export class FileAuditSink {
  constructor(options = {}) { this.path = options.path || 'storage/logs/config-audit.jsonl'; this.mode = options.mode || 0o600; }
  async append(record) {
    const absolute = path.resolve(this.path);
    await mkdir(path.dirname(absolute), { recursive: true, mode: 0o700 });
    await appendFile(absolute, `${JSON.stringify(record)}\n`, { mode: this.mode });
    return true;
  }
  snapshot() { return { type: 'file', path: this.path }; }
}

export class AuditLog {
  constructor(options = {}) {
    this.sinks = options.sinks?.length ? options.sinks.slice() : [new MemoryAuditSink(options)];
    this.previousHash = options.previousHash || null;
    this.sequence = 0;
    this.redact = typeof options.redact === 'function' ? options.redact : (value) => value;
  }

  async append(type, payload = {}, context = {}) {
    const body = {
      schemaVersion: 1,
      sequence: ++this.sequence,
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      type: String(type),
      actor: context.actor || payload.actor || 'system',
      requestId: context.requestId || payload.requestId,
      previousHash: this.previousHash,
      payload: this.redact(safeClone(payload)),
    };
    const hash = crypto.createHash('sha256').update(stableStringify(body)).digest('hex');
    const record = Object.freeze({ ...body, hash });
    this.previousHash = hash;
    await Promise.all(this.sinks.map((sink) => sink.append(record)));
    return record;
  }

  async verify(records) {
    let previous = null;
    for (const record of records || []) {
      const copy = { ...record };
      const hash = copy.hash;
      delete copy.hash;
      if (copy.previousHash !== previous) return { ok: false, code: 'CONFIG_AUDIT_CHAIN_BROKEN', sequence: record.sequence };
      const expected = crypto.createHash('sha256').update(stableStringify(copy)).digest('hex');
      if (expected !== hash) return { ok: false, code: 'CONFIG_AUDIT_HASH_MISMATCH', sequence: record.sequence };
      previous = hash;
    }
    return { ok: true, lastHash: previous, count: records?.length || 0 };
  }

  snapshot() { return { sequence: this.sequence, previousHash: this.previousHash, sinks: this.sinks.map((sink) => sink.snapshot?.() || { type: sink.constructor?.name }) }; }
}

export default AuditLog;
