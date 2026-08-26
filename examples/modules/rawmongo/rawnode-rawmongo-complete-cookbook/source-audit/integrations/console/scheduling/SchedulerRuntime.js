'use strict';

import { LocalMutex } from '../execution/LocalMutex.js';
import { BoundedMemoryOutput } from '../io/BoundedMemoryOutput.js';

export class SchedulerRuntime {
  constructor(options = {}) {
    this.manager = options.manager || options.runner || null;
    this.runner = options.runner || options.manager || null;
    this.schedule = options.schedule;
    if (!this.schedule) throw new TypeError('SchedulerRuntime requires a Schedule.');
    this.application = options.application || options.app || this.manager?.app || null;
    this.environment = options.environment || this.application?.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.concurrency = Math.max(1, Number(options.concurrency) || 4);
    this.tickMs = Math.max(250, Number(options.tickMs) || 1_000);
    this.lockPrefix = String(options.lockPrefix || 'rawnode:console:schedule:');
    this.history = [];
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.outputLimitBytes = Math.max(1_024, Number(options.outputLimitBytes) || 4 * 1024 * 1024);
    this.lockPrefix = String(options.lockPrefix || 'rawnode:console:schedule:');
    this.progress = options.progress || null;
    this.running = new Map();
    this.closed = false;
  }

  async runDue(input = {}) {
    this._assertOpen();
    const compatibilityDate = input instanceof Date;
    const options = compatibilityDate ? { date: input } : (input || {});
    const date = options.date instanceof Date ? options.date : new Date(options.date || Date.now());
    if (Number.isNaN(date.getTime())) throw new TypeError('Scheduler run date is invalid.');
    const environment = options.environment || this.environment;
    const events = await this.schedule.due(date, { application: this.application, environment, signal: options.signal });
    const summary = await this.runEvents(events, { ...options, date, environment });
    return compatibilityDate ? summary.results : summary;
  }

  async runEvents(events = [], options = {}) {
    this._assertOpen();
    const queue = [...events].map((event, index) => ({ event, index }));
    const results = new Array(queue.length);
    const workers = Array.from({ length: Math.min(this.concurrency, Math.max(1, queue.length)) }, async () => {
      while (queue.length) {
        throwIfAborted(options.signal, 'Scheduler aborted.');
        const item = queue.shift();
        if (!item) break;
        results[item.index] = await this.runEvent(item.event, options);
      }
    });
    await Promise.all(workers);
    const ordered = results.filter(Boolean);
    return {
      ok: ordered.every((entry) => entry.skipped || entry.result?.ok !== false),
      due: events.length,
      ran: ordered.filter((entry) => !entry.skipped).length,
      skipped: ordered.filter((entry) => entry.skipped).length,
      results: ordered,
    };
  }

  async runEvent(event, options = {}) {
    this._assertOpen();
    throwIfAborted(options.signal, 'Scheduled command aborted.');
    const lockKey = `${this.lockPrefix}${event.id}`;
    let lease = null;

    if (!event.overlap || event.oneServer) {
      const distributed = await resolveLock(this.application, lockKey, event.lock || {});
      if (distributed) {
        try {
          const acquired = typeof distributed.acquire === 'function' ? await distributed.acquire() : false;
          if (!acquired) return this._record(event, { skipped: true, reason: 'locked' });
          lease = distributed;
        } catch (error) {
          return this._record(event, { skipped: true, reason: 'lock-error', error: safeError(error) });
        }
      } else if (event.oneServer) {
        return this._record(event, { skipped: true, reason: 'distributed-lock-unavailable' });
      } else {
        try { lease = await LocalMutex.acquire(lockKey, { timeoutMs: 1, signal: options.signal, command: event.command }); }
        catch { return this._record(event, { skipped: true, reason: 'overlap' }); }
      }
    }

    const startedAt = Date.now();
    this.running.set(event.id, { event, startedAt });
    this._progress(options, 'schedule.started', { event: event.toJSON(), startedAt });
    try {
      let result; let stdout = null; let stderr = null;
      if (event.kind === 'callback') {
        result = await event.callback({
          event,
          application: this.application,
          environment: options.environment || this.environment,
          signal: options.signal,
          date: options.date,
        });
      } else {
        if (typeof this.runner?.runCommand !== 'function') throw new TypeError('Scheduled command execution requires a runner with runCommand().');
        const output = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
        const errorOutput = new BoundedMemoryOutput({ maxBytes: options.outputLimitBytes || this.outputLimitBytes });
        result = await this.runner.runCommand(event.command, event.args, {
          options: { ...(event.options || {}), ...(options.commandOptions || {}) },
          signal: options.signal,
          timeoutMs: event.timeoutMs || options.timeoutMs,
          tenant: options.tenant,
          correlationId: options.correlationId,
          setProcessExitCode: false,
          noInteraction: true,
          format: options.format || 'json',
          output,
          errorOutput,
        });
        stdout = output.snapshot();
        stderr = errorOutput.snapshot();
      }
      const entry = this._record(event, {
        skipped: false,
        durationMs: Date.now() - startedAt,
        result: result?.toJSON?.() || result,
        stdout,
        stderr,
      });
      this._progress(options, 'schedule.completed', entry);
      return entry;
    } catch (error) {
      const entry = this._record(event, {
        skipped: false,
        durationMs: Date.now() - startedAt,
        result: { ok: false, error: safeError(error) },
      });
      this._progress(options, 'schedule.failed', entry);
      return entry;
    } finally {
      this.running.delete(event.id);
      try { await lease?.release?.(); } catch {}
    }
  }

  _progress(options, event, payload) {
    const bus = options.progress || this.progress;
    const correlationId = options.correlationId || `schedule:${payload?.event?.id || payload?.event?.event?.id || 'run'}`;
    try { bus?.publish?.(correlationId, event, payload); } catch {}
  }

  _record(event, value) {
    const entry = Object.freeze({ at: new Date().toISOString(), event: event.toJSON(), ...value });
    if (this.historyLimit > 0) {
      this.history.push(entry);
      if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    }
    return entry;
  }

  snapshot() {
    return {
      closed: this.closed,
      running: [...this.running.values()].map((entry) => ({ event: entry.event.toJSON(), startedAt: entry.startedAt })),
      history: structuredClone(this.history),
    };
  }

  close() { this.closed = true; this.running.clear(); return Promise.resolve(); }
  _assertOpen() { if (this.closed) throw new Error('Scheduler runtime is closed.'); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

async function resolveLock(app, key, options) {
  for (const binding of ['cache', 'cache.manager', 'redis.cache']) {
    let service = null;
    try { service = await (app?.resolveAsync?.(binding) ?? app?.resolve?.(binding)); } catch {}
    if (!service) continue;
    if (typeof service.lock === 'function') return service.lock(key, options.ttl || '1h', options);
    if (typeof service.createLock === 'function') return service.createLock(key, options.ttl || '1h', options);
  }
  return null;
}
function throwIfAborted(signal, message) { if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new DOMException(message, 'AbortError'); }
function safeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
export default SchedulerRuntime;
