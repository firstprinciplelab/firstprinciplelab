'use strict';

import { Readable } from 'node:stream';
import { HeaderBag } from '../support/headers.js';
import { HttpBodyLimitError, HttpConfigurationError } from '../errors/index.js';
import { MultipartBuilder } from './MultipartBuilder.js';

export async function encodeRequestBody(config, options = {}) {
  const headers = config.headers instanceof HeaderBag ? config.headers : new HeaderBag(config.headers);
  const maximum = Math.max(0, Number(options.maxRequestBytes) || Number.POSITIVE_INFINITY);
  let source = config.body;
  let contentType = null;

  if (config.multipart instanceof MultipartBuilder) source = config.multipart;
  else if (config.json !== undefined) { source = config.json; contentType = 'application/json; charset=utf-8'; }
  else if (config.form !== undefined) { source = config.form instanceof URLSearchParams ? config.form : new URLSearchParams(config.form); contentType = 'application/x-www-form-urlencoded; charset=utf-8'; }
  else if (source === undefined && config.data !== undefined) {
    source = config.data;
    if (isJsonLike(source)) contentType = 'application/json; charset=utf-8';
  }

  if (source == null) return descriptor(null, headers, 0, true, () => null);
  if (source instanceof MultipartBuilder) {
    headers.merge(source.headers(), { replace: false });
    const length = source.contentLength();
    if (length != null) headers.set('Content-Length', length);
    assertLength(length, maximum);
    return descriptor(source, headers, length, true, () => source.stream());
  }
  if (source instanceof URLSearchParams) {
    const bytes = Buffer.from(source.toString());
    contentType ||= 'application/x-www-form-urlencoded; charset=utf-8';
    return bufferDescriptor(bytes, headers, contentType, maximum);
  }
  if (Buffer.isBuffer(source) || source instanceof Uint8Array) return bufferDescriptor(Buffer.from(source), headers, contentType, maximum);
  if (typeof source === 'string') return bufferDescriptor(Buffer.from(source), headers, contentType || 'text/plain; charset=utf-8', maximum);
  if (isJsonLike(source)) {
    const stringify = options.stringify || JSON.stringify;
    const serialized = await stringify(source);
    return bufferDescriptor(Buffer.from(serialized), headers, contentType || 'application/json; charset=utf-8', maximum);
  }
  if (typeof source === 'function') {
    const sample = await source();
    if (!isIterableBody(sample)) throw new HttpConfigurationError('Request body factory must return a stream, async iterable, Buffer, string, or Uint8Array.', { code: 'HTTP_BODY_FACTORY_INVALID' });
    return descriptor(source, headers, null, true, async () => await source());
  }
  if (isIterableBody(source)) {
    return descriptor(source, headers, null, false, () => source instanceof Readable ? source : Readable.from(source));
  }
  throw new HttpConfigurationError(`Unsupported HTTP request body type '${source?.constructor?.name || typeof source}'.`, { code: 'HTTP_BODY_TYPE_UNSUPPORTED' });
}

function bufferDescriptor(bytes, headers, contentType, maximum) {
  assertLength(bytes.length, maximum);
  if (contentType && !headers.has('content-type')) headers.set('Content-Type', contentType);
  if (!headers.has('content-length')) headers.set('Content-Length', bytes.length);
  return descriptor(bytes, headers, bytes.length, true, () => Buffer.from(bytes));
}
function descriptor(source, headers, length, replayable, create) { return { source, headers, length, replayable, create }; }
function assertLength(length, maximum) { if (length != null && length > maximum) throw new HttpBodyLimitError(`Request body exceeds ${maximum} bytes.`, { code: 'HTTP_REQUEST_BODY_TOO_LARGE', details: { bytes: length, maximum } }); }
function isJsonLike(value) { return value && typeof value === 'object' && !isIterableBody(value) && !(value instanceof URLSearchParams) && !(value instanceof MultipartBuilder); }
function isIterableBody(value) { return !!(value && (typeof value.pipe === 'function' || typeof value[Symbol.asyncIterator] === 'function' || typeof value[Symbol.iterator] === 'function')); }
