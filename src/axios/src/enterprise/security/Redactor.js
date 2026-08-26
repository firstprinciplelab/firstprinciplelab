'use strict';

const SENSITIVE_HEADERS = new Set([
  'authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key',
  'x-auth-token', 'x-access-token', 'x-client-secret', 'x-signature',
]);
const SENSITIVE_KEY = /(?:password|passwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|client[-_]?secret|authorization|cookie|signature|credential)/i;

export class Redactor {
  constructor(options = {}) {
    this.replacement = options.replacement || '[redacted]';
    this.queryKeys = new Set((options.queryKeys || []).map((value) => String(value).toLowerCase()));
    this.headerNames = new Set([...SENSITIVE_HEADERS, ...(options.headerNames || []).map((value) => String(value).toLowerCase())]);
    this.bodyKeys = options.bodyKeys ? new Set(options.bodyKeys.map(String)) : null;
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 12);
  }

  headers(input = {}) {
    const entries = typeof input.entries === 'function' ? Array.from(input.entries()) : Object.entries(input || {});
    return Object.fromEntries(entries.map(([name, value]) => [name, this.headerNames.has(String(name).toLowerCase()) ? this.replacement : value]));
  }

  url(input) {
    try {
      const url = input instanceof URL ? new URL(input.href) : new URL(String(input));
      if (url.username) url.username = this.replacement;
      if (url.password) url.password = this.replacement;
      for (const key of Array.from(url.searchParams.keys())) {
        if (this.queryKeys.has(key.toLowerCase()) || SENSITIVE_KEY.test(key)) url.searchParams.set(key, this.replacement);
      }
      return url.href;
    } catch { return String(input || ''); }
  }

  value(value, depth = 0, seen = new WeakSet()) {
    if (depth >= this.maxDepth) return '[depth-limited]';
    if (!value || typeof value !== 'object') return value;
    if (Buffer.isBuffer(value)) return `<Buffer ${value.length} bytes>`;
    if (value instanceof Uint8Array) return `<Uint8Array ${value.byteLength} bytes>`;
    if (value instanceof Error) return { name: value.name, message: value.message, code: value.code, details: this.value(value.details, depth + 1, seen) };
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    if (Array.isArray(value)) return value.map((item) => this.value(item, depth + 1, seen));
    const output = {};
    for (const [key, child] of Object.entries(value)) {
      output[key] = (this.bodyKeys?.has(key) || SENSITIVE_KEY.test(key)) ? this.replacement : this.value(child, depth + 1, seen);
    }
    return output;
  }

  request(request) {
    return {
      id: request?.id,
      method: request?.method,
      url: this.url(request?.url || ''),
      headers: this.headers(request?.headers?.toObject?.() || request?.headers || {}),
      responseType: request?.responseType,
      attempt: request?.attempt,
    };
  }
}

export default Redactor;
