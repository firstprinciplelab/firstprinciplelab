'use strict';

import { inspect } from 'node:util';

export function toJsonSafe(value, options = {}, seen = new WeakSet(), depth = 0) {
  const maxDepth = options.maxDepth ?? 32;
  const maxItems = options.maxItems ?? 10_000;
  if (depth > maxDepth) return '[MaxDepth]';
  if (value === undefined) return null;
  if (value == null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.description ? `Symbol(${value.description})` : 'Symbol()';
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (Buffer.isBuffer(value)) return { type: 'Buffer', bytes: value.length, base64: value.toString('base64') };
  if (value instanceof Uint8Array) return { type: value.constructor.name, bytes: value.byteLength, base64: Buffer.from(value).toString('base64') };
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Error) return serializeError(value, options, seen, depth);
  if (typeof value?.toJSON === 'function') {
    try { return toJsonSafe(value.toJSON(), options, seen, depth + 1); } catch {}
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) {
    const output = value.slice(0, maxItems).map((item) => toJsonSafe(item, options, seen, depth + 1));
    if (value.length > maxItems) output.push(`[${value.length - maxItems} more items]`);
    return output;
  }
  if (value instanceof Map) {
    return {
      type: 'Map',
      entries: Array.from(value.entries()).slice(0, maxItems).map(([key, item]) => [
        toJsonSafe(key, options, seen, depth + 1),
        toJsonSafe(item, options, seen, depth + 1),
      ]),
    };
  }
  if (value instanceof Set) {
    return { type: 'Set', values: Array.from(value.values()).slice(0, maxItems).map((item) => toJsonSafe(item, options, seen, depth + 1)) };
  }
  const output = {};
  const entries = Object.entries(value).slice(0, maxItems);
  for (const [key, item] of entries) {
    try { output[key] = toJsonSafe(item, options, seen, depth + 1); }
    catch (error) { output[key] = `[Unserializable: ${error?.message || error}]`; }
  }
  if (Object.keys(value).length > maxItems) output.__truncated = Object.keys(value).length - maxItems;
  return output;
}

export function serializeError(error, options = {}, seen = new WeakSet(), depth = 0) {
  if (!error) return null;
  const output = {
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
    exitCode: Number.isInteger(error.exitCode) ? error.exitCode : null,
    retryable: error.retryable === true,
    details: toJsonSafe(error.details ?? null, options, seen, depth + 1),
  };
  if (options.stack === true) output.stack = error.stack || null;
  if (error.cause) output.cause = serializeError(error.cause, options, seen, depth + 1);
  return output;
}

export function stableStringify(value, space = 2) {
  return JSON.stringify(sortDeep(toJsonSafe(value)), null, space);
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (!value || typeof value !== 'object') return value;
  const output = {};
  for (const key of Object.keys(value).sort()) output[key] = sortDeep(value[key]);
  return output;
}

export function formatHuman(value, options = {}) {
  if (typeof value === 'string') return value;
  return inspect(value, {
    colors: options.colors === true,
    depth: options.depth ?? 8,
    maxArrayLength: options.maxArrayLength ?? 100,
    breakLength: options.breakLength ?? 120,
    compact: options.compact ?? 3,
  });
}
