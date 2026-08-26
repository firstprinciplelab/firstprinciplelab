'use strict';

import { randomUUID } from 'node:crypto';

export class PaymentAudit {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.sink = options.sink || null;
    this.logger = options.logger || null;
    this.redactor = options.redactor || null;
    this.historyLimit = Math.max(0, Number(options.historyLimit ?? 1_000));
    this.history = [];
  }

  async record(action, data = {}) {
    if (!this.enabled) return null;
    const entry = Object.freeze({
      id: data.id || randomUUID(),
      action: String(action),
      actorId: data.actorId ?? null,
      tenantId: data.tenantId ?? null,
      paymentId: data.paymentId ?? null,
      provider: data.provider ?? null,
      traceId: data.traceId ?? null,
      outcome: data.outcome || 'unknown',
      metadata: this.redactor?.redact ? this.redactor.redact(data.metadata || null) : (data.metadata || null),
      occurredAt: data.occurredAt || new Date().toISOString(),
    });
    if (this.historyLimit > 0) {
      this.history.push(entry);
      while (this.history.length > this.historyLimit) this.history.shift();
    }
    try {
      if (typeof this.sink === 'function') await this.sink(entry);
      else if (typeof this.sink?.append === 'function') await this.sink.append(entry);
      else if (typeof this.sink?.record === 'function') await this.sink.record(entry);
    } catch (error) {
      this.logger?.error?.('audit sink failed', { error: error?.message || String(error), action });
    }
    return entry;
  }

  snapshot() { return { enabled: this.enabled, retained: this.history.length, historyLimit: this.historyLimit }; }
}

export default PaymentAudit;
