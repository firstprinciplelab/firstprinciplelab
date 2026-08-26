'use strict';

import { badRequest, tooLarge } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function cloneSafe(value, depth = 0, limits = {}, seen = new WeakSet()) {
  if (depth > (limits.maxDepth ?? 16)) throw tooLarge('RNFS metadata nesting is too deep');
  if (value == null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    if (value.byteLength > parseBytes(limits.maxBinaryBytes, 64 * 1024)) throw tooLarge('RNFS metadata binary value is too large');
    return Buffer.from(value).toString('base64');
  }
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) throw badRequest('RNFS metadata must not contain cycles');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > (limits.maxArrayItems ?? 1000)) throw tooLarge('RNFS metadata array is too large');
      return value.map((entry) => cloneSafe(entry, depth + 1, limits, seen));
    }
    const output = Object.create(null);
    const entries = Object.entries(value);
    if (entries.length > (limits.maxKeys ?? 1000)) throw tooLarge('RNFS metadata object has too many keys');
    for (const [key, entry] of entries) {
      if (BLOCKED_KEYS.has(key)) throw badRequest(`RNFS metadata key '${key}' is not allowed`);
      output[key] = cloneSafe(entry, depth + 1, limits, seen);
    }
    return output;
  } finally {
    // `seen` tracks only the active recursion path. Reusing the same object in
    // two sibling fields is valid metadata and is not a cycle.
    seen.delete(value);
  }
}

function normalizeTags(tags, options) {
  const values = Array.isArray(tags) ? tags : tags == null ? [] : [tags];
  const maxTags = Math.max(0, Number(options.maxTags ?? 64));
  if (values.length > maxTags) throw tooLarge(`RNFS metadata exceeds maxTags=${maxTags}`);
  const maxTagBytes = Math.max(1, Number(options.maxTagBytes ?? 256));
  const output = [];
  const seen = new Set();
  for (const value of values) {
    const tag = String(value).trim();
    if (!tag || seen.has(tag)) continue;
    if (Buffer.byteLength(tag) > maxTagBytes) throw tooLarge(`RNFS metadata tag exceeds ${maxTagBytes} bytes`);
    seen.add(tag);
    output.push(tag);
  }
  return output;
}

export function normalizeMetadataRecord(record, options = {}) {
  if (!record || typeof record !== 'object') throw badRequest('RNFS metadata record must be an object');
  if (!record.uri || typeof record.uri !== 'string') throw badRequest('RNFS metadata record requires uri');
  const limits = {
    maxDepth: options.maxDepth,
    maxKeys: options.maxKeys,
    maxArrayItems: options.maxArrayItems,
    maxBinaryBytes: options.maxBinaryBytes,
  };
  const normalized = cloneSafe(record, 0, limits);
  normalized.tags = normalizeTags(record.tags, options);
  normalized.metadataRevision = Math.max(1, Number(record.metadataRevision || 1));
  const maximum = Math.max(1024, parseBytes(options.maxRecordBytes, 256 * 1024));
  const bytes = Buffer.byteLength(JSON.stringify(normalized));
  if (bytes > maximum) throw tooLarge(`RNFS metadata record exceeds ${maximum} bytes`, { bytes, maximum });
  return normalized;
}

export function cloneMetadataRecord(record) {
  if (!record) return null;
  return structuredClone(record);
}

export function normalizeSearchOptions(options = {}) {
  const projection = Array.isArray(options.projection)
    ? Object.fromEntries(options.projection.map((key) => [String(key), 1]))
    : options.projection && typeof options.projection === 'object'
      ? { ...options.projection }
      : null;
  return {
    limit: Math.max(1, Math.min(Number(options.maxLimit || 1000), Number(options.limit || 100))),
    cursor: options.cursor == null ? null : String(options.cursor),
    projection,
  };
}

export function projectRecord(record, projection) {
  if (!projection) return cloneMetadataRecord(record);
  const include = Object.entries(projection).filter(([, value]) => value).map(([key]) => key);
  if (!include.length) return cloneMetadataRecord(record);
  const output = {};
  for (const key of include) if (Object.prototype.hasOwnProperty.call(record, key)) output[key] = structuredClone(record[key]);
  return output;
}
