'use strict';

import { randomUUID } from 'node:crypto';
import { safeResolve } from '../support/values.js';

export class CommandContext {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.app = this.application;
    this.container = options.container || this.application?.container || this.application || null;
    this.registry = options.registry || null;
    this.descriptor = options.descriptor || null;
    this.command = this.descriptor?.meta?.name || this.descriptor?.name || options.command || null;
    this.input = options.input || null;
    this.io = options.io || null;
    this.signal = options.signal || null;
    this.deadline = options.deadline || null;
    this.logger = options.logger || safeResolve(this.application, 'logger', console) || console;
    this.events = options.events || safeResolve(this.application, 'events', null);
    this.metrics = options.metrics || safeResolve(this.application, 'console.metrics', null);
    this.audit = options.audit || safeResolve(this.application, 'console.audit', null);
    this.flightRecorder = options.flightRecorder || safeResolve(this.application, 'console.flight-recorder', null);
    this.progressBus = options.progressBus || safeResolve(this.application, 'console.progress', null);
    this.correlationId = options.correlationId || randomUUID();
    this.tenant = options.tenant ?? this.input?.option?.('tenant', null) ?? null;
    this.environment = options.environment || this.application?.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.workingDirectory = options.workingDirectory || options.cwd || process.cwd();
    this.startedAt = options.startedAt || new Date();
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    this.instance = null;
    this.services = Object.freeze({});
    Object.seal(this);
  }

  resolve(key, fallback = null) {
    try { return this.application?.resolve?.(key) ?? this.container?.resolve?.(key) ?? fallback; }
    catch { return fallback; }
  }

  async resolveAsync(key, fallback = null) {
    try {
      if (typeof this.application?.resolveAsync === 'function') return await this.application.resolveAsync(key, { signal: this.signal });
      if (typeof this.container?.resolveAsync === 'function') return await this.container.resolveAsync(key, { signal: this.signal });
      return this.resolve(key, fallback);
    } catch { return fallback; }
  }

  event(event, payload = {}) { return this.emit(event, payload); }
  progress(event = 'progress', payload = {}) {
    return this.progressBus?.publish?.(this.correlationId, event, {
      command: this.command, tenant: this.tenant, ...payload,
    }) ?? null;
  }
  reportProgress(event = 'progress', payload = {}) { return this.progress(event, payload); }
  emit(event, payload = {}) {
    const value = { command: this.command, correlationId: this.correlationId, tenant: this.tenant, ...payload };
    try {
      if (typeof this.events?.dispatch === 'function') return this.events.dispatch(event, value);
      if (typeof this.events?.emit === 'function') return this.events.emit(event, value);
    } catch {}
    return undefined;
  }

  throwIfAborted() {
    if (!this.signal?.aborted) return;
    if (this.signal.reason instanceof Error) throw this.signal.reason;
    throw new DOMException('Command aborted.', 'AbortError');
  }
}

export default CommandContext;
