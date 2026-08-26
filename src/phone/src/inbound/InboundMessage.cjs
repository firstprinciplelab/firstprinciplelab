"use strict";

const { createId, serializeForStore } = require('../support/utilities.cjs');

class InboundMessage {
  constructor(input = {}) {
    this.id = String(input.id || createId('inbound'));
    this.provider = String(input.provider || 'unknown');
    this.providerMessageId = input.providerMessageId == null ? null : String(input.providerMessageId);
    this.from = input.from == null ? null : String(input.from);
    this.to = input.to == null ? null : String(input.to);
    this.body = String(input.body ?? input.text ?? '');
    this.mediaUrls = Object.freeze([...(input.mediaUrls || input.media || [])].map(String));
    this.receivedAt = input.receivedAt instanceof Date ? new Date(input.receivedAt) : new Date(input.receivedAt || Date.now());
    this.tenantId = input.tenantId == null ? null : String(input.tenantId);
    this.metadata = Object.freeze(serializeForStore(input.metadata || {}));
    this.raw = serializeForStore(input.raw ?? input);
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id,
      provider: this.provider,
      providerMessageId: this.providerMessageId,
      from: this.from,
      to: this.to,
      body: this.body,
      mediaUrls: [...this.mediaUrls],
      receivedAt: this.receivedAt.toISOString(),
      tenantId: this.tenantId,
      metadata: serializeForStore(this.metadata),
      raw: serializeForStore(this.raw),
    };
  }
}

module.exports = { InboundMessage };
