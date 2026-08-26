'use strict';

import { safeAuthPayload } from './support.js';

/**
 * Auth audit adapter with bounded buffering and optional RawNode Security sink.
 * Existing record()/loginSucceeded()/loginFailed() calls remain valid.
 */
export class AuthAudit {
  constructor(options = {}) {
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.security = options.security || options.securityAudit || null;
    this.enabled = options.enabled !== false;
    this.failClosed = options.failClosed === true;
    this.maxItems = Math.max(1, Number(options.maxItems ?? options.queueMaxItems ?? 10_000));
    this.maxBytes = Math.max(1_024, Number(options.maxBytes ?? options.queueMaxBytes ?? 16 * 1024 * 1024));
    this.overflow = options.overflow || (this.failClosed ? 'block' : 'drop-new');
    this.batchSize = Math.max(1, Number(options.batchSize ?? 100));
    this.flushIntervalMs = Math.max(0, Number(options.flushIntervalMs ?? 250));
    this.queue = [];
    this.queueBytes = 0;
    this._draining = null;
    this._timer = null;
    this.closed = false;
    this.stats = { accepted: 0, written: 0, failed: 0, dropped: 0, overflows: 0 };
  }

  async record(event, payload = {}, options = {}) {
    if (!this.enabled) return { ok: true, disabled: true };
    if (this.closed) return this._failure(Object.assign(new Error('Authentication audit is closed.'), { code: 'AUTH_AUDIT_CLOSED' }), options);
    const name = String(event).startsWith('auth:') ? String(event) : `auth:${event}`;
    const entry = Object.freeze({
      schemaVersion: 1,
      event: name,
      at: new Date().toISOString(),
      severity: String(options.severity || severityFor(name)),
      critical: options.critical === true || criticalEvent(name),
      payload: sanitizeAuditPayload(payload),
    });
    const bytes = Buffer.byteLength(JSON.stringify(entry));
    if (bytes > this.maxBytes) return this._failure(Object.assign(new Error('Authentication audit entry exceeds the queue byte budget.'), { code: 'AUTH_AUDIT_ENTRY_TOO_LARGE' }), options);
    if (this.queue.length >= this.maxItems || this.queueBytes + bytes > this.maxBytes) {
      this.stats.overflows++;
      if (this.overflow === 'drop-oldest' && this.queue.length) {
        const removed = this.queue.shift();
        this.queueBytes -= removed.bytes;
        this.stats.dropped++;
      } else if (this.overflow === 'drop-new' && !entry.critical) {
        this.stats.dropped++;
        return { ok: false, dropped: true, reason: 'overflow' };
      } else {
        await this.flush({ required: true });
        if (this.queue.length >= this.maxItems || this.queueBytes + bytes > this.maxBytes) return this._failure(Object.assign(new Error('Authentication audit queue is full.'), { code: 'AUTH_AUDIT_QUEUE_FULL' }), options);
      }
    }
    this.queue.push({ entry, bytes });
    this.queueBytes += bytes;
    this.stats.accepted++;
    if (entry.critical || options.flush === true) return await this.flush({ required: entry.critical || options.required === true });
    this._schedule();
    return { ok: true, queued: true, event: name };
  }

  async flush(options = {}) {
    if (this._draining) return await this._draining;
    if (!this.queue.length) return { ok: true, written: 0 };
    this._clearTimer();
    this._draining = (async () => {
      let written = 0;
      const errors = [];
      while (this.queue.length) {
        const batch = this.queue.splice(0, this.batchSize);
        this.queueBytes -= batch.reduce((sum, item) => sum + item.bytes, 0);
        for (const { entry } of batch) {
          try { await this._write(entry); written++; this.stats.written++; }
          catch (error) { errors.push(error); this.stats.failed++; if (options.required || this.failClosed || entry.critical) throw error; }
        }
        await Promise.resolve();
      }
      return { ok: errors.length === 0, written, errors: errors.map(safeError) };
    })().catch((error) => {
      if (options.required || this.failClosed) throw Object.assign(error, { code: error.code || 'AUTH_AUDIT_WRITE_FAILED' });
      return { ok: false, written: 0, error: safeError(error) };
    }).finally(() => { this._draining = null; if (this.queue.length) this._schedule(); });
    return await this._draining;
  }

  async _write(entry) {
    if (this.security) {
      if (typeof this.security.record === 'function') return await this.security.record(entry.event, entry.payload, { severity: entry.severity, critical: entry.critical, schemaVersion: entry.schemaVersion });
      if (typeof this.security.audit === 'function') return await this.security.audit(entry);
    }
    if (this.events?.dispatch) await this.events.dispatch(entry.event, entry.payload);
    else if (this.events?.emit) await this.events.emit(entry.event, entry.payload);
    try { this.logger?.info?.(`[auth] ${entry.event}`, entry.payload); } catch {}
    return true;
  }

  attempting(context = {}) { return this.record('attempting', safeAuthPayload(context)); }
  loginSucceeded(context = {}) { return this.record('login:succeeded', safeAuthPayload(context)); }
  loginFailed(context = {}) { return this.record('login:failed', safeAuthPayload(context), { severity: 'medium' }); }
  logout(context = {}) { return this.record('logout', safeAuthPayload(context)); }
  denied(context = {}) { return this.record('gate:denied', safeAuthPayload(context), { severity: 'medium' }); }
  tokenReused(context = {}) { return this.record('token:reused', safeAuthPayload(context), { severity: 'high', critical: true }); }
  accountLocked(context = {}) { return this.record('account:locked', safeAuthPayload(context), { severity: 'high', critical: true }); }
  impersonation(context = {}) { return this.record('impersonation', safeAuthPayload(context), { severity: 'high', critical: true }); }

  snapshot() { return Object.freeze({ enabled: this.enabled, failClosed: this.failClosed, closed: this.closed, queue: { items: this.queue.length, bytes: this.queueBytes, maxItems: this.maxItems, maxBytes: this.maxBytes, overflow: this.overflow }, stats: { ...this.stats } }); }
  health() { return { ok: !this.closed && (!this.failClosed || this.stats.failed === 0), ...this.snapshot() }; }
  async close(options = {}) { if (this.closed) return this.snapshot(); this.closed = true; this._clearTimer(); if (options.drain !== false) await this.flush({ required: this.failClosed }); else { this.queue.length = 0; this.queueBytes = 0; } return this.snapshot(); }
  _schedule() { if (this._timer || !this.flushIntervalMs) return; this._timer = setTimeout(() => { this._timer = null; void this.flush().catch(() => {}); }, this.flushIntervalMs); this._timer.unref?.(); }
  _clearTimer() { if (this._timer) clearTimeout(this._timer); this._timer = null; }
  _failure(error, options = {}) { if (this.failClosed || options.required === true) throw error; this.stats.failed++; try { this.logger?.warn?.('[auth:audit] record failed', safeError(error)); } catch {} return { ok: false, error: safeError(error) }; }
}

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;
function sanitizeAuditPayload(value, depth = 0, seen = new WeakSet()) {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return Buffer.byteLength(value) > 4096 ? `${Buffer.from(value).subarray(0, 4096).toString('utf8')}…` : value;
  if (typeof value !== 'object') return String(value);
  if (depth > 8) return '[truncated]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (Array.isArray(value)) return value.slice(0, 128).map((item) => sanitizeAuditPayload(item, depth + 1, seen));
  const output = Object.create(null);
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (count++ >= 512) break;
    output[key] = SECRETISH.test(key) ? '[redacted]' : sanitizeAuditPayload(item, depth + 1, seen);
  }
  return output;
}
function severityFor(name) { return /reused|compromised|locked|impersonation|quarantine/.test(name) ? 'high' : /failed|denied|revoked|mfa/.test(name) ? 'medium' : 'info'; }
function criticalEvent(name) { return /reused|compromised|impersonation:started|account:locked/.test(name); }
function safeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
export default AuthAudit;
