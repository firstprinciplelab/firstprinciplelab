
'use strict';

import { safeClone } from '../support/utilities.mjs';

export const DELIVERY_STATUS = Object.freeze({
  CREATED: 'created', QUEUED: 'queued', SENDING: 'sending', ACCEPTED: 'accepted',
  SENT: 'sent', DELIVERED: 'delivered', UNDELIVERED: 'undelivered', FAILED: 'failed',
  AMBIGUOUS: 'ambiguous', CANCELLED: 'cancelled', EXPIRED: 'expired', SKIPPED: 'skipped',
});

export class MessageResult {
  constructor(input = {}) {
    this.messageId = input.messageId || null;
    this.providerMessageId = input.providerMessageId || null;
    this.provider = input.provider || null;
    this.status = input.status || DELIVERY_STATUS.ACCEPTED;
    this.accepted = input.accepted !== false && [DELIVERY_STATUS.ACCEPTED, DELIVERY_STATUS.SENT, DELIVERY_STATUS.DELIVERED].includes(this.status);
    this.ok = input.ok ?? (this.accepted || this.status === DELIVERY_STATUS.QUEUED);
    this.queued = input.queued === true || this.status === DELIVERY_STATUS.QUEUED;
    this.ambiguous = input.ambiguous === true || this.status === DELIVERY_STATUS.AMBIGUOUS;
    this.attempts = Object.freeze(safeClone(input.attempts || []));
    this.raw = input.raw;
    this.cost = input.cost || null;
    this.currency = input.currency || null;
    this.segments = Number(input.segments || 1);
    this.encoding = input.encoding || null;
    this.createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
    this.acceptedAt = input.acceptedAt ? new Date(input.acceptedAt) : (this.accepted ? new Date() : null);
    this.metadata = Object.freeze(safeClone(input.metadata || {}));
    Object.freeze(this);
  }

  with(changes = {}) {
    return new MessageResult({
      messageId: this.messageId, providerMessageId: this.providerMessageId, provider: this.provider,
      status: this.status, ok: this.ok, accepted: this.accepted, queued: this.queued, ambiguous: this.ambiguous,
      attempts: this.attempts, raw: this.raw, cost: this.cost, currency: this.currency,
      segments: this.segments, encoding: this.encoding, createdAt: this.createdAt, acceptedAt: this.acceptedAt,
      metadata: this.metadata, ...changes,
    });
  }

  toJSON(options = {}) {
    const output = {
      messageId: this.messageId, providerMessageId: this.providerMessageId, provider: this.provider,
      status: this.status, ok: this.ok, accepted: this.accepted, queued: this.queued, ambiguous: this.ambiguous,
      attempts: safeClone(this.attempts), cost: this.cost, currency: this.currency,
      segments: this.segments, encoding: this.encoding,
      createdAt: this.createdAt.toISOString(), acceptedAt: this.acceptedAt?.toISOString() || null,
      metadata: safeClone(this.metadata),
    };
    if (options.includeRaw === true) output.raw = this.raw;
    return output;
  }
}

export default MessageResult;
