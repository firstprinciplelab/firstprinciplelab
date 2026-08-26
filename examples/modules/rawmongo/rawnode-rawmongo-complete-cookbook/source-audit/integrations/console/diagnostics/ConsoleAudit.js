'use strict';

import path from 'node:path';
import { appendFile, mkdir } from 'node:fs/promises';
import { redact, redactArgv } from './redact.js';

/**
 * Bounded, append-only command audit trail.
 *
 * File writes are serialized so records retain invocation order. Fail-open is
 * the compatibility default; enterprise callers can set failOpen=false and
 * await flush() to make audit persistence part of command success criteria.
 */
export class ConsoleAudit {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.path = options.path ? path.resolve(options.path) : null;
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.maxRecordBytes = Math.max(1024, Number(options.maxRecordBytes) || 256 * 1024);
    this.redaction = options.redaction || {};
    this.failOpen = options.failOpen !== false;
    this.history = [];
    this.stats = {
      recorded: 0,
      persisted: 0,
      truncated: 0,
      writeFailures: 0,
      droppedAfterClose: 0,
    };
    this.lastError = null;
    this._write = Promise.resolve();
    this._closed = false;
  }

  record(input = {}) {
    const entry = {
      schemaVersion: 1,
      at: new Date().toISOString(),
      ...input,
      argv: Object.prototype.hasOwnProperty.call(input, 'argv')
        ? redactArgv(input.argv || [], this.redaction)
        : undefined,
      input: Object.prototype.hasOwnProperty.call(input, 'input')
        ? redact(input.input, this.redaction)
        : undefined,
      data: Object.prototype.hasOwnProperty.call(input, 'data')
        ? redact(input.data, this.redaction)
        : undefined,
      error: Object.prototype.hasOwnProperty.call(input, 'error')
        ? redact(input.error, this.redaction)
        : undefined,
    };

    let line = JSON.stringify(entry);
    if (Buffer.byteLength(line) > this.maxRecordBytes) {
      entry.data = '[record-truncated]';
      entry.input = '[record-truncated]';
      entry.truncated = true;
      line = JSON.stringify(entry);
      this.stats.truncated++;
    }

    this.stats.recorded++;
    if (this.historyLimit > 0) {
      this.history.push(entry);
      if (this.history.length > this.historyLimit) {
        this.history.splice(0, this.history.length - this.historyLimit);
      }
    }

    if (this.enabled && this.path && !this._closed) this._enqueue(line);
    else if (this._closed) this.stats.droppedAfterClose++;
    return structuredClone(entry);
  }

  _enqueue(line) {
    const operation = this._write
      .catch(() => undefined)
      .then(async () => {
        await mkdir(path.dirname(this.path), { recursive: true, mode: 0o700 });
        await appendFile(this.path, `${line}\n`, { encoding: 'utf8', mode: 0o600 });
        this.stats.persisted++;
      });

    this._write = operation.catch((error) => {
      this.stats.writeFailures++;
      this.lastError = {
        at: new Date().toISOString(),
        name: error?.name || 'Error',
        code: error?.code || null,
        message: error?.message || String(error),
      };
      if (!this.failOpen) throw error;
    });
  }

  snapshot() { return this.history.map((entry) => structuredClone(entry)); }
  list(options = {}) {
    const limit = Math.max(0, Number(options.limit) || this.history.length);
    return this.history.slice(-limit).map((entry) => structuredClone(entry));
  }

  health() {
    return {
      ok: this.failOpen || this.stats.writeFailures === 0,
      enabled: this.enabled,
      closed: this._closed,
      path: this.path,
      failOpen: this.failOpen,
      historySize: this.history.length,
      stats: { ...this.stats },
      lastError: this.lastError ? { ...this.lastError } : null,
    };
  }

  async flush() { await this._write; return this.health(); }
  async close() { this._closed = true; await this.flush(); }
}

export default ConsoleAudit;
