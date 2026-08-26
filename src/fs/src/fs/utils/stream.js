'use strict';

import { Readable, Transform, PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import crypto from 'node:crypto';
import { tooLarge, badRequest, aborted } from '../errors.js';
import { DeliveryState } from '../operation/DeliveryState.js';

export function isReadableStream(value) {
  return value && typeof value.pipe === 'function' && typeof value.on === 'function';
}

export function toReadable(value) {
  if (isReadableStream(value)) return value;
  if (value === undefined || value === null) return Readable.from([]);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || typeof value === 'string') {
    return Readable.from([value]);
  }
  if (value && typeof value[Symbol.asyncIterator] === 'function') return Readable.from(value);
  throw badRequest('Expected a readable stream, Buffer, string, Uint8Array, or async iterable');
}

export function inputSize(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return null;
}

export class HashingTransform extends Transform {
  constructor(algorithm = 'sha256', options = {}) {
    super(options.streamOptions || {});
    this.algorithm = algorithm;
    this.hash = crypto.createHash(algorithm);
    this.bytes = 0;
    this._digest = null;
  }

  _transform(chunk, enc, cb) {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc);
      this.bytes += buf.length;
      this.hash.update(buf);
      cb(null, chunk);
    } catch (err) {
      cb(err);
    }
  }

  _flush(cb) {
    try {
      this._digest = this.hash.digest('hex');
      cb();
    } catch (err) {
      cb(err);
    }
  }

  digest() {
    return this._digest;
  }
}

export class ByteLimitTransform extends Transform {
  constructor(maxBytes = 0, options = {}) {
    super(options.streamOptions || {});
    this.maxBytes = Number(maxBytes) > 0 ? Number(maxBytes) : 0;
    this.bytes = 0;
  }

  _transform(chunk, enc, cb) {
    const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc);
    this.bytes += len;
    if (this.maxBytes > 0 && this.bytes > this.maxBytes) {
      cb(tooLarge(`Payload exceeded maxBytes=${this.maxBytes}`, { maxBytes: this.maxBytes, bytes: this.bytes }));
      return;
    }
    cb(null, chunk);
  }
}

export class OperationActivityTransform extends Transform {
  constructor(operation, options = {}) {
    super(options.streamOptions || {});
    this.operation = operation || null;
    this.deliveryState = options.deliveryState || DeliveryState.WRITTEN;
    this._started = false;
  }

  _transform(chunk, enc, cb) {
    try {
      const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, enc);
      if (!this._started) {
        this._started = true;
        this.operation?.markDelivery?.(this.deliveryState);
      }
      this.operation?.addBytes?.(bytes);
      cb(null, chunk);
    } catch (error) {
      cb(error);
    }
  }
}

export async function collectStream(stream, options = {}) {
  if (!stream || typeof stream.on !== 'function') return { buffer: Buffer.alloc(0), bytes: 0, truncated: false };
  const configured = options.maxBytes;
  const hasLimit = configured !== undefined && configured !== null;
  const maxBytes = hasLimit ? Math.max(0, Number(configured) || 0) : Number.POSITIVE_INFINITY;
  const truncate = options.truncate === true;
  const chunks = [];
  let stored = 0;
  let total = 0;
  for await (const chunk of stream) {
    if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : aborted();
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (hasLimit && total > maxBytes && !truncate) {
      stream.destroy?.();
      throw tooLarge(`Stream exceeded maxBytes=${maxBytes}`, { maxBytes, bytes: total });
    }
    const storageLimit = hasLimit ? maxBytes : Number.POSITIVE_INFINITY;
    if (stored < storageLimit) {
      const remaining = storageLimit - stored;
      const storedChunk = buf.length > remaining ? buf.subarray(0, remaining) : buf;
      if (storedChunk.length) chunks.push(storedChunk);
      stored += storedChunk.length;
    }
  }
  return {
    buffer: Buffer.concat(chunks, stored),
    bytes: total,
    truncated: hasLimit && total > maxBytes,
  };
}

export async function drainStream(stream, maxBytes = 64 * 1024, options = {}) {
  const result = await collectStream(stream, {
    ...options,
    maxBytes,
    truncate: true,
  });
  return result.buffer;
}

export async function readStreamBuffer(stream, maxBytes, options = {}) {
  const maximum = Number(maxBytes);
  if (!Number.isFinite(maximum) || maximum < 1) throw badRequest('readStreamBuffer requires an explicit positive maxBytes limit');
  const result = await collectStream(stream, {
    ...options,
    maxBytes: maximum,
    truncate: false,
  });
  return result.buffer;
}

export function destroyOnAbort(stream, signal) {
  if (!stream || !signal) return () => {};
  const onAbort = () => {
    const reason = signal.reason instanceof Error ? signal.reason : aborted();
    if (!stream.destroyed) stream.destroy(reason);
  };
  if (signal.aborted) queueMicrotask(onAbort);
  else signal.addEventListener('abort', onAbort, { once: true });
  const dispose = () => signal.removeEventListener('abort', onAbort);
  stream.once?.('close', dispose);
  stream.once?.('end', dispose);
  return dispose;
}

export function makePassThrough(options = {}) {
  return new PassThrough(options);
}

export { pipeline };
