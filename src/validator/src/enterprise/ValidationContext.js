'use strict';

const { randomUUID } = require('node:crypto');
const { ValidationAbortError } = require('./errors');
const { parseDurationMs } = require('./support');

class ValidationContext {
  constructor(input = {}, defaults = {}) {
    const source = input && typeof input === 'object' ? input : Object.create(null);
    this.id = source.id || source.requestId || randomUUID();
    this.requestId = source.requestId || this.id;
    this.tenantId = source.tenantId ?? source.tenant?.id ?? defaults.tenantId ?? null;
    this.teamId = source.teamId ?? source.team?.id ?? defaults.teamId ?? null;
    this.user = source.user ?? defaults.user ?? null;
    this.guard = source.guard ?? defaults.guard ?? null;
    this.transport = source.transport ?? defaults.transport ?? 'application';
    this.locale = source.locale ?? defaults.locale ?? 'en';
    this.services = source.services ?? defaults.services ?? Object.create(null);
    this.adapters = source.adapters ?? defaults.adapters ?? Object.create(null);
    this.meta = source.meta ?? Object.create(null);
    this.signal = source.signal ?? defaults.signal ?? null;
    const deadlineMs = parseDurationMs(source.deadlineMs ?? defaults.deadlineMs, 0);
    this.deadlineAt = source.deadlineAt || (deadlineMs > 0 ? Date.now() + deadlineMs : 0);
  }

  remainingMs() {
    if (!this.deadlineAt) return Infinity;
    return Math.max(0, this.deadlineAt - Date.now());
  }

  ensureActive() {
    if (this.signal?.aborted) {
      throw new ValidationAbortError('Validation was aborted by its AbortSignal.', { cause: this.signal.reason });
    }
    if (this.deadlineAt && Date.now() >= this.deadlineAt) {
      throw new ValidationAbortError('Validation deadline exceeded.', {
        code: 'VALIDATION_DEADLINE_EXCEEDED',
        status: 504,
        details: { deadlineAt: this.deadlineAt },
      });
    }
  }

  adapter(name) {
    return this.adapters?.[name] ?? this.services?.[name] ?? null;
  }

  child(overrides = {}) {
    return new ValidationContext({
      ...this,
      ...overrides,
      id: overrides.id || this.id,
      requestId: overrides.requestId || this.requestId,
    });
  }
}

module.exports = { ValidationContext };


