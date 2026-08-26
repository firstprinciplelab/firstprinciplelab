'use strict';

import {
  clone,
  deepFreeze,
  randomId,
  recipientHash,
  sha256,
  stableStringify,
} from '../support/index.js';

/**
 * Immutable, provider-neutral snapshot admitted to Phone delivery.
 *
 * Raw recipient values and raw idempotency keys are intentionally discarded;
 * only keyed/plain hashes are retained according to the configured policy.
 */
export class PhoneMessageSnapshot {
  constructor(options = {}) {
    const createdAt = options.createdAt || new Date().toISOString();
    const body = String(options.body || '');
    const recipients = Array.isArray(options.recipients)
      ? options.recipients
      : options.recipients == null
        ? []
        : [options.recipients];
    const tenantId = options.tenantId || options.tenant || null;
    const idempotencyKeyHash = options.idempotencyKey
      ? sha256(String(options.idempotencyKey))
      : options.idempotencyKeyHash || null;
    const deterministicIdentity = idempotencyKeyHash
      ? sha256(`${tenantId || 'global'}:${idempotencyKeyHash}`).slice(0, 32)
      : null;

    this.schemaVersion = Number(options.schemaVersion || 1);
    this.id = options.id
      || (deterministicIdentity
        ? `phone_snapshot_${deterministicIdentity}`
        : randomId('phone_snapshot'));
    this.messageId = options.messageId || null;
    this.definition = options.definition || null;
    this.definitionVersion = Number(options.definitionVersion || 1);
    this.templateChecksum = options.templateChecksum || null;
    this.bodyChecksum = options.bodyChecksum || sha256(body);
    this.body = body;
    this.encoding = options.encoding || null;
    this.segments = Math.max(0, Number(options.segments) || 0);
    this.segmentMetadata = deepFreeze(clone(options.segmentMetadata || {}));
    this.category = options.category || 'transactional';
    this.channel = options.channel || 'sms';
    this.tenantId = tenantId;
    this.locale = options.locale || null;
    this.provider = options.provider || null;
    this.recipientHashes = Object.freeze(recipients.map((value) => (
      recipientHash(value, options.recipientHashSecret || '')
    )));
    this.idempotencyKeyHash = idempotencyKeyHash;
    this.expiresAt = options.expiresAt || null;
    this.policy = deepFreeze(clone(options.policy || {}));
    this.metadata = deepFreeze(clone(options.metadata || {}));
    this.createdAt = createdAt;
    this.integrity = options.integrity || options.digest || sha256(stableStringify(this.payload()));
    this.digest = this.integrity;

    deepFreeze(this);
  }

  payload() {
    return {
      schemaVersion: this.schemaVersion,
      id: this.id,
      messageId: this.messageId,
      definition: this.definition,
      definitionVersion: this.definitionVersion,
      templateChecksum: this.templateChecksum,
      bodyChecksum: this.bodyChecksum,
      body: this.body,
      encoding: this.encoding,
      segments: this.segments,
      segmentMetadata: this.segmentMetadata,
      category: this.category,
      channel: this.channel,
      tenantId: this.tenantId,
      locale: this.locale,
      provider: this.provider,
      recipientHashes: this.recipientHashes,
      idempotencyKeyHash: this.idempotencyKeyHash,
      expiresAt: this.expiresAt,
      policy: this.policy,
      metadata: this.metadata,
      createdAt: this.createdAt,
    };
  }

  verify() {
    return sha256(stableStringify(this.payload())) === this.integrity;
  }

  toJSON(options = {}) {
    const value = {
      ...this.payload(),
      integrity: this.integrity,
      digest: this.digest,
    };
    if (options.includeBody !== true) value.body = '[redacted]';
    return clone(value);
  }
}

export default PhoneMessageSnapshot;
