"use strict";

const { maskPhone, fingerprint } = require('../support/utilities.cjs');

const SENSITIVE = /(?:secret|token|password|authorization|credential|api[-_]?key|auth[-_]?token|signature|verification[-_]?code|message|text|body)/i;
const PHONE_KEY = /(?:^|_)(?:to|from|phone|recipient|sender|number)(?:$|_)/i;

class Redactor {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxDepth = Number(options.maxDepth || 8);
  }

  redact(value, depth = 0, seen = new WeakSet()) {
    if (!this.enabled) return value;
    if (depth > this.maxDepth) return '[MaxDepth]';
    if (value == null || typeof value !== 'object') return value;
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    if (Array.isArray(value)) return value.map((item) => this.redact(item, depth + 1, seen));
    if (value instanceof Error) return { name: value.name, code: value.code, message: value.message };
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE.test(key)) out[key] = '[REDACTED]';
      else if (PHONE_KEY.test(key) && typeof item === 'string') out[key] = maskPhone(item);
      else if (key === 'idempotencyKey') out[key] = fingerprint(item);
      else out[key] = this.redact(item, depth + 1, seen);
    }
    return out;
  }
}

module.exports = { Redactor };
