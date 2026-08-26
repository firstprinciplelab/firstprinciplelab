'use strict';

// src/cache/support/key.js

import { createHash } from 'node:crypto';

const DEFAULT_MAX_KEY_BYTES = 512;
const DEFAULT_MAX_DEPTH = 64;
const DEFAULT_MAX_ENTRIES = 10_000;
const FORBIDDEN = /[\x00-\x1F\x7F]/g;
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Deterministically serialize cache-key material without invoking accessors.
 *
 * This deliberately is not JSON.stringify(): cache keys must remain stable
 * across object insertion order, survive cyclic input, preserve common Node
 * primitives, and never execute application getters while building a key.
 */
export function stableStringify(value, options = {}) {
  const state = {
    active: new WeakSet(),
    maxDepth: positiveInteger(options.maxDepth, DEFAULT_MAX_DEPTH),
    maxEntries: positiveInteger(options.maxEntries, DEFAULT_MAX_ENTRIES),
    entries: 0,
  };
  return serialize(value, state, 0);
}

function serialize(value, state, depth) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';

  const type = typeof value;
  if (type === 'string') return value;
  if (type === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    if (Object.is(value, -0)) return '-0';
    return String(value);
  }
  if (type === 'boolean' || type === 'bigint') return String(value);
  if (type === 'symbol') return `symbol:${String(value.description ?? value)}`;
  if (type === 'function') return `[Function:${value.name || 'anonymous'}]`;

  if (depth >= state.maxDepth) return '[MaxDepth]';
  if (++state.entries > state.maxEntries) return '[Truncated]';

  if (Buffer.isBuffer(value)) return `buffer:${value.toString('base64url')}`;
  if (value instanceof Uint8Array) {
    return `uint8:${Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64url')}`;
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? `date:${value.toISOString()}` : 'date:Invalid';
  if (value instanceof RegExp) return `regexp:${value.source}/${value.flags}`;
  if (value instanceof URL) return `url:${value.href}`;

  if (state.active.has(value)) return '[Circular]';
  state.active.add(value);

  try {
    if (Array.isArray(value)) {
      const parts = new Array(value.length);
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        parts[index] = serializeDescriptor(descriptor, state, depth + 1);
      }
      return `[${parts.join(',')}]`;
    }

    if (value instanceof Map) {
      const entries = [];
      for (const [key, item] of value) {
        entries.push([serialize(key, state, depth + 1), serialize(item, state, depth + 1)]);
        if (state.entries > state.maxEntries) break;
      }
      entries.sort((left, right) => left[0].localeCompare(right[0]) || left[1].localeCompare(right[1]));
      return `map:{${entries.map(([key, item]) => `${key}:${item}`).join(',')}}`;
    }

    if (value instanceof Set) {
      const entries = [];
      for (const item of value) {
        entries.push(serialize(item, state, depth + 1));
        if (state.entries > state.maxEntries) break;
      }
      entries.sort();
      return `set:[${entries.join(',')}]`;
    }

    const keys = Object.keys(value).filter((key) => !BLOCKED_KEYS.has(key)).sort();
    const parts = [];
    for (const key of keys) {
      if (state.entries > state.maxEntries) { parts.push('"[Truncated]":true'); break; }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      parts.push(`${JSON.stringify(key)}:${serializeDescriptor(descriptor, state, depth + 1)}`);
    }
    return `{${parts.join(',')}}`;
  } finally {
    state.active.delete(value);
  }
}

function serializeDescriptor(descriptor, state, depth) {
  if (!descriptor) return 'undefined';
  if (typeof descriptor.get === 'function' && typeof descriptor.set === 'function') return '[Getter/Setter]';
  if (typeof descriptor.get === 'function') return '[Getter]';
  if (typeof descriptor.set === 'function') return '[Setter]';
  return serialize(descriptor.value, state, depth);
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export function hashKey(value, length = 24) {
  return createHash('sha256').update(String(value)).digest('base64url').slice(0, length);
}

export function normalizeKey(value, options = {}) {
  const maxBytes = Number.isFinite(options.maxKeyBytes) ? options.maxKeyBytes : DEFAULT_MAX_KEY_BYTES;
  let key = typeof value === 'string' ? value : stableStringify(value, options);
  key = key.replace(FORBIDDEN, '?').replace(/\s+/g, ' ').trim();
  if (!key) key = 'empty';

  const bytes = Buffer.byteLength(key);
  if (bytes <= maxBytes) return key;

  const digest = hashKey(key);
  const budget = Math.max(16, maxBytes - digest.length - 3);
  let prefix = key;
  while (Buffer.byteLength(prefix) > budget) prefix = prefix.slice(0, Math.max(1, prefix.length - 1));
  return `${prefix}::${digest}`;
}

export function normalizeKeyPart(value, options = {}) {
  return normalizeKey(value, options).replace(/:+/g, ':');
}

export function buildScopedKey({
  store,
  tenant,
  namespace,
  epochs,
  tags,
  key,
  prefix = 'rncache',
  maxKeyBytes = DEFAULT_MAX_KEY_BYTES,
}) {
  const parts = [prefix];
  if (store) parts.push('store', normalizeKeyPart(store, { maxKeyBytes }));
  if (tenant) parts.push('tenant', normalizeKeyPart(tenant, { maxKeyBytes }));
  if (namespace) parts.push('ns', normalizeKeyPart(namespace, { maxKeyBytes }));
  if (Array.isArray(epochs) && epochs.length) parts.push('epochs', ...epochs.map((epoch) => normalizeKeyPart(epoch, { maxKeyBytes })));
  if (Array.isArray(tags) && tags.length) parts.push('tags', ...tags.map((tag) => normalizeKeyPart(tag, { maxKeyBytes })));
  parts.push('key', normalizeKeyPart(key, { maxKeyBytes }));
  return normalizeKey(parts.join(':'), { maxKeyBytes });
}

export function keyPreview(key, max = 96) {
  const s = typeof key === 'string' ? key : stableStringify(key);
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…${hashKey(s, 8)}`;
}
