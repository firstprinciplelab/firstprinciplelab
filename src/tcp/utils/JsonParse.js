'use strict';

import { Buffer } from 'node:buffer';
import { getJsonParsePool } from './JsonParsePool.js';

const DEFAULT_ASYNC_THRESHOLD = 64 * 1024;

export async function parseJsonBuffer(payloadBuf, options = {}) {
  if (!payloadBuf || payloadBuf.length === 0) return Object.create(null);
  const worker = options.worker || null;
  const threshold = Number.isFinite(worker?.asyncThresholdBytes) ? worker.asyncThresholdBytes : DEFAULT_ASYNC_THRESHOLD;
  if (!worker?.enabled || payloadBuf.length < threshold) return JSON.parse(payloadBuf.toString('utf8'));

  // A zero-copy frame may be a slice of a socket chunk shared with sibling frames.
  // Always transfer a uniquely-owned backing store; detaching the original could
  // otherwise corrupt every sibling frame in the same TCP chunk.
  const length = payloadBuf.byteLength;
  const owned = Buffer.allocUnsafeSlow(length);
  payloadBuf.copy(owned);
  const pool = getJsonParsePool(worker.poolSize, worker.maxPending, worker);
  return pool.parseArrayBuffer(owned.buffer, owned.byteOffset, length, { timeoutMs: worker.timeoutMs, signal: options.signal });
}
