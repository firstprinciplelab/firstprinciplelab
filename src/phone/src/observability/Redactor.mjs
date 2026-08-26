'use strict';

const SENSITIVE = /(?:secret|token|password|passwd|authorization|api[_-]?key|private[_-]?key|signature|verification|code|body|message)/i;

export function maskPhone(value) {
  const text = String(value || '');
  if (text.length <= 4) return '*'.repeat(text.length);
  return `${text.slice(0, 2)}${'*'.repeat(Math.max(2, text.length - 6))}${text.slice(-4)}`;
}

export class Redactor {
  constructor(options = {}) { this.maxDepth = Math.max(1, Number(options.maxDepth) || 12); }
  redact(value, depth = 0, seen = new WeakSet()) {
    if (value == null || typeof value !== 'object') return value;
    if (depth >= this.maxDepth) return '[TRUNCATED]';
    if (seen.has(value)) return '[CIRCULAR]';
    seen.add(value);
    if (Array.isArray(value)) return value.map((item) => this.redact(item, depth + 1, seen));
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE.test(key)) out[key] = '[REDACTED]';
      else if (/(?:^to$|^from$|phone|recipient|destination)/i.test(key)) out[key] = Array.isArray(item) ? item.map(maskPhone) : maskPhone(item);
      else out[key] = this.redact(item, depth + 1, seen);
    }
    return out;
  }
}

export default Redactor;
