'use strict';
import { Buffer } from 'node:buffer';
import { getJsonStringifyPool } from './JsonStringifyPool.js';

export async function stringifyJson(value, options = {}) {
  const worker = options.worker || null;
  if (!worker?.enabled) return Buffer.from(JSON.stringify(value), 'utf8');
  const estimatedBytes = Number(options.estimatedBytes) || 0;
  if (estimatedBytes > 0 && estimatedBytes < (worker.asyncThresholdBytes || 64 * 1024)) return Buffer.from(JSON.stringify(value), 'utf8');
  return getJsonStringifyPool(worker.poolSize, worker.maxPending, worker).stringify(value, {
    timeoutMs: worker.timeoutMs,
    signal: options.signal,
    estimatedBytes,
    maxOutputBytes: worker.maxOutputBytes,
  });
}
