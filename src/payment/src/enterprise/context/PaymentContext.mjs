'use strict';

import { randomUUID } from 'node:crypto';

export class PaymentContext {
  constructor(values = {}) {
    this.requestId = values.requestId || randomUUID();
    this.traceId = values.traceId || this.requestId;
    this.operationId = values.operationId || randomUUID();
    this.nodeId = values.nodeId || process.env.NODE_ID || `pid-${process.pid}`;
    this.tenantId = values.tenantId ?? null;
    this.actorId = values.actorId ?? null;
    this.provider = values.provider ?? null;
    this.providerAccount = values.providerAccount ?? values.accountId ?? null;
    this.operation = values.operation ?? null;
    this.ip = values.ip ?? null;
    this.locale = values.locale ?? null;
    this.startedAt = values.startedAt || Date.now();
    this.metadata = Object.freeze({ ...(values.metadata || {}) });
    Object.freeze(this);
  }

  with(values = {}) {
    return new PaymentContext({
      ...this,
      ...values,
      metadata: { ...this.metadata, ...(values.metadata || {}) },
    });
  }

  toJSON() {
    return {
      requestId: this.requestId,
      traceId: this.traceId,
      operationId: this.operationId,
      nodeId: this.nodeId,
      tenantId: this.tenantId,
      actorId: this.actorId,
      provider: this.provider,
      providerAccount: this.providerAccount,
      operation: this.operation,
      ip: this.ip,
      locale: this.locale,
      startedAt: this.startedAt,
      metadata: this.metadata,
    };
  }
}

export default PaymentContext;
