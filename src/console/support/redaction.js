'use strict';

const DEFAULT_SECRET = /(?:^|[_\.\-])(password|passwd|secret|token|api.?key|private.?key|access.?key|authorization|cookie|session|credential|signature)(?:$|[_\.\-])/i;

export class ConsoleRedactor {
  constructor(options = {}) {
    this.pattern = options.pattern instanceof RegExp ? options.pattern : DEFAULT_SECRET;
    this.replacement = options.replacement || '[redacted]';
    this.maxDepth = Math.max(1, Number(options.maxDepth) || 24);
    this.extraKeys = new Set((options.keys || []).map((key) => String(key).toLowerCase()));
  }

  sensitive(key) {
    const value = String(key || '');
    return this.extraKeys.has(value.toLowerCase()) || this.pattern.test(value);
  }

  redact(value, depth = 0, seen = new WeakSet()) {
    if (depth > this.maxDepth) return '[MaxDepth]';
    if (value == null || typeof value !== 'object') return value;
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    if (Array.isArray(value)) return value.map((item) => this.redact(item, depth + 1, seen));
    if (value instanceof Date || Buffer.isBuffer(value) || value instanceof Uint8Array) return value;
    const output = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = this.sensitive(key) ? this.replacement : this.redact(item, depth + 1, seen);
    }
    return output;
  }

  redactArgv(argv = [], sensitiveOptions = []) {
    const sensitive = new Set(sensitiveOptions.map((value) => String(value).replace(/^--?/, '').toLowerCase()));
    const output = [];
    for (let index = 0; index < argv.length; index++) {
      const token = String(argv[index]);
      if (!token.startsWith('-')) { output.push(token); continue; }
      const equal = token.indexOf('=');
      const name = token.slice(token.startsWith('--') ? 2 : 1, equal === -1 ? undefined : equal).toLowerCase();
      const isSensitive = sensitive.has(name) || this.sensitive(name);
      if (equal !== -1) {
        output.push(isSensitive ? `${token.slice(0, equal + 1)}${this.replacement}` : token);
        continue;
      }
      output.push(token);
      if (isSensitive && argv[index + 1] != null && !String(argv[index + 1]).startsWith('-')) {
        output.push(this.replacement);
        index++;
      }
    }
    return output;
  }
}

export default ConsoleRedactor;
