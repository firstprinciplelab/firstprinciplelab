'use strict';

import * as crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { encodeBuffer, toOwnedBuffer, zeroize } from '../enc/Encoding.js';
import { hashError, normalizeHashError } from '../errors/HashError.js';

export class DigestService {
  constructor(runtime) { this.runtime = runtime; }

  sum(data, options = {}) {
    this.runtime.ensureReady();
    const algorithm = this._algorithm(options.algorithm || options.algo || 'sha256');
    const encoding = options.encoding || options.enc || 'hex';
    const input = this._input(data, options);
    const maximum = options.maxBytes ?? this.runtime.options.digest.maxBytes;
    if (maximum > 0 && input.length > maximum) {
      zeroize(input);
      throw hashError('OversizeError', `Digest input exceeds ${maximum} bytes`);
    }
    const started = performance.now();
    this.runtime.hookBus.dispatchSync('beforeSum', { algorithm, bytes: input.length }, this.runtime.context(options));
    try {
      const output = crypto.createHash(algorithm).update(input).digest();
      try {
        const result = encodeBuffer(output, encoding);
        const durationMs = performance.now() - started;
        this.runtime.metrics.increment('digest_total', { algorithm, result: 'ok', operation: 'sum' });
        this.runtime.metrics.observe('digest_duration_seconds', durationMs / 1000, { algorithm, operation: 'sum' });
        this.runtime._observe('hash_sum_total', { algo: algorithm, source: 'buffer' });
        this.runtime._observeDuration('hash_duration_seconds', { op: 'sum', algo: algorithm }, durationMs / 1000);
        const payload = { algorithm, algo: algorithm, encoding, enc: encoding, bytes: input.length, durationMs, source: 'buffer' };
        this.runtime.emitPublic('sum', payload);
        this.runtime.emitPublic('hash:sum', payload);
        this.runtime.hookBus.dispatchSync('onSum', payload, this.runtime.context(options));
        return result;
      } finally {
        zeroize(output);
      }
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_DIGEST_FAILED', 'digest.sum');
      this.runtime.metrics.increment('digest_total', { algorithm, result: 'error', operation: 'sum' });
      void this.runtime.reportError(normalized, { operation: 'digest.sum', algorithm });
      throw normalized;
    } finally {
      zeroize(input);
    }
  }

  async sumStream(readable, options = {}) {
    this.runtime.ensureReady();
    if (!readable || typeof readable[Symbol.asyncIterator] !== 'function') throw new TypeError('sumStream requires a readable stream or async iterable');
    const algorithm = this._algorithm(options.algorithm || options.algo || 'sha256');
    const encoding = options.encoding || options.enc || 'hex';
    const maximum = options.maxBytes ?? this.runtime.options.digest.streamMaxBytes;
    const started = performance.now();
    let bytes = 0;
    let timer = null;
    let timedOut = false;
    const digest = crypto.createHash(algorithm);
    const timeoutMs = options.timeoutMs ?? options.deadlineMs ?? this.runtime.options.digest.timeoutMs;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        const error = hashError('TimeoutError', 'Digest stream exceeded its deadline');
        try { readable.destroy?.(error); } catch {}
      }, timeoutMs);
      timer.unref?.();
    }
    await this.runtime.hookBus.dispatch('beforeSum', { algorithm, stream: true }, this.runtime.context(options));
    try {
      for await (const chunk of readable) {
        if (options.signal?.aborted) throw hashError('AbortError', 'Digest stream was aborted');
        if (timedOut) throw hashError('TimeoutError', 'Digest stream exceeded its deadline');
        const buffer = Buffer.isBuffer(chunk) ? chunk : toOwnedBuffer(chunk);
        bytes += buffer.length;
        if (maximum > 0 && bytes > maximum) throw hashError('OversizeError', `Digest stream exceeds ${maximum} bytes`);
        digest.update(buffer);
        if (!Buffer.isBuffer(chunk)) zeroize(buffer);
      }
      const output = digest.digest();
      try {
        const result = encodeBuffer(output, encoding);
        const durationMs = performance.now() - started;
        const source = options._source || options.source || 'stream';
        this.runtime.metrics.increment('digest_total', { algorithm, result: 'ok', operation: source });
        this.runtime.metrics.observe('digest_duration_seconds', durationMs / 1000, { algorithm, operation: source });
        this.runtime._observe('hash_sum_total', { algo: algorithm, source });
        this.runtime._observeDuration('hash_duration_seconds', { op: source === 'stream' ? 'sumStream' : 'sumFile', algo: algorithm }, durationMs / 1000);
        const payload = { algorithm, algo: algorithm, encoding, enc: encoding, bytes, stream: true, durationMs, source };
        this.runtime.emitPublic('sum', payload);
        this.runtime.emitPublic('hash:sum', payload);
        await this.runtime.hookBus.dispatch('onSum', payload, this.runtime.context(options));
        return result;
      } finally {
        zeroize(output);
      }
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_DIGEST_STREAM_FAILED', 'digest.stream');
      this.runtime.metrics.increment('digest_total', { algorithm, result: 'error', operation: 'stream' });
      await this.runtime.reportError(normalized, { operation: 'digest.stream', algorithm, bytes });
      throw normalized;
    } finally {
      clearTimeout(timer);
    }
  }

  async sumFile(filePath, options = {}) {
    if (typeof filePath !== 'string' && !(filePath instanceof URL)) throw new TypeError('sumFile requires a file path or URL');
    const stream = createReadStream(filePath, options.file || {});
    return this.sumStream(stream, { ...options, _source: 'file' });
  }

  supportedAlgorithms() {
    const hashes = new Set(crypto.getHashes().map((entry) => entry.toLowerCase()));
    const allowed = ['sha256', 'sha512'];
    if (!this.runtime.getFIPSOnly() && hashes.has('blake2b512')) allowed.push('blake2b512');
    return allowed;
  }

  _algorithm(value) {
    const algorithm = String(value || '').toLowerCase();
    if (!this.supportedAlgorithms().includes(algorithm)) throw hashError('UnsupportedAlgorithmError', `Unsupported content digest algorithm: ${algorithm}`);
    return algorithm;
  }

  _input(value, options) {
    if (value !== null && typeof value === 'object' && !Buffer.isBuffer(value) && !ArrayBuffer.isView(value) && !(value instanceof ArrayBuffer)) {
      return Buffer.from(this.runtime.canonical.stringify(value, { version: options.canonical || options.canonicalVersion || this.runtime.options.canonical.defaultVersion, ...options.canonicalOptions }), 'utf8');
    }
    return toOwnedBuffer(value, { allowCoercion: true });
  }
}

export default DigestService;
