'use strict';

import { clone, randomId, redact, safeError } from '../support/index.js';

export class PhoneStudioEventBridge {
  constructor(options = {}) { this.events = options.events || null; this.logger = options.logger || null; this.history = []; this.historyLimit = Number(options.historyLimit) || 256; }
  setEvents(events) { this.events = events; return this; }
  async dispatch(name, payload = {}, options = {}) { return await this.emit(name, payload, options); }
  async emit(name, payload = {}, options = {}) {
    const event = Object.freeze({ eventId: randomId('phone_evt'), name: String(name), occurredAt: new Date().toISOString(), definition: payload.definition || null, messageId: payload.messageId || payload.id || null, provider: payload.provider || null, category: payload.category || null, channel: payload.channel || null, tenantId: payload.tenantId || payload.tenant || null, correlationId: payload.correlationId || null, idempotencyKeyHash: payload.idempotencyKeyHash || null, attempt: payload.attempt || null, durationMs: payload.durationMs || null, payload: redact(clone(payload), { includeRecipients: false, includeVerification: false }) });
    this.history.push(event); if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    try {
      if (typeof this.events?.dispatch === 'function') await this.events.dispatch(name, event, options);
      else if (typeof this.events?.emit === 'function') this.events.emit(name, event);
      else if (typeof this.events?.publish === 'function') await this.events.publish(name, event, options);
    } catch (error) { this.logger?.warn?.('[PhoneStudioEventBridge] event dispatch failed', safeError(error)); if (options.failFast) throw error; }
    return event;
  }
  snapshot() { return { connected: !!this.events, history: this.history.slice() }; }
}
export default PhoneStudioEventBridge;
