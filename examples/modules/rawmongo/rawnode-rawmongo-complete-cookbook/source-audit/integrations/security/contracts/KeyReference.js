'use strict';

import { deepFreeze, fingerprint, redact, sanitizeIdentifier } from '../support/safe.js';

export class KeyReference {
  constructor(input = {}, options = {}) {
    this.id = sanitizeIdentifier(input.id || input.kid || `${input.module || 'security'}:${input.purpose || 'key'}`, 'key', 256);
    this.module = sanitizeIdentifier(input.module || 'security', 'security', 128);
    this.purpose = sanitizeIdentifier(input.purpose || 'unspecified', 'unspecified', 128);
    this.algorithm = input.algorithm || null;
    this.primary = input.primary === true;
    this.active = input.active !== false;
    this.createdAt = input.createdAt || null;
    this.notBefore = input.notBefore || null;
    this.expiresAt = input.expiresAt || null;
    this.rotatedAt = input.rotatedAt || null;
    this.bytes = Number.isFinite(Number(input.bytes)) ? Number(input.bytes) : byteLength(input.secret || input.key || input.value);
    this.fingerprint = input.fingerprint || (input.secret || input.key || input.value
      ? fingerprint(input.secret || input.key || input.value, { key: options.fingerprintKey, domain: `rawnode:security:key:${this.purpose}` })
      : null);
    this.metadata = deepFreeze(redact(input.metadata || {}));
    Object.freeze(this);
  }

  toJSON() { return { ...this }; }
}

function byteLength(value) {
  if (value == null) return null;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value));
}

export default KeyReference;
