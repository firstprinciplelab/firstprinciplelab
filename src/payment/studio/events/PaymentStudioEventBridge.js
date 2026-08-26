'use strict';

import { clone, randomId, redact, safeError } from '../support/index.js';

export class PaymentStudioEventBridge {
  constructor(options = {}) { this.events = options.events || null; this.logger = options.logger || console; this.prefix = options.prefix || 'payment:'; }
  setEvents(events) { this.events = events; return this; }
  async emit(name, payload = {}, options = {}) { const event = String(name).startsWith(this.prefix) ? String(name) : `${this.prefix}${name}`; const envelope = { schemaVersion: 1, eventId: options.eventId || randomId('evt'), event, paymentId: payload.paymentId || payload.transactionId || null, operationId: payload.operationId || null, receiptId: payload.receiptId || null, provider: payload.provider || null, tenantId: payload.tenantId || null, correlationId: payload.correlationId || null, idempotencyKeyHash: payload.idempotencyKeyHash || null, attempt: payload.attempt || null, durationMs: payload.durationMs || null, timestamp: new Date().toISOString(), data: redact(clone(payload.data || payload), { redactEmail: true }) }; try { if (typeof this.events?.dispatch === 'function') await this.events.dispatch(event, envelope); else if (typeof this.events?.emit === 'function') this.events.emit(event, envelope); } catch (error) { this.logger?.warn?.('[PaymentStudioEventBridge] event dispatch failed', safeError(error)); } return envelope; }
}
export default PaymentStudioEventBridge;
