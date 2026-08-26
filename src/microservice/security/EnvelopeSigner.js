'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { envelopeSigningPayload } from '../envelope/ServiceEnvelope.js';
import { stableStringify } from '../support/safe.js';
import { SignatureVerificationError } from '../errors/MicroserviceError.js';
import { ServiceTrustStore } from './ServiceTrustStore.js';

const ALGORITHM = 'hmac-sha256';
const MAX_SIGNATURE_BYTES = 128;

export class EnvelopeSigner {
  constructor(options = {}) {
    this.keyId = options.keyId || 'microservice-v1';
    this.key = options.key ? buffer(options.key) : null;
    this.minimumKeyBytes = Math.max(16, Number(options.minimumKeyBytes) || 16);
    this.trust = options.trust instanceof ServiceTrustStore
      ? options.trust
      : new ServiceTrustStore(
        options.trust || (this.key ? { [this.keyId]: this.key } : {}),
        { minimumBytes: this.minimumKeyBytes },
      );
    this.requireSignatures = options.requireSignatures === true;
    this.clockSkewMs = Math.max(0, Number(options.clockSkewMs ?? 30_000));
    this.maxAgeMs = Math.max(1, Number(options.maxAgeMs) || 300_000);
    this.replayTtlMs = Math.max(1, Number(options.replayTtlMs) || 600_000);
    this.seen = new Map();
    this.maxReplayEntries = Math.max(1, Number(options.maxReplayEntries) || 100_000);
  }

  sign(envelope, options = {}) {
    const key = options.key ? buffer(options.key) : this.key;
    const keyId = String(options.keyId || this.keyId);
    if (!key) {
      throw new SignatureVerificationError(
        'No microservice signing key is configured.',
        { code: 'MICROSERVICE_SIGNING_KEY_MISSING' },
      );
    }
    if (key.length < this.minimumKeyBytes) {
      throw new SignatureVerificationError(
        `Microservice signing keys must be at least ${this.minimumKeyBytes} bytes.`,
        { code: 'MICROSERVICE_SIGNING_KEY_WEAK', details: { minimumBytes: this.minimumKeyBytes } },
      );
    }

    const signature = {
      algorithm: ALGORITHM,
      keyId,
      signedAt: Math.trunc(Number(options.signedAt || Date.now())),
    };
    const value = createHmac('sha256', key)
      .update(stableStringify(envelopeSigningPayload(envelope, signature)))
      .digest('base64url');

    return Object.freeze({
      ...envelope,
      signature: Object.freeze({ ...signature, value }),
    });
  }

  verify(envelope, options = {}) {
    const signature = envelope?.signature;
    if (!signature) {
      if (this.requireSignatures || options.required === true) {
        throw new SignatureVerificationError(
          'A signed microservice envelope is required.',
          { code: 'MICROSERVICE_SIGNATURE_REQUIRED' },
        );
      }
      return false;
    }

    if (signature.algorithm !== ALGORITHM) {
      throw new SignatureVerificationError(
        `Unsupported signature algorithm '${signature.algorithm}'.`,
        { code: 'MICROSERVICE_SIGNATURE_ALGORITHM_INVALID' },
      );
    }
    if (!signature.keyId || !Number.isSafeInteger(Number(signature.signedAt))) {
      throw new SignatureVerificationError(
        'Microservice signature metadata is incomplete.',
        { code: 'MICROSERVICE_SIGNATURE_METADATA_INVALID' },
      );
    }
    const encoded = String(signature.value || '');
    if (!encoded || Buffer.byteLength(encoded) > MAX_SIGNATURE_BYTES) {
      throw new SignatureVerificationError(
        'Microservice signature value is invalid.',
        { code: 'MICROSERVICE_SIGNATURE_VALUE_INVALID' },
      );
    }

    const key = this.trust.resolve(signature.keyId, {
      service: envelope.sourceService || envelope.service,
    });
    if (!key) {
      throw new SignatureVerificationError(
        `Trust key '${signature.keyId}' is unavailable.`,
        { code: 'MICROSERVICE_TRUST_KEY_MISSING' },
      );
    }

    const now = Number(options.now || Date.now());
    const signedAt = Number(signature.signedAt);
    if (signedAt <= 0 || signedAt > now + this.clockSkewMs || now - signedAt > this.maxAgeMs + this.clockSkewMs) {
      throw new SignatureVerificationError(
        'Microservice signature timestamp is outside the accepted window.',
        { code: 'MICROSERVICE_SIGNATURE_STALE' },
      );
    }

    const expected = createHmac('sha256', key.secret)
      .update(stableStringify(envelopeSigningPayload(envelope)))
      .digest('base64url');
    const left = Buffer.from(expected, 'ascii');
    const right = Buffer.from(encoded, 'ascii');
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new SignatureVerificationError();
    }

    if (options.allowReplay !== true) {
      this.prune(now);
      const replayKey = `${signature.keyId}:${envelope.attemptId || envelope.id}`;
      if (this.seen.has(replayKey)) {
        throw new SignatureVerificationError(
          'Microservice envelope replay detected.',
          { code: 'MICROSERVICE_REPLAY_DETECTED' },
        );
      }
      if (this.seen.size >= this.maxReplayEntries) this.seen.delete(this.seen.keys().next().value);
      this.seen.set(replayKey, now + this.replayTtlMs);
    }

    return true;
  }

  prune(now = Date.now()) {
    for (const [key, expiresAt] of this.seen) if (expiresAt <= now) this.seen.delete(key);
  }

  snapshot() {
    return {
      keyId: this.keyId,
      configured: !!this.key,
      minimumKeyBytes: this.minimumKeyBytes,
      requireSignatures: this.requireSignatures,
      replayEntries: this.seen.size,
      trust: this.trust.snapshot(),
    };
  }
}

function buffer(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return Buffer.from(String(value || ''));
}

export default EnvelopeSigner;
