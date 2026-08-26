'use strict';

const SENSITIVE = /(?:password|passwd|secret|pepper|token|signature|mac|hash|phc|key|credential|authorization|cookie)/i;

export class HashAudit {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.logger = normalizeLogger(options.logger);
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 8);
    this.maxArray = Math.max(1, Number(options.maxArray) || 32);
    this.maxString = Math.max(64, Number(options.maxString) || 2048);
  }

  emit(event, payload = {}, level = 'info') {
    if (!this.enabled) return;
    const record = {
      event: String(event),
      timestamp: new Date().toISOString(),
      ...this.redact(payload),
    };
    this.logger(level, record);
  }

  redact(value) {
    return redactValue(value, { maxDepth: this.maxDepth, maxArray: this.maxArray, maxString: this.maxString });
  }
}

function redactValue(value, options, depth = 0, key = '') {
  if (SENSITIVE.test(key)) return '[redacted]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') return value.length > options.maxString ? `${value.slice(0, options.maxString)}…` : value;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return `[bytes:${value.byteLength ?? value.length}]`;
  if (value instanceof Error) return { name: value.name, code: value.code, message: value.message, retryable: value.retryable === true };
  if (depth >= options.maxDepth) return '[max-depth]';
  if (Array.isArray(value)) return value.slice(0, options.maxArray).map((item) => redactValue(item, options, depth + 1));
  if (typeof value === 'object') {
    const output = Object.create(null);
    for (const [childKey, item] of Object.entries(value)) output[childKey] = redactValue(item, options, depth + 1, childKey);
    return output;
  }
  return String(value);
}

function normalizeLogger(logger) {
  if (typeof logger === 'function') return logger;
  if (logger && typeof logger === 'object') {
    return (level, record) => {
      const method = typeof logger[level] === 'function' ? logger[level] : logger.info || logger.log;
      method?.call(logger, record);
    };
  }
  return () => {};
}

export { redactValue };
export default HashAudit;
