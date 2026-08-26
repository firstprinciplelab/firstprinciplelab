'use strict';

const DEFAULT_KEYS = Object.freeze([
  'password', 'secret', 'token', 'authorization', 'cookie', 'apiKey', 'privateKey',
]);

function normalizeKey(value) {
  return String(value || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function redactString(value, keys) {
  let text = String(value ?? '');
  text = text
    .replace(/-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----[\s\S]*?-----END(?: [A-Z0-9]+)* PRIVATE KEY-----/gi, '[redacted private key]')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi, '$1[redacted]');

  for (const key of keys) {
    const escaped = escapeRegExp(key);
    const assignment = new RegExp(`(\\b${escaped}\\b\\s*(?:=|:)\\s*)(["']?)([^\\s,;&"']+)(\\2)`, 'gi');
    text = text.replace(assignment, '$1[redacted]');
    const query = new RegExp(`([?&]${escaped}=)[^&#\\s]+`, 'gi');
    text = text.replace(query, '$1[redacted]');
  }
  return text;
}

export function createRedactor(keys = DEFAULT_KEYS, options = {}) {
  const configured = Array.from(new Set((Array.isArray(keys) ? keys : [keys])
    .map((key) => String(key).trim())
    .filter(Boolean)));
  const normalized = new Set(configured.map(normalizeKey));
  const maxDepth = Math.max(1, Number(options.maxDepth) || 32);
  const maxItems = Math.max(100, Number(options.maxItems) || 100_000);

  return function redact(value) {
    const seen = new WeakMap();
    let items = 0;

    const visit = (input, depth, property = '') => {
      if (++items > maxItems) return '[truncated]';
      if (normalized.has(normalizeKey(property))) return '[redacted]';
      if (typeof input === 'string') return redactString(input, configured);
      if (input == null || typeof input === 'number' || typeof input === 'boolean') return input;
      if (typeof input === 'bigint') return `${input}n`;
      if (typeof input === 'symbol') return String(input);
      if (typeof input === 'function') return `[Function ${input.name || 'anonymous'}]`;
      if (depth > maxDepth) return '[max depth]';
      if (typeof input !== 'object') return redactString(input, configured);
      if (seen.has(input)) return '[Circular]';

      if (input instanceof Date) return input.toISOString();
      if (input instanceof RegExp) return String(input);
      if (typeof Buffer !== 'undefined' && Buffer.isBuffer(input)) return `<Buffer ${input.length} bytes>`;
      if (ArrayBuffer.isView(input)) return `<${input.constructor?.name || 'TypedArray'} ${input.byteLength} bytes>`;
      if (input instanceof ArrayBuffer) return `<ArrayBuffer ${input.byteLength} bytes>`;

      if (input instanceof Error) {
        const output = {
          name: input.name,
          message: redactString(input.message, configured),
          stack: input.stack ? redactString(input.stack, configured) : undefined,
          code: input.code,
        };
        seen.set(input, output);
        if (input.cause !== undefined) output.cause = visit(input.cause, depth + 1, 'cause');
        for (const key of Object.keys(input)) {
          if (!(key in output)) output[key] = visit(input[key], depth + 1, key);
        }
        return output;
      }

      if (Array.isArray(input)) {
        const output = [];
        seen.set(input, output);
        for (const item of input) output.push(visit(item, depth + 1));
        return output;
      }

      if (input instanceof Map) {
        const output = [];
        seen.set(input, output);
        for (const [key, item] of input) output.push([visit(key, depth + 1), visit(item, depth + 1, String(key))]);
        return { $type: 'Map', entries: output };
      }
      if (input instanceof Set) {
        const output = [];
        seen.set(input, output);
        for (const item of input) output.push(visit(item, depth + 1));
        return { $type: 'Set', values: output };
      }

      const output = Object.create(null);
      seen.set(input, output);
      for (const [key, item] of Object.entries(input)) output[key] = visit(item, depth + 1, key);
      return output;
    };

    return visit(value, 0);
  };
}

export { redactString };
