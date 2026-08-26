'use strict';

export class MessageResult {
  constructor(data = {}) {
    this.id = data.id || null;
    this.messageId = data.messageId || data.id || null;
    this.provider = data.provider || null;
    this.status = data.status || 'accepted';
    this.accepted = data.accepted !== false;
    this.queued = data.queued === true;
    this.to = data.to || null;
    this.from = data.from || null;
    this.segments = Number(data.segments || 1);
    this.encoding = data.encoding || null;
    this.cost = data.cost || null;
    this.currency = data.currency || null;
    this.providerRequestId = data.providerRequestId || null;
    this.attempts = Object.freeze([...(data.attempts || [])]);
    this.raw = data.raw;
    this.metadata = Object.freeze({ ...(data.metadata || {}) });
    this.createdAt = data.createdAt || new Date();
    Object.freeze(this);
  }

  toJSON(options = {}) {
    const value = {
      id: this.id, messageId: this.messageId, provider: this.provider, status: this.status,
      accepted: this.accepted, queued: this.queued, to: this.to, from: this.from,
      segments: this.segments, encoding: this.encoding, cost: this.cost, currency: this.currency,
      providerRequestId: this.providerRequestId, attempts: this.attempts,
      metadata: this.metadata, createdAt: this.createdAt,
    };
    if (options.includeRaw) value.raw = this.raw;
    return value;
  }
}

export default MessageResult;
