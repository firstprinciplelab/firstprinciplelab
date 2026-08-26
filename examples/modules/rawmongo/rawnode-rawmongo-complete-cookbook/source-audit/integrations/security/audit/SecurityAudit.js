'use strict';

import { SecurityEvent } from '../contracts/SecurityEvent.js';
import { SecurityAuditError } from '../support/errors.js';
import { deepFreeze, normalizeSeverity, stableStringify, withTimeout } from '../support/safe.js';
import { TamperEvidentAuditChain } from './TamperEvidentAuditChain.js';
import { SecurityRedactor } from './SecurityRedactor.js';

export class SecurityAudit {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.required = options.required === true;
    this.failClosed = options.failClosed === true;
    this.queueMaxItems = Math.max(1, Number(options.queueMaxItems) || 10_000);
    this.queueMaxBytes = Math.max(1024, Number(options.queueMaxBytes) || 16 * 1024 * 1024);
    this.batchSize = Math.max(1, Number(options.batchSize) || 100);
    this.flushIntervalMs = Math.max(0, Number(options.flushIntervalMs) || 250);
    this.flushTimeoutMs = Math.max(1, Number(options.flushTimeoutMs) || 5_000);
    this.overflow = options.overflow || 'drop-oldest';
    this.flushOnCritical = options.flushOnCritical !== false;
    this.redactor = options.redactor || new SecurityRedactor(options.redaction || {});
    this.chain = options.chain?.enabled === false
      ? null
      : (options.chain instanceof TamperEvidentAuditChain
          ? options.chain
          : new TamperEvidentAuditChain(options.chain || {}));
    this.sinks = [];
    this.queue = [];
    this.queueBytes = 0;
    this.waiters = [];
    this.timer = null;
    this.flushing = null;
    this.accepting = true;
    this.closing = false;
    this.closed = false;
    this.stats = {
      accepted: 0,
      persisted: 0,
      undelivered: 0,
      dropped: 0,
      retried: 0,
      errors: 0,
      flushes: 0,
      highWaterItems: 0,
      highWaterBytes: 0,
    };
    for (const sink of options.sinks || []) this.addSink(sink);
    this._schedule();
  }

  addSink(sink) {
    if (!sink || (typeof sink.write !== 'function' && typeof sink.writeBatch !== 'function')) {
      throw new TypeError('Security audit sink must expose write() or writeBatch().');
    }
    this.sinks.push(sink);
    return this;
  }

  removeSink(sink) {
    const index = this.sinks.indexOf(sink);
    if (index === -1) return false;
    this.sinks.splice(index, 1);
    return true;
  }

  async record(input, options = {}) {
    if (!this.enabled || !this.accepting || this.closed) return false;
    const event = input instanceof SecurityEvent ? input : new SecurityEvent(this.redactor.process(input));
    const bytes = Buffer.byteLength(stableStringify(event.toJSON()));
    if (bytes > this.queueMaxBytes) {
      this.stats.dropped++;
      if (this.failClosed || this.required || options.required) {
        throw new SecurityAuditError('Security audit event exceeds the queue byte limit.', {
          code: 'SECURITY_AUDIT_EVENT_TOO_LARGE',
          details: { bytes, maxBytes: this.queueMaxBytes },
        });
      }
      return false;
    }

    const admitted = await this._admit(bytes, options);
    if (admitted === false) return false;
    this.queue.push({ event, bytes });
    this.queueBytes += bytes;
    this.stats.accepted++;
    this.stats.highWaterItems = Math.max(this.stats.highWaterItems, this.queue.length);
    this.stats.highWaterBytes = Math.max(this.stats.highWaterBytes, this.queueBytes);
    this._schedule();

    if ((this.flushOnCritical && normalizeSeverity(event.severity) === 'critical') || options.flush === true) {
      await this.flush({ signal: options.signal, required: options.required });
    }
    return event.id;
  }

  async _admit(bytes, options) {
    const fits = () => this.queue.length < this.queueMaxItems && this.queueBytes + bytes <= this.queueMaxBytes;
    if (fits()) return true;

    if (this.overflow === 'drop-new') {
      this.stats.dropped++;
      throwIfRequired(this, options, 'Security audit queue is full.', 'SECURITY_AUDIT_QUEUE_FULL');
      return false;
    }
    if (this.overflow === 'error') {
      throw new SecurityAuditError('Security audit queue is full.', { code: 'SECURITY_AUDIT_QUEUE_FULL' });
    }
    if (this.overflow === 'block') {
      await this._waitForSpace(options.signal);
      return fits() ? true : await this._admit(bytes, options);
    }

    while (!fits() && this.queue.length) {
      const removed = this.queue.shift();
      this.queueBytes = Math.max(0, this.queueBytes - removed.bytes);
      this.stats.dropped++;
    }
    throwIfRequired(this, options, 'Security audit queue overflow discarded an event.', 'SECURITY_AUDIT_QUEUE_OVERFLOW');
    return fits();
  }

  _waitForSpace(signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason instanceof Error ? signal.reason : new Error('Security audit queue wait was aborted.'));
        return;
      }
      const waiter = { resolve: null, reject: null, signal, abort: null, settled: false };
      const cleanup = () => signal?.removeEventListener?.('abort', waiter.abort);
      waiter.resolve = () => {
        if (waiter.settled) return;
        waiter.settled = true;
        cleanup();
        resolve();
      };
      waiter.reject = (error) => {
        if (waiter.settled) return;
        waiter.settled = true;
        cleanup();
        reject(error);
      };
      waiter.abort = () => {
        const index = this.waiters.indexOf(waiter);
        if (index !== -1) this.waiters.splice(index, 1);
        waiter.reject(signal.reason instanceof Error ? signal.reason : new Error('Security audit queue wait was aborted.'));
      };
      signal?.addEventListener?.('abort', waiter.abort, { once: true });
      this.waiters.push(waiter);
      void this.flush().catch((error) => {
        const index = this.waiters.indexOf(waiter);
        if (index !== -1) this.waiters.splice(index, 1);
        waiter.reject(error);
      });
    });
  }

  async flush(options = {}) {
    if (this.flushing) return await this.flushing;
    if (!this.queue.length) return { ok: true, count: 0, persisted: 0, errors: [] };

    this.flushing = this._flushBatch(options).finally(() => {
      this.flushing = null;
      this._schedule();
    });
    return await this.flushing;
  }

  async _flushBatch(options = {}) {
    clearTimeout(this.timer);
    this.timer = null;
    const batch = this.queue.splice(0, this.batchSize);
    const bytes = batch.reduce((sum, entry) => sum + entry.bytes, 0);
    this.queueBytes = Math.max(0, this.queueBytes - bytes);
    const checkpoint = this.chain?.checkpoint?.() || null;
    const entries = batch.map(({ event }) => {
      if (!this.chain) return { event: event.toJSON(), chain: null };
      const chain = this.chain.next(event);
      return {
        event: { ...event.toJSON(), previousHash: chain.previousHash, hash: chain.hash },
        chain: {
          stream: chain.stream,
          sequence: chain.sequence,
          previousHash: chain.previousHash,
          hash: chain.hash,
        },
      };
    });

    const errors = [];
    let successes = 0;
    for (const sink of this.sinks) {
      try {
        const operation = typeof sink.writeBatch === 'function'
          ? sink.writeBatch(entries)
          : Promise.all(entries.map((entry) => sink.write(entry)));
        await withTimeout(
          operation,
          this.flushTimeoutMs,
          `security audit sink ${sink.name || sink.constructor?.name}`,
          { signal: options.signal },
        );
        successes++;
      } catch (error) {
        errors.push({ sink: sink.name || sink.constructor?.name, error });
        this.stats.errors++;
      }
    }

    this.stats.flushes++;
    const required = this.failClosed || this.required || options.required === true;
    const deliveryFailed = this.sinks.length === 0 || errors.length > 0;
    if (required && deliveryFailed) {
      if (checkpoint) this.chain?.restore?.(checkpoint);
      this.queue.unshift(...batch);
      this.queueBytes += bytes;
      this.stats.retried += batch.length;
      const failure = new SecurityAuditError(
        this.sinks.length === 0
          ? 'A required security audit sink is not configured.'
          : 'One or more required security audit sinks failed.',
        {
          code: this.sinks.length === 0 ? 'SECURITY_AUDIT_SINK_REQUIRED' : 'SECURITY_AUDIT_SINK_FAILED',
          details: {
            errors: errors.map((entry) => ({ sink: entry.sink, message: entry.error?.message || String(entry.error) })),
          },
        },
      );
      this._rejectWaiters(failure);
      throw failure;
    }

    if (successes > 0) this.stats.persisted += entries.length;
    else {
      this.stats.undelivered += entries.length;
      if (checkpoint) this.chain?.restore?.(checkpoint);
    }

    this._releaseWaiters(true);
    if (this.queue.length && !this.closing) setImmediate(() => void this.flush().catch(() => {}));
    return deepFreeze({
      ok: errors.length === 0 && successes > 0,
      count: entries.length,
      persisted: successes > 0 ? entries.length : 0,
      errors: errors.map((entry) => ({ sink: entry.sink, message: entry.error?.message || String(entry.error) })),
    });
  }

  async flushAll(options = {}) {
    let count = 0;
    let persisted = 0;
    const errors = [];
    while (this.queue.length) {
      const result = await this.flush(options);
      count += result.count || 0;
      persisted += result.persisted || 0;
      errors.push(...(result.errors || []));
      if (!result.count) break;
    }
    return deepFreeze({ ok: errors.length === 0 && this.queue.length === 0, count, persisted, errors });
  }

  _releaseWaiters(hasCapacity = true) {
    if (!hasCapacity) return;
    const values = this.waiters.splice(0);
    for (const waiter of values) waiter.resolve();
  }

  _rejectWaiters(error) {
    const values = this.waiters.splice(0);
    for (const waiter of values) waiter.reject(error);
  }

  _schedule() {
    if (this.closed || this.closing || !this.enabled || this.timer || !this.flushIntervalMs || !this.queue.length) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch(() => {});
    }, this.flushIntervalMs);
    this.timer.unref?.();
  }

  async health() {
    const sinks = [];
    for (const sink of this.sinks) {
      try { sinks.push(await sink.health?.() || { ok: true, name: sink.name || sink.constructor?.name }); }
      catch (error) { sinks.push({ ok: false, name: sink.name || sink.constructor?.name, error: error?.message }); }
    }
    const ok = !this.closed && (!this.required || (sinks.length > 0 && sinks.every((sink) => sink.ok !== false)));
    return {
      ok,
      ready: ok,
      live: !this.closed,
      enabled: this.enabled,
      required: this.required,
      accepting: this.accepting,
      closing: this.closing,
      queueItems: this.queue.length,
      queueBytes: this.queueBytes,
      sinks,
      chain: this.chain?.snapshot?.() || null,
      stats: { ...this.stats },
    };
  }

  snapshot() {
    return {
      enabled: this.enabled,
      required: this.required,
      failClosed: this.failClosed,
      accepting: this.accepting,
      closing: this.closing,
      closed: this.closed,
      overflow: this.overflow,
      queueItems: this.queue.length,
      queueBytes: this.queueBytes,
      sinks: this.sinks.map((sink) => sink.name || sink.constructor?.name),
      chain: this.chain?.snapshot?.() || null,
      stats: { ...this.stats },
    };
  }

  async close() {
    if (this.closed) return;
    if (this.closing) {
      if (this.flushing) await this.flushing;
      return;
    }
    this.closing = true;
    this.accepting = false;
    clearTimeout(this.timer);
    this.timer = null;
    let failure = null;
    try {
      await this.flushAll({ required: this.required || this.failClosed });
    } catch (error) {
      failure = error;
    } finally {
      this.closed = true;
      this.closing = false;
      this._rejectWaiters(new SecurityAuditError('Security audit closed.', { code: 'SECURITY_AUDIT_CLOSED' }));
      for (const sink of [...this.sinks].reverse()) {
        try { await sink.close?.(); }
        catch (error) { failure ||= error; }
      }
    }
    if (failure) throw failure;
  }
}

function throwIfRequired(audit, options, message, code) {
  if (audit.failClosed || audit.required || options.required) throw new SecurityAuditError(message, { code });
}

export default SecurityAudit;
