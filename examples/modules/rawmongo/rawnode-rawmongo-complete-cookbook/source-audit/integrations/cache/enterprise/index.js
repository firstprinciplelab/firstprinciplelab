'use strict';

import { createHash } from 'node:crypto';

const VIEW_VOLATILE = new Set([
  'cspnonce', 'nonce', 'csrftoken', 'csrf_token', '_token',
  'requestid', 'request_id', 'correlationid', 'correlation_id',
]);

function canonical(value, options, state, path = '$') {
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return value;
  if (type === 'number') {
    if (Number.isNaN(value)) return '[NaN]';
    if (value === Infinity) return '[Infinity]';
    if (value === -Infinity) return '[-Infinity]';
    if (Object.is(value, -0)) return '[-0]';
    return value;
  }
  if (type === 'bigint') return `[BigInt:${value}]`;
  if (type === 'undefined') return '[Undefined]';
  if (type === 'function' || type === 'symbol') throw new TypeError(`Unsupported value at ${path}.`);
  if (state.seen.has(value)) throw new TypeError(`Cyclic cache identity at ${path}.`);
  state.seen.add(value);
  try {
    if (value instanceof Date) return `[Date:${value.toISOString()}]`;
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[Bytes:${Buffer.from(value).toString('base64')}]`;
    if (value instanceof RegExp) return `[RegExp:${value.source}/${value.flags}]`;
    if (Array.isArray(value)) return value.map((entry, index) => canonical(entry, options, state, `${path}[${index}]`));
    if (value instanceof Map) {
      return Array.from(value.entries())
        .map(([key, child]) => [canonical(key, options, state, `${path}.<key>`), canonical(child, options, state, `${path}.<value>`)])
        .sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0])));
    }
    if (value instanceof Set) return Array.from(value, (entry) => canonical(entry, options, state, `${path}.<set>`)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const output = {};
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descriptors).sort()) {
      if (options.omit?.has(String(key).toLowerCase())) continue;
      const descriptor = descriptors[key];
      if (!descriptor.enumerable) continue;
      if (!('value' in descriptor)) { output[key] = '[Getter]'; continue; }
      output[key] = canonical(descriptor.value, options, state, `${path}.${key}`);
    }
    return output;
  } finally {
    state.seen.delete(value);
  }
}

function canonicalString(value, options = {}) {
  return JSON.stringify(canonical(value, options, { seen: new WeakSet() }));
}
function digest(prefix, value) { return `${prefix}:${createHash('sha256').update(value).digest('base64url')}`; }

export function canonicalizeRawMongoQuery(descriptor = {}) {
  return canonicalString(descriptor, { omit: new Set() });
}

export function createRawMongoQueryCacheKey(descriptor = {}, options = {}) {
  const canonicalized = canonicalizeRawMongoQuery({
    schemaVersion: options.schemaVersion ?? descriptor.schemaVersion ?? 1,
    connection: descriptor.connection ?? descriptor.connectionName ?? 'default',
    database: descriptor.database ?? descriptor.db ?? null,
    collection: descriptor.collection ?? descriptor.model ?? null,
    operation: descriptor.operation ?? descriptor.method ?? 'find',
    tenant: descriptor.tenant ?? descriptor.tenantId ?? null,
    locale: descriptor.locale ?? null,
    filter: descriptor.filter ?? descriptor.query ?? {},
    projection: descriptor.projection ?? null,
    sort: descriptor.sort ?? null,
    skip: descriptor.skip ?? null,
    limit: descriptor.limit ?? null,
    page: descriptor.page ?? null,
    pipeline: descriptor.pipeline ?? null,
    collation: descriptor.collation ?? null,
    hint: descriptor.hint ?? null,
    options: descriptor.options ?? null,
  });
  return digest(options.prefix || 'rawmongo', canonicalized);
}

export function createViewFingerprint(descriptor = {}, options = {}) {
  const omit = new Set([...VIEW_VOLATILE, ...(options.omit || []).map((value) => String(value).toLowerCase())]);
  const canonicalized = canonicalString({
    schemaVersion: options.schemaVersion ?? descriptor.schemaVersion ?? 1,
    compilerVersion: options.compilerVersion ?? descriptor.compilerVersion ?? 1,
    sourceVersion: descriptor.sourceVersion ?? options.sourceVersion ?? null,
    view: descriptor.view ?? descriptor.name ?? null,
    fragment: descriptor.fragment ?? null,
    tenant: descriptor.tenant ?? descriptor.tenantId ?? null,
    locale: descriptor.locale ?? null,
    theme: descriptor.theme ?? null,
    args: descriptor.args ?? descriptor.arguments ?? null,
    data: descriptor.data ?? null,
  }, { omit });
  return digest(options.prefix || 'view', canonicalized);
}

export default Object.freeze({ canonicalizeRawMongoQuery, createRawMongoQueryCacheKey, createViewFingerprint });
