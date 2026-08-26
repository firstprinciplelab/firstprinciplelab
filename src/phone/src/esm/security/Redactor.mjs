
'use strict';

const SENSITIVE = /(?:secret|token|password|passwd|private[_-]?key|api[_-]?key|authorization|cookie|signature|verification[_-]?code|auth[_-]?token)/i;

export function maskPhone(value) {
  const string = String(value || '');
  const digits = string.replace(/\D/g, '');
  if (digits.length <= 4) return '*'.repeat(digits.length || 4);
  return `${string.trim().startsWith('+') ? '+' : ''}${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function redact(value, options = {}, seen = new WeakMap()) {
  if (value == null) return value;
  if (typeof value === 'string') return options.phone === true ? maskPhone(value) : value;
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  if (value instanceof Error) return { name: value.name, code: value.code, message: value.message };
  if (Buffer.isBuffer(value)) return `<Buffer ${value.length} bytes>`;
  const output = Array.isArray(value) ? [] : {};
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE.test(key)) output[key] = '[REDACTED]';
    else if (/^(?:to|from|recipient|sender|phone|phoneNumber)$/i.test(key)) output[key] = maskPhone(item);
    else if (/^(?:message|body|text|content)$/i.test(key) && options.includeContent !== true) output[key] = `[REDACTED:${Buffer.byteLength(String(item || ''))}b]`;
    else output[key] = redact(item, options, seen);
  }
  return output;
}

export class Redactor {
  constructor(options = {}) { this.options = options; }
  redact(value, options = {}) { return redact(value, { ...this.options, ...options }); }
  phone(value) { return maskPhone(value); }
}

export default Redactor;
