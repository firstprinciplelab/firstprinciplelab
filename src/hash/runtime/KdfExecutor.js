'use strict';

import * as crypto from 'node:crypto';
import {
  HashPolicyError,
  HashRuntimeUnsupportedError,
  normalizeHashError,
} from '../errors/HashError.js';
import { KdfScheduler } from './KdfScheduler.js';
import { KdfWorkerPool } from './KdfWorkerPool.js';

function scryptAsync(password, salt, keyLength, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLength, options, (error, result) => error ? reject(error) : resolve(result));
  });
}

function pbkdf2Async(password, salt, iterations, keyLength, digest) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, iterations, keyLength, digest, (error, result) => error ? reject(error) : resolve(result));
  });
}

function argon2Async(parameters) {
  if (typeof crypto.argon2 !== 'function') {
    return Promise.reject(new HashRuntimeUnsupportedError(
      'Native Argon2id is unavailable in this Node.js runtime',
      { code: 'HASH_ARGON2_UNAVAILABLE' },
    ));
  }
  return new Promise((resolve, reject) => {
    crypto.argon2('argon2id', parameters, (error, result) => error ? reject(error) : resolve(result));
  });
}

export class KdfExecutor {
  constructor(options = {}) {
    this.mode = normalizeMode(options.mode || 'native');
    this.scheduler = options.scheduler instanceof KdfScheduler
      ? options.scheduler
      : new KdfScheduler(options.scheduler || {});
    this.workerPool = options.workerPool instanceof KdfWorkerPool
      ? options.workerPool
      : new KdfWorkerPool(options.worker || {});
    this.maxScryptMemoryBytes = Number.isSafeInteger(options.maxScryptMemoryBytes)
      ? options.maxScryptMemoryBytes
      : 1024 * 1024 * 1024;
    this.closed = false;
  }

  /**
   * Flexible call contract:
   *   derive({ algorithm, password, salt, params }, options)
   *   derive('scrypt', { password, salt, params }, options)
   */
  derive(algorithmOrRequest, requestOrOptions = {}, maybeOptions = {}) {
    if (this.closed) return Promise.reject(new HashPolicyError('KDF executor is closed', { code: 'HASH_STATE_ERROR' }));

    const request = typeof algorithmOrRequest === 'string'
      ? { ...requestOrOptions, algorithm: normalizeAlgorithm(algorithmOrRequest) }
      : { ...(algorithmOrRequest || {}), algorithm: normalizeAlgorithm(algorithmOrRequest?.algorithm) };
    const options = typeof algorithmOrRequest === 'string' ? maybeOptions : requestOrOptions;
    validateRequest(request);

    const bytes = options.bytes ?? (
      request.password.length + request.salt.length +
      (request.secret?.length || 0) + (request.associatedData?.length || 0)
    );

    return this.scheduler.run(
      (schedulerSignal) => this._execute(request, { ...options, signal: schedulerSignal }),
      {
        operation: options.operation || `kdf.${request.algorithm}`,
        priority: options.priority || 'normal',
        tenantId: options.tenantId,
        signal: options.signal,
        timeoutMs: options.timeoutMs,
        queueTimeoutMs: options.queueTimeoutMs,
        bytes,
      },
    );
  }

  async _execute(request, options = {}) {
    const mode = normalizeMode(options.mode || options.executionMode || this.mode);
    try {
      if (mode === 'worker' || (mode === 'auto' && options.preferWorker === true)) {
        return await this.workerPool.execute(request, {
          signal: options.signal,
          timeoutMs: options.timeoutMs,
        });
      }
      return await this._native(request);
    } catch (error) {
      throw normalizeHashError(error, 'HASH_KDF_FAILED', `kdf.${request.algorithm}`);
    }
  }

  async _native(request) {
    const { algorithm, password, salt, params } = request;
    if (algorithm === 'scrypt') {
      const N = params.N || (2 ** params.ln);
      const estimated = 128 * N * params.r;
      if (!Number.isSafeInteger(N) || N <= 1 || (N & (N - 1)) !== 0) {
        throw new HashPolicyError('scrypt N must be a safe power of two', { code: 'HASH_SCRYPT_N_INVALID' });
      }
      if (!Number.isSafeInteger(estimated) || estimated > this.maxScryptMemoryBytes) {
        throw new HashPolicyError('scrypt request exceeds the configured memory limit', {
          code: 'HASH_SCRYPT_MEMORY_LIMIT',
          details: { estimated, maximum: this.maxScryptMemoryBytes },
        });
      }
      const maxmem = params.maxmem || Math.max(
        32 * 1024 * 1024,
        estimated + 128 * params.r * params.p + 8 * 1024 * 1024,
      );
      return scryptAsync(password, salt, params.dkLen || params.keyLen, {
        N,
        r: params.r,
        p: params.p,
        maxmem,
      });
    }

    if (algorithm === 'pbkdf2') {
      return pbkdf2Async(
        password,
        salt,
        params.iter,
        params.dkLen || params.keyLen,
        params.digest || 'sha256',
      );
    }

    if (algorithm === 'argon2id') {
      return argon2Async({
        message: password,
        nonce: salt,
        parallelism: params.parallelism,
        tagLength: params.tagLength || params.dkLen,
        memory: params.memory,
        passes: params.passes,
        ...(request.secret?.length ? { secret: request.secret } : {}),
        ...(request.associatedData?.length ? { associatedData: request.associatedData } : {}),
      });
    }

    throw new HashPolicyError(`Unsupported KDF algorithm: ${algorithm}`, {
      code: 'HASH_ALGORITHM_UNSUPPORTED',
    });
  }

  capabilities() {
    return Object.freeze({
      scrypt: typeof crypto.scrypt === 'function',
      pbkdf2: typeof crypto.pbkdf2 === 'function',
      argon2id: typeof crypto.argon2 === 'function',
      argon2idSync: typeof crypto.argon2Sync === 'function',
      workerThreads: true,
      executionMode: this.mode,
      runtimeFips: typeof crypto.getFips === 'function' && crypto.getFips() === 1,
      node: process.versions.node,
      openssl: process.versions.openssl,
    });
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    await this.scheduler.close({ drain: options.drain !== false, timeoutMs: options.timeoutMs });
    await this.workerPool.close({ drain: options.drain !== false });
  }
}

function validateRequest(request) {
  if (!request || typeof request !== 'object') throw new TypeError('KDF request must be an object');
  if (!Buffer.isBuffer(request.password)) throw new TypeError('KDF password material must be a Buffer');
  if (!Buffer.isBuffer(request.salt)) throw new TypeError('KDF salt must be a Buffer');
  if (!request.params || typeof request.params !== 'object') throw new TypeError('KDF params are required');
}

function normalizeAlgorithm(value) {
  const name = String(value || '').toLowerCase();
  if (name === 'pbkdf2-sha256') return 'pbkdf2';
  if (name === 'argon2') return 'argon2id';
  return name;
}

function normalizeMode(value) {
  const mode = String(value || 'native').toLowerCase();
  if (!['native', 'worker', 'auto'].includes(mode)) {
    throw new HashPolicyError(`Unknown KDF execution mode: ${mode}`, { code: 'HASH_EXECUTION_MODE_INVALID' });
  }
  return mode;
}

export default KdfExecutor;
