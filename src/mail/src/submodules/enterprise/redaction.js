'use strict';

/**
 * SecretRedactor — small zero-dependency redaction helper for logs, errors,
 * config diagnostics, webhook dumps, and metrics payloads.
 */
const DEFAULT_SECRET_KEY_RE = /(?:^|[_\-.])(secret|password|passwd|pwd|token|api[_\-.]?key|private[_\-.]?key|signing[_\-.]?key|authorization|auth|bearer|refresh[_\-.]?token|client[_\-.]?secret)(?:$|[_\-.])/i;
const DEFAULT_PRIVATE_KEY_RE = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z ]*PRIVATE KEY-----/g;
const DEFAULT_LONG_HEX_RE = /\b[a-f0-9]{32,}\b/gi;
const DEFAULT_LONG_B64_RE = /\b[A-Za-z0-9+/=_-]{48,}\b/g;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

function pathKey(path) {
  return path.map(String).join('.');
}

function looksSecretKey(key) {
  return DEFAULT_SECRET_KEY_RE.test(String(key || '').replace(/[A-Z]/g, (m) => '_' + m.toLowerCase()));
}

function redactString(value, replacement = '[redacted]') {
  const s = String(value == null ? '' : value);
  if (!s) return s;

  let out = s.replace(DEFAULT_PRIVATE_KEY_RE, replacement);

  // Provider-ish API keys/tokens. Keep this conservative enough to avoid
  // wrecking normal IDs, but aggressive for logs and diagnostics.
  out = out.replace(/\b(?:key-|SG\.|xox[baprs]-|ya29\.|AKIA|ASIA)[A-Za-z0-9._~+/-]{12,}\b/g, replacement);
  out = out.replace(DEFAULT_LONG_HEX_RE, replacement);
  out = out.replace(DEFAULT_LONG_B64_RE, replacement);

  return out;
}

class SecretRedactor {
  constructor(options = {}) {
    this.replacement = options.replacement || '[redacted]';
    this.maxDepth = Number.isFinite(Number(options.maxDepth)) ? Math.max(1, Number(options.maxDepth) | 0) : 16;
    this.keyPattern = options.keyPattern || DEFAULT_SECRET_KEY_RE;
    this.valueRedaction = options.valueRedaction !== false;
  }

  redact(value, path = [], depth = 0, seen = new WeakSet()) {
    if (depth > this.maxDepth) return '[max-depth]';

    if (value == null) return value;

    const t = typeof value;
    if (t === 'string') {
      return this.valueRedaction ? redactString(value, this.replacement) : value;
    }
    if (t === 'number' || t === 'boolean' || t === 'bigint') return value;
    if (t === 'function') return '[function]';
    if (t === 'symbol') return '[symbol]';

    if (value instanceof Error) return this.redactError(value);
    if (Buffer.isBuffer(value)) return `[buffer:${value.length}]`;
    if (value instanceof Date) return value.toISOString();

    if (typeof value === 'object') {
      if (seen.has(value)) return '[circular]';
      seen.add(value);

      if (Array.isArray(value)) {
        return value.map((entry, i) => this.redact(entry, path.concat(i), depth + 1, seen));
      }

      const out = Object.create(null);
      for (const key of Object.keys(value)) {
        const nextPath = path.concat(key);
        if (this.keyPattern.test(String(key))) {
          out[key] = this.replacement;
        } else {
          out[key] = this.redact(value[key], nextPath, depth + 1, seen);
        }
      }
      return out;
    }

    return value;
  }

  redactError(err) {
    if (!err) return err;
    const out = {
      name: err.name || 'Error',
      message: redactString(err.message || String(err), this.replacement),
    };
    if (err.code) out.code = err.code;
    if (err.status || err.statusCode) out.status = err.status || err.statusCode;
    if (err.stack) out.stack = redactString(err.stack, this.replacement);
    if (err.cause) out.cause = this.redact(err.cause);
    return out;
  }

  findSecrets(value, path = [], depth = 0, seen = new WeakSet(), out = []) {
    if (depth > this.maxDepth || value == null) return out;

    if (typeof value === 'string') {
      const redacted = redactString(value, this.replacement);
      if (redacted !== value) out.push({ path: pathKey(path), kind: 'value-pattern' });
      return out;
    }

    if (typeof value !== 'object') return out;
    if (seen.has(value)) return out;
    seen.add(value);

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) this.findSecrets(value[i], path.concat(i), depth + 1, seen, out);
      return out;
    }

    for (const key of Object.keys(value)) {
      const nextPath = path.concat(key);
      if (looksSecretKey(key) && value[key] != null && String(value[key]).trim() !== '') {
        out.push({ path: pathKey(nextPath), kind: 'secret-key' });
      }
      this.findSecrets(value[key], nextPath, depth + 1, seen, out);
    }

    return out;
  }
}

module.exports = {
  SecretRedactor,
  looksSecretKey,
  redactString,
  isPlainObject,
};
