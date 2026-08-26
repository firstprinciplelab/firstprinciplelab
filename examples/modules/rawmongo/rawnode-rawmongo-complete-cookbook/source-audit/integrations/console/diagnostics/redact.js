'use strict';

const DEFAULT_KEYS = Object.freeze([
  'password', 'passwd', 'secret', 'token', 'authorization', 'api-key', 'apikey',
  'private-key', 'privatekey', 'connection', 'uri', 'cookie', 'session', 'credential',
]);

function sensitive(key, configured) {
  const normalized = String(key || '').toLowerCase().replace(/[_\s]/g, '-');
  return configured.some((item) => normalized.includes(item));
}

export function redact(value, options = {}, seen = new WeakSet(), depth = 0) {
  const keys = (options.keys || DEFAULT_KEYS).map((entry) => String(entry).toLowerCase());
  const maxDepth = Number(options.maxDepth ?? 12);
  const maxString = Number(options.maxString ?? 16_384);
  if (depth > maxDepth) return '[max-depth]';
  if (typeof value === 'string') return value.length > maxString ? `${value.slice(0, maxString)}…[truncated]` : value;
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (Buffer.isBuffer(value)) return `[buffer:${value.length}]`;
  if (Array.isArray(value)) return value.slice(0, 10_000).map((item) => redact(item, options, seen, depth + 1));
  const output = Object.create(null);
  let count = 0;
  for (const [key, item] of Object.entries(value)) {
    if (++count > 10_000) { output.__truncated = true; break; }
    output[key] = sensitive(key, keys) ? '[redacted]' : redact(item, options, seen, depth + 1);
  }
  return output;
}

export function redactArgv(argv = [], options = {}) {
  const keys = (options.keys || DEFAULT_KEYS).map((entry) => String(entry).toLowerCase());
  const output = [];
  let redactNext = false;
  for (const token of argv) {
    const value = String(token);
    if (redactNext) { output.push('[redacted]'); redactNext = false; continue; }
    const equal = value.indexOf('=');
    const name = value.replace(/^-+/, '').slice(0, equal === -1 ? undefined : equal).toLowerCase();
    if (sensitive(name, keys)) {
      if (equal !== -1) output.push(`${value.slice(0, equal + 1)}[redacted]`);
      else { output.push(value); redactNext = true; }
    } else output.push(value);
  }
  return output;
}

export default redact;
