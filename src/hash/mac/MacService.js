'use strict';

import * as crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { decodeEncoded, encodeBuffer, constantTimeEqualOwned, toOwnedBuffer, zeroize } from '../enc/Encoding.js';
import { hashError, normalizeHashError } from '../errors/HashError.js';

export class MacService {
  constructor(runtime) { this.runtime = runtime; }

  sign(key, data, options = {}) {
    this.runtime.ensureReady();
    const algorithm = this._algorithm(options.algorithm || options.algo || 'sha256');
    const encoding = options.encoding || options.enc || 'hex';
    const keyBuffer = toOwnedBuffer(key, { allowCoercion: true });
    const dataBuffer = this._input(data, options);
    const started = performance.now();
    this.runtime.hookBus.dispatchSync('beforeHmac', { algorithm, bytes: dataBuffer.length }, this.runtime.context(options));
    try {
      const hmac = crypto.createHmac(algorithm, keyBuffer);
      if (options.context) hmac.update(domainPrefix(options.context));
      const output = hmac.update(dataBuffer).digest();
      try {
        const result = encodeBuffer(output, encoding);
        const durationMs = performance.now() - started;
        this.runtime.metrics.increment('hmac_total', { algorithm, result: 'ok', operation: 'sign' });
        this.runtime.metrics.observe('hmac_duration_seconds', durationMs / 1000, { algorithm, operation: 'sign' });
        this.runtime._observe('hash_hmac_total', { algo: algorithm, result: 'ok' });
        this.runtime._observeDuration('hash_duration_seconds', { op: 'hmacSign', algo: algorithm }, durationMs / 1000);
        const payload = { operation: 'sign', op: 'sign', algorithm, algo: algorithm, encoding, enc: encoding, bytes: dataBuffer.length, durationMs, context: options.context ? String(options.context) : null };
        this.runtime.emitPublic('hmac:sign', payload);
        this.runtime.emitPublic('hash:hmac', payload);
        this.runtime.hookBus.dispatchSync('onHmac', payload, this.runtime.context(options));
        return result;
      } finally {
        zeroize(output);
      }
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_HMAC_FAILED', 'hmac.sign');
      this.runtime.metrics.increment('hmac_total', { algorithm, result: 'error', operation: 'sign' });
      void this.runtime.reportError(normalized, { operation: 'hmac.sign', algorithm });
      throw normalized;
    } finally {
      zeroize(keyBuffer, dataBuffer);
    }
  }

  verify(key, data, signature, options = {}) {
    this.runtime.ensureReady();
    const algorithm = this._algorithm(options.algorithm || options.algo || 'sha256');
    const encoding = options.encoding || options.enc || 'auto';
    const keyBuffer = toOwnedBuffer(key, { allowCoercion: true });
    const dataBuffer = this._input(data, options);
    const expected = decodeEncoded(signature, encoding, { minBytes: 16, maxBytes: 1024 });
    const started = performance.now();
    let actual;
    try {
      const hmac = crypto.createHmac(algorithm, keyBuffer);
      if (options.context) hmac.update(domainPrefix(options.context));
      actual = hmac.update(dataBuffer).digest();
      const ok = constantTimeEqualOwned(actual, expected);
      const durationMs = performance.now() - started;
      this.runtime.metrics.increment('hmac_total', { algorithm, result: ok ? 'ok' : 'mismatch', operation: 'verify' });
      this.runtime.metrics.observe('hmac_duration_seconds', durationMs / 1000, { algorithm, operation: 'verify' });
      this.runtime._observe('hash_hmac_total', { algo: algorithm, result: ok ? 'ok' : 'mismatch' });
      this.runtime._observeDuration('hash_duration_seconds', { op: 'hmacVerify', algo: algorithm }, durationMs / 1000);
      const payload = { operation: 'verify', op: 'verify', algorithm, algo: algorithm, ok, durationMs, context: options.context ? String(options.context) : null };
      this.runtime.emitPublic('hmac:verify', payload);
      this.runtime.emitPublic('hash:hmac', payload);
      this.runtime.hookBus.dispatchSync('onHmac', payload, this.runtime.context(options));
      return ok;
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_HMAC_VERIFY_FAILED', 'hmac.verify');
      this.runtime.metrics.increment('hmac_total', { algorithm, result: 'error', operation: 'verify' });
      void this.runtime.reportError(normalized, { operation: 'hmac.verify', algorithm });
      throw normalized;
    } finally {
      zeroize(keyBuffer, dataBuffer, expected, actual);
    }
  }

  async signStream(key, readable, options = {}) {
    this.runtime.ensureReady();
    if (!readable || typeof readable[Symbol.asyncIterator] !== 'function') throw new TypeError('signStream requires a readable stream or async iterable');
    const algorithm = this._algorithm(options.algorithm || options.algo || 'sha256');
    const encoding = options.encoding || options.enc || 'hex';
    const keyBuffer = toOwnedBuffer(key, { allowCoercion: true });
    const started = performance.now();
    const maximum = options.maxBytes ?? this.runtime.options.mac.streamMaxBytes;
    const hmac = crypto.createHmac(algorithm, keyBuffer);
    if (options.context) hmac.update(domainPrefix(options.context));
    let bytes = 0;
    let timer;
    let timedOut = false;
    if ((options.timeoutMs ?? this.runtime.options.mac.timeoutMs) > 0) {
      const timeoutMs = options.timeoutMs ?? this.runtime.options.mac.timeoutMs;
      timer = setTimeout(() => { timedOut = true; try { readable.destroy?.(hashError('TimeoutError', 'HMAC stream exceeded its deadline')); } catch {} }, timeoutMs);
      timer.unref?.();
    }
    try {
      for await (const chunk of readable) {
        if (options.signal?.aborted) throw hashError('AbortError', 'HMAC stream was aborted');
        if (timedOut) throw hashError('TimeoutError', 'HMAC stream exceeded its deadline');
        const buffer = Buffer.isBuffer(chunk) ? chunk : toOwnedBuffer(chunk);
        bytes += buffer.length;
        if (maximum > 0 && bytes > maximum) throw hashError('OversizeError', `HMAC stream exceeds ${maximum} bytes`);
        hmac.update(buffer);
        if (!Buffer.isBuffer(chunk)) zeroize(buffer);
      }
      const output = hmac.digest();
      try {
        const result = encodeBuffer(output, encoding);
        const durationMs = performance.now() - started;
        this.runtime.metrics.increment('hmac_total', { algorithm, result: 'ok', operation: 'stream' });
        this.runtime.metrics.observe('hmac_duration_seconds', durationMs / 1000, { algorithm, operation: 'stream' });
        const payload = { operation: 'stream', op: 'stream', algorithm, algo: algorithm, encoding, enc: encoding, bytes, durationMs, context: options.context ? String(options.context) : null };
        this.runtime.emitPublic('hmac:sign', payload);
        this.runtime.emitPublic('hash:hmac', payload);
        await this.runtime.hookBus.dispatch('onHmac', payload, this.runtime.context(options));
        return result;
      } finally {
        zeroize(output);
      }
    } finally {
      clearTimeout(timer);
      zeroize(keyBuffer);
    }
  }

  _algorithm(value) {
    const algorithm = String(value || '').toLowerCase();
    if (algorithm !== 'sha256' && algorithm !== 'sha512') throw hashError('PolicyViolationError', 'HMAC algorithm must be sha256 or sha512');
    return algorithm;
  }

  _input(value, options) {
    if (value !== null && typeof value === 'object' && !Buffer.isBuffer(value) && !ArrayBuffer.isView(value) && !(value instanceof ArrayBuffer)) {
      return Buffer.from(this.runtime.canonical.stringify(value, { version: options.canonical || options.canonicalVersion || this.runtime.options.canonical.defaultVersion, ...options.canonicalOptions }), 'utf8');
    }
    return toOwnedBuffer(value, { allowCoercion: true });
  }
}

function domainPrefix(context) {
  const value = Buffer.from(String(context), 'utf8');
  const length = Buffer.allocUnsafe(4);
  length.writeUInt32BE(value.length);
  return Buffer.concat([Buffer.from('rawnode:hmac:v2\0', 'utf8'), length, value]);
}

export default MacService;
