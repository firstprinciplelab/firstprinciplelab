'use strict';

import { getCoreHashRuntime } from '../../runtime/registry.js';

const runtime = () => getCoreHashRuntime();

export function sign(key, data, options = {}) {
  const algorithm = String(options.algo || options.algorithm || 'sha256').toLowerCase();
  if (!['sha256', 'sha512'].includes(algorithm)) {
    const error = new Error('HMAC algo must be sha256|sha512');
    error.name = error.code = 'PolicyViolationError';
    throw error;
  }
  const payload = Buffer.isBuffer(data) ? data : String(data);
  return runtime().hmacSign(key, payload, {
    algorithm,
    encoding: options.enc || options.encoding || 'hex',
  });
}

export function verify(key, data, mac, options = {}) {
  const algorithm = String(options.algo || options.algorithm || 'sha256').toLowerCase();
  if (!['sha256', 'sha512'].includes(algorithm)) return false;
  try {
    const payload = Buffer.isBuffer(data) ? data : String(data);
    return runtime().hmacVerify(key, payload, mac, {
      algorithm,
      encoding: options.enc || options.encoding || 'auto',
    });
  } catch {
    return false;
  }
}

const api = { sign, verify };
export default api;
