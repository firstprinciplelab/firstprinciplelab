'use strict';

import { fingerprint, redact } from '../support/safe.js';

export class SecurityRedactor {
  constructor(options = {}) {
    this.options = { ...options };
    this.fingerprintKey = options.fingerprintKey || null;
    this.fingerprintFields = new Set(options.fingerprintFields || ['ip', 'email', 'phone', 'sessionId', 'tokenId', 'deviceId']);
  }

  redact(value) { return redact(value, this.options); }

  process(value, key = '') {
    if (value == null) return value;
    if (this.fingerprintFields.has(key) && (typeof value === 'string' || Buffer.isBuffer(value))) {
      return { fingerprint: fingerprint(value, { key: this.fingerprintKey, domain: `rawnode:security:redactor:${key}` }) };
    }
    if (Array.isArray(value)) return value.map((entry) => this.process(entry));
    if (value && typeof value === 'object') {
      const output = {};
      for (const [childKey, child] of Object.entries(value)) output[childKey] = this.process(child, childKey);
      return redact(output, this.options);
    }
    return redact(value, this.options);
  }
}

export default SecurityRedactor;
