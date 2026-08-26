'use strict';

export class PaymentResult {
  constructor(data = {}, options = {}) {
    this.success = data.success === true;
    this.provider = data.provider || null;
    this.operation = data.operation || null;
    this.id = data.id || null;
    this.status = data.status || (this.success ? 'succeeded' : 'failed');
    this.amount = data.amount ?? null;
    this.currency = data.currency ? String(data.currency).toUpperCase() : null;
    this.customerId = data.customerId || null;
    this.paymentMethodId = data.paymentMethodId || null;
    this.providerRequestId = data.providerRequestId || null;
    this.operationId = data.operationId || null;
    this.traceId = data.traceId || null;
    this.tenantId = data.tenantId ?? null;
    this.attempts = Number.isInteger(data.attempts) ? data.attempts : 1;
    this.durationMs = Number.isFinite(data.durationMs) ? data.durationMs : null;
    this.idempotencyReplayed = data.idempotencyReplayed === true;
    this.createdAt = data.createdAt || new Date().toISOString();
    this.raw = data.raw;
    this.metadata = data.metadata || null;
    if (options.freeze === true) Object.freeze(this);
  }

  with(values = {}, options = {}) {
    return new PaymentResult({ ...this, ...values }, options);
  }

  toJSON(options = {}) {
    const value = {
      success: this.success,
      provider: this.provider,
      operation: this.operation,
      id: this.id,
      status: this.status,
      amount: this.amount,
      currency: this.currency,
      customerId: this.customerId,
      paymentMethodId: this.paymentMethodId,
      providerRequestId: this.providerRequestId,
      operationId: this.operationId,
      traceId: this.traceId,
      tenantId: this.tenantId,
      attempts: this.attempts,
      durationMs: this.durationMs,
      idempotencyReplayed: this.idempotencyReplayed,
      createdAt: this.createdAt,
      metadata: this.metadata,
    };
    if (options.includeRaw === true) value.raw = this.raw;
    return value;
  }
}

export default PaymentResult;
