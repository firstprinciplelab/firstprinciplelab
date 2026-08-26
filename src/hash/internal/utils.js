'use strict';

// Compatibility utility barrel. Implementations are centralized in value.js
// and enc/Encoding.js to prevent security behavior from diverging.
export {
  BLOCKED_KEYS,
  isPlainObject,
  deepMerge,
  cloneValue,
  deepFreeze,
  asSafeInteger,
} from './value.js';

export {
  toOwnedBuffer,
  zeroize,
  b64urlEncode,
  b64urlDecode,
  hexEncode,
  hexDecode,
  constantTimeEqualOwned as timingSafeEqualExact,
  constantTimeEqual as timingSafeEqualAnyLength,
  randomBytesSafe,
} from '../enc/Encoding.js';

const SENSITIVE_KEY = /(?:password|passwd|passphrase|secret|pepper|token|authorization|cookie|private[_-]?key|api[_-]?key|mac|signature|salt|hash|phc|credential)/i;

export function deepRedact(value, options = {}, depth = 0, seen = new WeakMap(), key = '') {
  const maxDepth = options.maxDepth ?? 32;
  if (SENSITIVE_KEY.test(key)) return value == null || value === '' ? value : '[redacted]';
  if (value == null || typeof value !== 'object') return value;
  if (depth >= maxDepth) return '[max-depth]';
  if (seen.has(value)) return '[circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((entry) => deepRedact(entry, options, depth + 1, seen, key));
  const output = Object.create(null);
  for (const [childKey, child] of Object.entries(value)) output[childKey] = deepRedact(child, options, depth + 1, seen, childKey);
  return output;
}

export function normalizeLogger(logger) {
  if (typeof logger === 'function') return { info: logger, warn: logger, error: logger, debug: logger };
  if (logger && typeof logger === 'object') return logger;
  return { info() {}, warn() {}, error() {}, debug() {} };
}

export function normalizeLabels(labels = {}, allowed = null) {
  const output = Object.create(null);
  const allow = allowed ? new Set(allowed) : null;
  for (const key of Object.keys(labels).sort()) {
    if (allow && !allow.has(key)) continue;
    if (labels[key] != null) output[key] = String(labels[key]);
  }
  return output;
}

export function labelKey(name, labels = {}) {
  const entries = Object.entries(labels);
  return entries.length ? `${name}{${entries.map(([key, value]) => `${key}=${value}`).join(',')}}` : String(name);
}
