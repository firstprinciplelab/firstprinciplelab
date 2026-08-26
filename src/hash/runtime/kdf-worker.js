'use strict';

import * as crypto from 'node:crypto';
import { parentPort } from 'node:worker_threads';

parentPort.on('message', (message) => {
  const { id, algorithm, password, salt, params, secret, associatedData } = message;
  const passwordBuffer = Buffer.from(password);
  const saltBuffer = Buffer.from(salt);
  const secretBuffer = secret ? Buffer.from(secret) : undefined;
  const associatedDataBuffer = associatedData ? Buffer.from(associatedData) : undefined;
  let output;
  try {
    if (algorithm === 'scrypt') {
      const N = params.N || (2 ** params.ln);
      const estimated = 128 * N * params.r;
      const maxmem = Math.max(32 * 1024 * 1024, estimated + 128 * params.r * params.p + 8 * 1024 * 1024);
      output = crypto.scryptSync(passwordBuffer, saltBuffer, params.dkLen || params.keyLen, { N, r: params.r, p: params.p, maxmem });
    } else if (algorithm === 'pbkdf2') {
      output = crypto.pbkdf2Sync(passwordBuffer, saltBuffer, params.iter, params.dkLen || params.keyLen, params.digest || 'sha256');
    } else if (algorithm === 'argon2id') {
      if (typeof crypto.argon2Sync !== 'function') throw Object.assign(new Error('Native Argon2id is unavailable'), { code: 'HASH_ARGON2_UNAVAILABLE' });
      output = crypto.argon2Sync('argon2id', {
        message: passwordBuffer,
        nonce: saltBuffer,
        parallelism: params.parallelism,
        tagLength: params.tagLength || params.dkLen,
        memory: params.memory,
        passes: params.passes,
        ...(secretBuffer?.length ? { secret: secretBuffer } : {}),
        ...(associatedDataBuffer?.length ? { associatedData: associatedDataBuffer } : {}),
      });
    } else {
      throw Object.assign(new Error(`Unsupported KDF algorithm: ${algorithm}`), { code: 'HASH_ALGORITHM_UNSUPPORTED' });
    }

    const transfer = Uint8Array.from(output).buffer;
    parentPort.postMessage({ id, ok: true, value: transfer }, [transfer]);
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error?.name || 'Error', code: error?.code || 'HASH_WORKER_ERROR', message: error?.message || String(error) } });
  } finally {
    passwordBuffer.fill(0);
    saltBuffer.fill(0);
    secretBuffer?.fill(0);
    associatedDataBuffer?.fill(0);
    output?.fill?.(0);
  }
});
