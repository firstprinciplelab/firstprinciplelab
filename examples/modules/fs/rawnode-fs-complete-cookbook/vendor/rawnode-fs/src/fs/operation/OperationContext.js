'use strict';

import { randomUUID } from 'node:crypto';
import { OperationDeadline } from './Deadline.js';
import { DeliveryState, monotonicDelivery } from './DeliveryState.js';

export const RNFS_OPERATION_CONTEXT = Symbol.for('rawnode.fs.operationContext');

function cleanId(value, fallback = null) {
  const text = value == null ? '' : String(value).trim();
  return text || fallback;
}

function actorId(input = {}) {
  const auth = input.authContext || input.auth || {};
  return cleanId(input.principalId || input.actorId || auth.userId || auth.id || auth.sub, null);
}

export class OperationContext {
  constructor(input = {}, defaults = {}) {
    const parent = input.parent instanceof OperationContext ? input.parent : defaults.parent || null;
    this.operationId = cleanId(input.operationId || input.id, randomUUID());
    this.parentOperationId = cleanId(input.parentOperationId, parent?.operationId || null);
    this.rootOperationId = cleanId(input.rootOperationId, parent?.rootOperationId || parent?.operationId || this.operationId);
    this.correlationId = cleanId(input.correlationId || input.requestId, parent?.correlationId || this.operationId);
    this.requestId = cleanId(input.requestId, parent?.requestId || null);
    this.operation = cleanId(input.operation || input.name || defaults.operation, 'unknown');
    this.subject = input.subject ?? defaults.subject ?? null;
    this.mount = cleanId(input.mount || defaults.mount, null);
    this.tenantId = cleanId(input.tenantId || input.tenant || input.authContext?.tenantId, parent?.tenantId || null);
    this.principalId = actorId(input) || parent?.principalId || null;
    this.idempotencyKey = cleanId(input.idempotencyKey, parent?.idempotencyKey || null);
    this.attempt = Math.max(1, Number(input.attempt || defaults.attempt || 1));
    this.internal = input.internal === true || defaults.internal === true;
    this.mutation = input.mutation === true || defaults.mutation === true;
    this.createdAt = Number(input.createdAt || Date.now());
    this.startedAt = null;
    this.completedAt = null;
    this.queueDurationMs = 0;
    this.durationMs = 0;
    this.delivery = DeliveryState.NOT_ADMITTED;
    this.outcome = 'pending';
    this.error = null;
    this.bytesReserved = Math.max(0, Number(input.bytesReserved || defaults.bytesReserved || 0));
    this.bytesTransferred = 0;
    this.metadata = Object.freeze({ ...(parent?.metadata || {}), ...(defaults.metadata || {}), ...(input.metadata || {}) });
    this.deadline = input.deadline instanceof OperationDeadline
      ? input.deadline
      : new OperationDeadline({
          startedAt: this.createdAt,
          deadlineAt: input.deadlineAt ?? defaults.deadlineAt ?? parent?.deadline?.deadlineAt,
          timeoutMs: input.timeoutMs ?? defaults.timeoutMs,
          signals: [input.signal, defaults.signal, parent?.signal].filter(Boolean),
        });
    this.signal = this.deadline.signal;
    this._ownsDeadline = !(input.deadline instanceof OperationDeadline) && !parent;
    this._parent = parent;
    this._lease = null;
    this._closed = false;
  }

  child(input = {}) {
    return new OperationContext({
      ...input,
      parent: this,
      signal: input.signal,
      deadline: this.deadline,
      rootOperationId: this.rootOperationId,
      correlationId: input.correlationId || this.correlationId,
      tenantId: input.tenantId || this.tenantId,
      principalId: input.principalId || this.principalId,
      idempotencyKey: input.idempotencyKey || this.idempotencyKey,
      internal: input.internal !== false,
    });
  }

  markDelivery(state) {
    this.delivery = monotonicDelivery(this.delivery, state);
    return this.delivery;
  }

  admitted(waitedMs = 0) {
    this.queueDurationMs = Math.max(0, Number(waitedMs) || 0);
    this.markDelivery(this.queueDurationMs > 0 ? DeliveryState.QUEUED : DeliveryState.ADMITTED);
    this.startedAt ||= Date.now();
    this.markDelivery(DeliveryState.ADMITTED);
    return this;
  }

  executing() {
    this.startedAt ||= Date.now();
    this.markDelivery(DeliveryState.EXECUTING);
    return this;
  }

  addBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value > 0) this.bytesTransferred += value;
    return this.bytesTransferred;
  }

  succeed() {
    this.markDelivery(DeliveryState.ACKNOWLEDGED);
    this.outcome = 'success';
    this.completedAt = Date.now();
    this.durationMs = Math.max(0, this.completedAt - (this.startedAt || this.createdAt));
    return this;
  }

  fail(error) {
    if (this.signal.aborted && this.delivery !== DeliveryState.OUTCOME_UNKNOWN) {
      this.markDelivery(DeliveryState.CANCELLED);
    }
    this.outcome = 'error';
    this.error = error || null;
    this.completedAt = Date.now();
    this.durationMs = Math.max(0, this.completedAt - (this.startedAt || this.createdAt));
    return this;
  }

  toJSON(options = {}) {
    return {
      schemaVersion: 1,
      operationId: this.operationId,
      parentOperationId: this.parentOperationId,
      rootOperationId: this.rootOperationId,
      correlationId: this.correlationId,
      requestId: this.requestId,
      operation: this.operation,
      subject: options.includeSubject === true ? this.subject : undefined,
      mount: this.mount,
      tenantId: this.tenantId,
      principalId: this.principalId,
      attempt: this.attempt,
      internal: this.internal,
      mutation: this.mutation,
      delivery: this.delivery,
      outcome: this.outcome,
      queueDurationMs: this.queueDurationMs,
      durationMs: this.durationMs,
      bytesReserved: this.bytesReserved,
      bytesTransferred: this.bytesTransferred,
      createdAt: new Date(this.createdAt).toISOString(),
      startedAt: this.startedAt ? new Date(this.startedAt).toISOString() : null,
      completedAt: this.completedAt ? new Date(this.completedAt).toISOString() : null,
      deadlineAt: this.deadline.deadlineAt ? new Date(this.deadline.deadlineAt).toISOString() : null,
      metadata: this.metadata,
    };
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    if (this._ownsDeadline) this.deadline.dispose();
  }
}

export function getOperationContext(value) {
  if (value instanceof OperationContext) return value;
  return value?.[RNFS_OPERATION_CONTEXT] instanceof OperationContext
    ? value[RNFS_OPERATION_CONTEXT]
    : value?.operationContext instanceof OperationContext
      ? value.operationContext
      : null;
}

export function withOperationContext(base = {}, operation) {
  const context = base && typeof base === 'object' ? Object.create(base) : {};
  Object.defineProperty(context, RNFS_OPERATION_CONTEXT, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: operation,
  });
  Object.defineProperty(context, 'operationContext', {
    configurable: false,
    enumerable: false,
    writable: false,
    value: operation,
  });
  return context;
}

export default OperationContext;
