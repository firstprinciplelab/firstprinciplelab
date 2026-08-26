'use strict';

const SENSITIVE = /(?:authorization|api[_-]?key|secret|password|token|source|card|cvc|cvv|pan)/i;

class LegacyLogger {
  static configure(options = {}) { this.options = { ...(this.options || {}), ...options }; }
  static logInfo(message, metadata) { this.#write('info', message, metadata); }
  static logError(message, error) { this.#write('error', message, error); }
  static logTransaction(operation, status, details) { this.#write('info', `Payment ${operation}: ${status}`, details); }
  static #write(level, message, metadata) {
    const options = this.options || {};
    const target = options.logger;
    const safe = redact(metadata);
    if (target && typeof target[level] === 'function') return target[level](message, safe);
    if (level === 'error' && process.env.PAYMENT_LOG_ERRORS !== 'false') console.error(message, safe || '');
    else if (process.env.PAYMENT_LOG_INFO === 'true') console.log(message, safe || '');
  }
}

function redact(value, depth = 0, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (depth > 12 || seen.has(value)) return '[REDACTED]';
  seen.add(value);
  if (value instanceof Error) return { name: value.name, code: value.code, message: value.message, statusCode: value.statusCode };
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1, seen));
  const output = {};
  for (const [key, item] of Object.entries(value)) output[key] = SENSITIVE.test(key) ? '[REDACTED]' : redact(item, depth + 1, seen);
  return output;
}

module.exports = LegacyLogger;
