'use strict';

import * as crypto from 'node:crypto';
import { getCoreHashRuntime } from '../../runtime/registry.js';
import { encodeBuffer } from '../../enc/Encoding.js';
import { hashError } from '../../errors/HashError.js';

const runtime = () => getCoreHashRuntime();

export function supportedAlgos() { return runtime().digestService.supportedAlgorithms(); }
export function setFIPSOnly(flag) { runtime().setFIPSOnly(flag); return api; }
export function getFIPSOnly() { return runtime().getFIPSOnly(); }

export function sum(data, options = {}) {
  const algorithm = String(options.algo || options.algorithm || 'sha256').toLowerCase();
  if (!supportedAlgos().includes(algorithm)) throw hashError('PolicyViolationError', `Unsupported hash algo: ${algorithm}`);
  const encoding = options.enc || options.encoding || 'hex';
  const input = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
  const output = crypto.createHash(algorithm).update(input).digest();
  runtime().metrics.increment('sum_total', { algorithm, operation: 'sum' });
  return encodeBuffer(output, encoding);
}

export function sumStream(readable, options = {}) {
  return runtime().sumStream(readable, options);
}

export function sumFile(filePath, options = {}) {
  return runtime().sumFile(filePath, options);
}

const api = { sum, sumStream, sumFile, supportedAlgos, setFIPSOnly, getFIPSOnly };
export default api;
