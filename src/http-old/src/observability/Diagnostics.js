'use strict';

const DEFAULT_REDACT = /(?:authorization|cookie|set-cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|session|credential|pepper)/i;

function truncateString(value, maxBytes) {
  const text = String(value);
  if (!(maxBytes > 0) || Buffer.byteLength(text) <= maxBytes) return text;
  let end = Math.min(text.length, maxBytes);
  while (end > 0 && Buffer.byteLength(text.slice(0, end)) > maxBytes) end--;
  return `${text.slice(0, end)}…[truncated]`;
}

function sanitize(value, options, depth = 0, seen = new WeakSet(), key = '') {
  if (options.redact && options.redact.test(String(key))) return '[Redacted]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string' || typeof value === 'bigint') return truncateString(value, options.maxStringBytes);
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (depth >= options.maxDepth) return '[Truncated]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (value instanceof Error) {
    const out = {
      name: value.name,
      message: truncateString(value.message, options.maxStringBytes),
      code: value.code,
      status: value.status || value.statusCode,
    };
    if (options.includeStack && value.stack) out.stack = truncateString(value.stack, options.maxStackBytes);
    if (value.cause) out.cause = sanitize(value.cause, options, depth + 1, seen, 'cause');
    return out;
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `[Binary ${value.byteLength} bytes]`;
  }

  if (Array.isArray(value)) {
    const out = value.slice(0, options.maxArrayItems)
      .map((item) => sanitize(item, options, depth + 1, seen));
    if (value.length > options.maxArrayItems) out.push(`[${value.length - options.maxArrayItems} more items]`);
    return out;
  }

  const out = Object.create(null);
  const entries = Object.entries(value);
  for (const [entryKey, item] of entries.slice(0, options.maxObjectKeys)) {
    out[entryKey] = sanitize(item, options, depth + 1, seen, entryKey);
  }
  if (entries.length > options.maxObjectKeys) out.__truncatedKeys = entries.length - options.maxObjectKeys;
  return out;
}

/** Bounded, redaction-aware, object-friendly diagnostics ring. */
export class Diagnostics {
  constructor(options = {}) {
    this.limit = Math.max(0, Number(options.historyLimit ?? options.limit ?? 256) || 0);
    this.options = Object.freeze({
      maxDepth: Math.max(1, Number(options.maxDepth ?? 5) || 5),
      maxArrayItems: Math.max(1, Number(options.maxArrayItems ?? 32) || 32),
      maxObjectKeys: Math.max(1, Number(options.maxObjectKeys ?? 64) || 64),
      maxStringBytes: Math.max(64, Number(options.maxStringBytes ?? 8 * 1024) || 8 * 1024),
      maxStackBytes: Math.max(256, Number(options.maxStackBytes ?? 32 * 1024) || 32 * 1024),
      includeStack: options.includeStack ?? process.env.NODE_ENV !== 'production',
      redact: options.redact === false
        ? null
        : (options.redact instanceof RegExp ? options.redact : DEFAULT_REDACT),
    });
    this.entries = [];
    this.counts = new Map();
    this.dropped = 0;
  }

  record(codeOrEntry, message = undefined, details = null, level = 'warn') {
    const source = codeOrEntry && typeof codeOrEntry === 'object' && !(codeOrEntry instanceof Error)
      ? codeOrEntry
      : null;
    const code = String(source?.code || source?.type || codeOrEntry || 'HTTP_DIAGNOSTIC')
      .toUpperCase().replace(/[^A-Z0-9_:-]/g, '_');
    this.counts.set(code, (this.counts.get(code) || 0) + 1);
    if (this.limit === 0) { this.dropped++; return null; }

    const error = source?.error instanceof Error ? source.error : null;
    const entry = {
      timestamp: Number(source?.timestamp || source?.at || Date.now()),
      level: String(source?.level || level || 'warn'),
      code,
      message: truncateString(source?.message || error?.message || message || code, this.options.maxStringBytes),
      details: sanitize(source ? { ...source, error } : details, this.options),
    };
    if (this.entries.length >= this.limit) {
      this.entries.shift();
      this.dropped++;
    }
    this.entries.push(entry);
    return entry;
  }

  list({ code = null, level = null, limit = this.entries.length } = {}) {
    let filtered = this.entries;
    if (code) filtered = filtered.filter((entry) => entry.code === String(code).toUpperCase());
    if (level) filtered = filtered.filter((entry) => entry.level === String(level));
    const count = Math.max(0, Number(limit) || 0);
    const view = count && filtered.length > count ? filtered.slice(filtered.length - count) : filtered;
    return view.map((entry) => ({ ...entry, details: entry.details }));
  }

  snapshot() {
    return {
      capacity: this.limit,
      size: this.entries.length,
      dropped: this.dropped,
      counts: Object.fromEntries(this.counts),
      recent: this.list(),
    };
  }

  clear() {
    this.entries.length = 0;
    this.counts.clear();
    this.dropped = 0;
    return this;
  }
}
