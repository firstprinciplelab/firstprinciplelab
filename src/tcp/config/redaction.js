'use strict';

const SENSITIVE = /(?:^|[_-])(?:secret|password|passwd|token|key|private[_-]?key|cert|certificate|pfx|ca|authorization|cookie|credential)(?:$|[_-])/i;

export function redactTcpConfig(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (Array.isArray(value)) return value.map((entry) => redactTcpConfig(entry, seen));
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = SENSITIVE.test(key) ? '[REDACTED]' : redactTcpConfig(entry, seen);
  }
  return out;
}

export function redactPayloadMeta(payload) {
  if (payload == null) return { type: String(payload), bytes: 0 };
  if (Buffer.isBuffer(payload) || payload instanceof Uint8Array) return { type: 'binary', bytes: payload.byteLength };
  if (typeof payload === 'string') return { type: 'string', bytes: Buffer.byteLength(payload) };
  return { type: Array.isArray(payload) ? 'array' : typeof payload };
}
