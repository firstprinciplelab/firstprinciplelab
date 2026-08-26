'use strict';

import * as crypto from 'node:crypto';
import { parentPort } from 'node:worker_threads';

if (!parentPort) throw new Error('kdf-worker must run inside a Worker');

parentPort.on('message', (message) => {
  const id = message?.id;
  let password;
  let salt;
  let secret;
  try {
    password = fromTransfer(message.password);
    salt = fromTransfer(message.salt);
    secret = message.secret ? fromTransfer(message.secret) : undefined;
    let derived;

    if (message.algorithm === 'scrypt') {
      const params = message.params;
      derived = crypto.scryptSync(password, salt, params.dkLen, {
        N: params.N,
        r: params.r,
        p: params.p,
        maxmem: params.maxmem,
      });
    } else if (message.algorithm === 'pbkdf2') {
      const params = message.params;
      derived = crypto.pbkdf2Sync(password, salt, params.iter, params.dkLen, params.digest);
    } else if (message.algorithm === 'argon2id') {
      if (typeof crypto.argon2Sync !== 'function') throw capabilityError('Native Argon2id is unavailable in this Node.js runtime');
      const params = message.params;
      derived = crypto.argon2Sync('argon2id', {
        message: password,
        nonce: salt,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
        memory: params.memory,
        passes: params.passes,
        secret,
        associatedData: params.associatedData ? fromTransfer(params.associatedData) : undefined,
      });
    } else {
      throw capabilityError(`Unsupported worker KDF algorithm: ${message.algorithm}`);
    }

    const result = Buffer.from(derived);
    const transfer = result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
    result.fill(0);
    parentPort.postMessage({ id, ok: true, result: transfer }, [transfer]);
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error?.name || 'Error', code: error?.code || 'WorkerError', message: error?.message || String(error) } });
  } finally {
    password?.fill(0);
    salt?.fill(0);
    secret?.fill(0);
  }
});

function fromTransfer(value) {
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return Buffer.from(value || '');
}

function capabilityError(message) {
  const error = new Error(message);
  error.code = 'UnsupportedAlgorithmError';
  return error;
}
