'use strict';

const { randomUUID } = require('node:crypto');
const { redact } = require('../support');

class MailEventBridge {
  constructor(options = {}) {
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.prefix = options.prefix || 'mail';
    this.includeRecipients = options.includeRecipients === true;
    this.includeBodies = options.includeBodies === true;
    this.boundQueue = null;
    this.listeners = [];
  }

  envelope(type, payload = {}, context = {}) {
    return Object.freeze({
      schemaVersion: 1,
      eventId: context.eventId || randomUUID(),
      type: `${this.prefix}:${String(type || 'event').replace(/^mail:/, '')}`,
      messageId: context.messageId || payload.messageId || payload.id || null,
      mailable: context.mailable || payload.mailable || null,
      category: context.category || payload.category || null,
      provider: context.provider || payload.provider || null,
      tenantId: context.tenantId || payload.tenantId || payload.tenant || null,
      correlationId: context.correlationId || payload.correlationId || null,
      idempotencyKey: context.idempotencyKey || payload.idempotencyKey || null,
      attempt: Number(context.attempt ?? payload.attempt ?? 0) || 0,
      durationMs: Number(context.durationMs ?? payload.durationMs ?? 0) || 0,
      timestamp: context.timestamp || new Date().toISOString(),
      payload: redact(payload, {
        redactRecipients: !this.includeRecipients,
        redactBodies: !this.includeBodies,
      }),
    });
  }

  async dispatch(type, payload = {}, context = {}) {
    const envelope = this.envelope(type, payload, context);
    try { await Promise.resolve(this.events?.dispatch?.(envelope.type, envelope)); }
    catch (error) { this.logger?.debug?.(`[MailEventBridge] dispatch ${envelope.type} failed`, error); }
    return envelope;
  }

  bindQueue(queue) {
    if (!queue || typeof queue.on !== 'function' || this.boundQueue === queue) return this;
    this.unbindQueue();
    this.boundQueue = queue;
    const events = ['enqueued', 'scheduled', 'dispatch', 'ack', 'nack', 'retry', 'dead-letter', 'provider-limit', 'error', 'drain', 'idle', 'saturated'];
    for (const eventName of events) {
      const listener = (...args) => { void this.dispatch(`queue:${eventName}`, { args }); };
      queue.on(eventName, listener);
      this.listeners.push({ eventName, listener });
    }
    return this;
  }

  unbindQueue() {
    if (this.boundQueue) for (const { eventName, listener } of this.listeners) this.boundQueue.off?.(eventName, listener);
    this.boundQueue = null;
    this.listeners = [];
  }

  close() { this.unbindQueue(); }
}

module.exports = MailEventBridge;
module.exports.MailEventBridge = MailEventBridge;
