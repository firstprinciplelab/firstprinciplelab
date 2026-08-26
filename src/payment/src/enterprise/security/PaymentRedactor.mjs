'use strict';

import { sha256 } from '../support/stable.mjs';

const DEFAULT_SENSITIVE = /(?:authorization|api[_-]?key|secret|password|passwd|token|source|client[_-]?secret|private[_-]?key|card(?:_?number)?|cvc|cvv|pan|routing|account[_-]?number|iban)/i;

export class PaymentRedactor {
  constructor(options = {}) {
    this.sensitive = options.sensitivePattern || DEFAULT_SENSITIVE;
    this.replacement = options.replacement || '[REDACTED]';
    this.maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 16;
    this.maxStringBytes = Number.isInteger(options.maxStringBytes) ? options.maxStringBytes : 4_096;
  }

  redact(value) {
    const seen = new WeakMap();
    return this.#walk(value, 0, seen, '');
  }

  #walk(value, depth, seen, key) {
    if (this.sensitive.test(key)) return this.replacement;
    if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'bigint') return value.toString();
    if (typeof value === 'string') {
      if (Buffer.byteLength(value) <= this.maxStringBytes) return value;
      return `${value.slice(0, 512)}…[TRUNCATED:${Buffer.byteLength(value)} bytes]`;
    }
    if (depth >= this.maxDepth) return '[MAX_DEPTH]';
    if (typeof value !== 'object') return String(value);
    if (seen.has(value)) return `[CIRCULAR:${seen.get(value)}]`;
    seen.set(value, key || '$');

    if (value instanceof Error) {
      return {
        name: value.name,
        code: value.code,
        message: value.message,
        status: value.status,
        retryable: value.retryable,
      };
    }
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      return `[BYTES:${value.byteLength ?? value.length}]`;
    }
    if (Array.isArray(value)) return value.map((item, index) => this.#walk(item, depth + 1, seen, `${key}[${index}]`));

    const output = Object.create(null);
    for (const [childKey, childValue] of Object.entries(value)) {
      output[childKey] = this.#walk(childValue, depth + 1, seen, childKey);
    }
    return output;
  }

  hash(value) {
    return sha256(String(value || '')).slice(0, 24);
  }
}

export default PaymentRedactor;
