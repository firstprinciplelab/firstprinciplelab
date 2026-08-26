'use strict';

import { canonicalize } from '../utils/canonical.js';
import { generationError } from './support.js';

export function toJavaScript(value, options = {}, state = { depth: 0, seen: new WeakSet() }) {
  const indent = options.indent ?? 2;
  const level = options.level ?? state.depth;
  const maxDepth = options.maxDepth ?? 64;
  if (state.depth > maxDepth) throw generationError(`Generated JavaScript exceeds maximum depth ${maxDepth}.`, 'RAWMONGO_GENERATION_DEPTH_LIMIT');

  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'Number.NaN';
    if (value === Number.POSITIVE_INFINITY) return 'Number.POSITIVE_INFINITY';
    if (value === Number.NEGATIVE_INFINITY) return 'Number.NEGATIVE_INFINITY';
    if (Object.is(value, -0)) return '-0';
    return String(value);
  }
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'function' || typeof value === 'symbol') {
    throw generationError(`Cannot serialize ${typeof value} values into a RawMongo migration.`, 'RAWMONGO_GENERATION_UNSERIALIZABLE');
  }
  if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`;
  if (value instanceof RegExp) return value.toString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `Buffer.from(${JSON.stringify(Buffer.from(value).toString('base64'))}, 'base64')`;
  }
  if (state.seen.has(value)) throw generationError('Cannot serialize circular values into generated source.', 'RAWMONGO_GENERATION_CIRCULAR');
  state.seen.add(value);

  const next = { depth: state.depth + 1, seen: state.seen };
  const padding = ' '.repeat(indent * level);
  const childPadding = ' '.repeat(indent * (level + 1));

  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const items = value.map((entry) => `${childPadding}${toJavaScript(entry, { ...options, level: level + 1 }, next)}`);
    return `[\n${items.join(',\n')}\n${padding}]`;
  }

  if (value instanceof Map) return toJavaScript(Object.fromEntries(value), options, next);
  if (value instanceof Set) return toJavaScript([...value], options, next);

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    if (typeof value.toJSON === 'function') return toJavaScript(value.toJSON(), options, next);
    throw generationError(`Cannot serialize instance of ${value.constructor?.name || 'unknown class'} into generated source.`, 'RAWMONGO_GENERATION_UNSERIALIZABLE');
  }

  const entries = Object.keys(value).sort().map((key) => {
    const renderedKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
    return `${childPadding}${renderedKey}: ${toJavaScript(value[key], { ...options, level: level + 1 }, next)}`;
  });
  if (!entries.length) return '{}';
  return `{\n${entries.join(',\n')}\n${padding}}`;
}

export function canonicalComparable(value) {
  return canonicalize(value === undefined ? null : value);
}
