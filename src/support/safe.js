'use strict';

import { timingSafeEqual } from 'node:crypto';

const SECRET_KEYS = /(?:authorization|cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|session|credential|signature|pepper)/i;
const MISSING = /(?:not\s+(?:found|bound|registered)|unknown\s+(?:service|binding)|missing\s+(?:service|binding)|unresolvable|does not exist|is not registered)/i;

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function deepMerge(...values) {
  const output = {};
  for (const value of values) {
    if (!isPlainObject(value)) continue;
    for (const [key, entry] of Object.entries(value)) {
      output[key] = isPlainObject(entry) && isPlainObject(output[key])
        ? deepMerge(output[key], entry)
        : Array.isArray(entry) ? [...entry] : entry;
    }
  }
  return output;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function') || seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    try { deepFreeze(value[key], seen); } catch {}
  }
  return Object.freeze(value);
}

export function boundedInteger(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function boundedNumber(value, fallback, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function text(value, fallback = '') {
  if (value == null) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

export function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : values == null ? [] : [values]).map(String).map((value) => value.trim()).filter(Boolean))];
}

export function isClass(value) {
  return typeof value === 'function' && (
    /^class\s/.test(Function.prototype.toString.call(value))
    || typeof value.prototype?.handle === 'function'
  );
}

export function isMissingResolutionError(error) {
  return MISSING.test(String(error?.message || '')) || ['SERVICE_NOT_FOUND', 'CONTAINER_BINDING_NOT_FOUND', 'ERR_MODULE_NOT_FOUND'].includes(error?.code);
}

export function safeResolve(target, key, fallback = null) {
  if (!target) return fallback;
  for (const subject of [target, target.container]) {
    if (!subject) continue;
    for (const method of ['tryResolve', 'resolve', 'make', 'get']) {
      if (typeof subject[method] !== 'function') continue;
      try {
        const value = subject[method](key);
        if (value !== undefined && value !== null) return value;
      } catch (error) {
        if (!isMissingResolutionError(error)) throw error;
      }
    }
  }
  return fallback;
}

export async function safeResolveAsync(target, key, fallback = null, options = {}) {
  if (!target) return fallback;
  for (const subject of [target, target.container]) {
    if (!subject) continue;
    for (const method of ['tryResolveAsync', 'resolveAsync', 'makeAsync', 'tryResolve', 'resolve', 'make', 'get']) {
      if (typeof subject[method] !== 'function') continue;
      try {
        let value;
        if (method === 'tryResolveAsync') value = await subject[method](key, fallback, options);
        else if (method === 'resolveAsync' || method === 'makeAsync') value = await subject[method](key, options);
        else if (method === 'tryResolve') value = subject[method](key, fallback);
        else value = subject[method](key);
        if (value !== undefined && value !== null) return value;
      } catch (error) {
        if (!isMissingResolutionError(error)) throw error;
      }
    }
  }
  return fallback;
}

export function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value), 'utf8');
}

export function constantTimeTextEqual(left, right, encoding = 'utf8') {
  try {
    const a = Buffer.from(String(left ?? ''), encoding);
    const b = Buffer.from(String(right ?? ''), encoding);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch { return false; }
}

export function redact(value, options = {}, state = null) {
  const current = state || { depth: 0, seen: new WeakSet(), keys: 0 };
  const maxDepth = boundedInteger(options.maxDepth, 8, 1, 128);
  const maxKeys = boundedInteger(options.maxKeys, 512, 1, 100_000);
  const maxArrayItems = boundedInteger(options.maxArrayItems, 128, 1, 100_000);
  const maxStringBytes = boundedInteger(options.maxStringBytes, 4_096, 16, 16 * 1024 * 1024);
  const replacement = options.replacement || '[redacted]';

  if (typeof value === 'string') {
    if (byteLength(value) <= maxStringBytes) return value;
    return `${Buffer.from(value).subarray(0, maxStringBytes).toString('utf8')}…`;
  }
  if (value == null || typeof value !== 'object') return value;
  if (current.depth >= maxDepth) return '[depth-limit]';
  if (current.seen.has(value)) return '[circular]';
  current.seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, maxArrayItems).map((entry) => redact(entry, options, { ...current, depth: current.depth + 1 }));
  }

  const output = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || ++current.keys > maxKeys) break;
    if (SECRET_KEYS.test(key) || (options.extraKeys || []).some((candidate) => String(candidate).toLowerCase() === key.toLowerCase())) {
      output[key] = replacement;
      continue;
    }
    let entry;
    try { entry = value[key]; } catch { entry = '[getter-error]'; }
    output[key] = redact(entry, options, { ...current, depth: current.depth + 1 });
  }
  return output;
}

export function safeError(error, options = {}) {
  if (!error) return null;
  const output = {
    name: error.name || 'Error',
    code: error.code || null,
    message: String(error.message || error),
    status: Number(error.status ?? error.statusCode) || null,
    retryable: error.retryable === true,
    phase: error.phase || null,
    details: redact(error.details || {}, options.redaction || options),
  };
  if (options.stack === true && error.stack) output.stack = String(error.stack);
  if (options.cause === true && error.cause) output.cause = safeError(error.cause, { ...options, cause: false });
  return output;
}

export function normalizeLabels(labels = {}, allowed = null) {
  const output = Object.create(null);
  const keys = allowed ? new Set(allowed) : null;
  for (const [key, value] of Object.entries(labels || {})) {
    if (keys && !keys.has(key)) continue;
    output[String(key).replace(/[^a-zA-Z0-9_]/g, '_')] = String(value ?? 'unknown').slice(0, 128);
  }
  return output;
}

export function stableStringify(value) {
  const seen = new WeakSet();
  const visit = (entry) => {
    if (entry == null || typeof entry !== 'object') return entry;
    if (seen.has(entry)) return '[circular]';
    seen.add(entry);
    if (Array.isArray(entry)) return entry.map(visit);
    const output = {};
    for (const key of Object.keys(entry).sort()) output[key] = visit(entry[key]);
    return output;
  };
  return JSON.stringify(visit(value));
}

export function now() { return globalThis.performance?.now?.() ?? Date.now(); }

export function onceWarning(key, message, options = {}) {
  const registry = globalThis[Symbol.for('rawnode.support.warnings')] ||= new Set();
  if (registry.has(key)) return false;
  registry.add(key);
  if (options.emit !== false) process.emitWarning(String(message), { code: options.code || 'RAWNODE_SUPPORT_WARNING' });
  return true;
}
