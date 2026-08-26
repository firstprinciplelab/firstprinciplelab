'use strict';

// src/ws/core/compressor.js

import zlib from 'node:zlib';
import { Buffer } from 'node:buffer';

/**
 * RawNode WebSocket Compression Core
 * -----------------------------------------------------------------------------
 * Production-grade RFC7692 permessage-deflate engine.
 *
 * Guarantees:
 * - zero external dependencies
 * - async zlib execution only
 * - bounded input and output
 * - bounded zlib concurrency
 * - RFC7692 trailer handling
 * - no-context-takeover by default
 * - backward-compatible compressMessage/decompressMessage exports
 */

export const PERMESSAGE_DEFLATE = 'permessage-deflate';

export const DEFLATE_TRAILER = Buffer.from([0x00, 0x00, 0xff, 0xff]);

export const COMPRESSION_ERROR = Object.freeze({
  BAD_INPUT: 'WS_COMPRESSION_BAD_INPUT',
  INPUT_TOO_LARGE: 'WS_COMPRESSION_INPUT_TOO_LARGE',
  OUTPUT_TOO_LARGE: 'WS_COMPRESSION_OUTPUT_TOO_LARGE',
  INFLATE_RATIO: 'WS_COMPRESSION_INFLATE_RATIO',
  ZLIB_ERROR: 'WS_COMPRESSION_ZLIB_ERROR',
  TIMEOUT: 'WS_COMPRESSION_TIMEOUT',
  QUEUE_FULL: 'WS_COMPRESSION_QUEUE_FULL',
  DESTROYED: 'WS_COMPRESSION_DESTROYED',
  NEGOTIATION: 'WS_COMPRESSION_NEGOTIATION',
});

export const DEFAULT_COMPRESSION_OPTIONS = Object.freeze({
  enabled: true,

  /**
   * RFC7692 mode:
   * - compress with Z_SYNC_FLUSH
   * - strip trailing 00 00 ff ff before sending
   * - append 00 00 ff ff before inflating
   */
  rfc7692: true,

  /**
   * Honest implementation default:
   * current compressor is message-scoped, not context-sharing.
   */
  serverNoContextTakeover: true,
  clientNoContextTakeover: true,

  /**
   * zlib tuning. Level 3 is a good realtime tradeoff.
   */
  level: 3,
  memLevel: 7,
  strategy: zlib.constants.Z_DEFAULT_STRATEGY,
  serverMaxWindowBits: 15,
  clientMaxWindowBits: 15,

  /**
   * Avoid wasting CPU on tiny realtime packets.
   */
  threshold: 1024,

  /**
   * If compression makes payload larger, send original uncompressed frame.
   */
  preferUncompressed: true,
  minSavingsBytes: 0,
  minSavingsRatio: 0,

  /**
   * Safety caps.
   */
  maxInputBytes: 10 * 1024 * 1024,
  maxOutputBytes: 10 * 1024 * 1024,
  maxExtensionHeaderBytes: 8 * 1024,

  /**
   * Optional decompression-bomb ratio guard.
   * 0 disables ratio guard. Output byte cap always remains active.
   */
  maxInflateRatio: 0,
  minInflateRatioBytes: 4096,

  /**
   * Global zlib queue protection.
   */
  concurrency: 64,
  maxQueue: 4096,

  /**
   * Timeout is a defensive circuit breaker.
   * zlib work cannot be fully canceled once libuv has started it, but this
   * prevents awaiting a stuck operation forever.
   */
  timeoutMs: 0,
});

export class CompressionError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);

    this.name = 'CompressionError';
    this.code = options.code || COMPRESSION_ERROR.ZLIB_ERROR;
    this.closeCode = Number.isInteger(options.closeCode) ? options.closeCode : 1007;
    this.reason = message;

    this.inputBytes = options.inputBytes ?? 0;
    this.outputBytes = options.outputBytes ?? 0;
    this.zlibCode = options.zlibCode || options.cause?.code || null;
  }
}

class ZlibWorkLimiter {
  constructor(options = {}) {
    this.concurrency = toPositiveInt(options.concurrency, DEFAULT_COMPRESSION_OPTIONS.concurrency);
    this.maxQueue = toNonNegativeInt(options.maxQueue, DEFAULT_COMPRESSION_OPTIONS.maxQueue);

    this.active = 0;
    this.queue = [];
    this.destroyed = false;

    this.stats = {
      started: 0,
      completed: 0,
      failed: 0,
      queued: 0,
      rejected: 0,
      maxQueueDepth: 0,
    };
  }

  run(fn) {
    if (this.destroyed) {
      return Promise.reject(new CompressionError('Compression limiter has been destroyed', {
        code: COMPRESSION_ERROR.DESTROYED,
        closeCode: 1001,
      }));
    }

    return new Promise((resolve, reject) => {
      const job = { fn, resolve, reject };

      if (this.active < this.concurrency) {
        this._start(job);
        return;
      }

      if (this.queue.length >= this.maxQueue) {
        this.stats.rejected++;
        reject(new CompressionError('Compression work queue is full', {
          code: COMPRESSION_ERROR.QUEUE_FULL,
          closeCode: 1013,
        }));
        return;
      }

      this.queue.push(job);
      this.stats.queued++;

      if (this.queue.length > this.stats.maxQueueDepth) {
        this.stats.maxQueueDepth = this.queue.length;
      }
    });
  }

  snapshot() {
    return {
      concurrency: this.concurrency,
      maxQueue: this.maxQueue,
      active: this.active,
      queued: this.queue.length,
      destroyed: this.destroyed,
      stats: { ...this.stats },
    };
  }

  destroy() {
    this.destroyed = true;

    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job.reject(new CompressionError('Compression limiter destroyed queued work', {
        code: COMPRESSION_ERROR.DESTROYED,
        closeCode: 1001,
      }));
    }
  }

  _start(job) {
    this.active++;
    this.stats.started++;

    let p;

    try {
      p = Promise.resolve(job.fn());
    } catch (err) {
      this._finish();
      this.stats.failed++;
      job.reject(err);
      return;
    }

    p.then((value) => {
      this._finish();
      this.stats.completed++;
      job.resolve(value);
    }, (err) => {
      this._finish();
      this.stats.failed++;
      job.reject(err);
    });
  }

  _finish() {
    this.active--;

    const next = this.queue.shift();
    if (next) this._start(next);
  }
}

const GLOBAL_ZLIB_LIMITER = new ZlibWorkLimiter();

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function toNonNegativeInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.trunc(n);
}

function toWindowBits(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(8, Math.min(15, Math.trunc(n)));
}

function toCompressionLevel(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-1, Math.min(9, Math.trunc(n)));
}

function toNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;

  if (input instanceof Uint8Array) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }

  if (input instanceof ArrayBuffer) {
    return Buffer.from(input);
  }

  if (typeof input === 'string') {
    return Buffer.from(input, 'utf8');
  }

  throw new CompressionError('Compression input must be a Buffer, Uint8Array, ArrayBuffer, or string', {
    code: COMPRESSION_ERROR.BAD_INPUT,
    closeCode: 1003,
  });
}

function hasDeflateTrailer(buffer) {
  return (
    buffer.length >= 4 &&
    buffer[buffer.length - 4] === 0x00 &&
    buffer[buffer.length - 3] === 0x00 &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xff
  );
}

function stripDeflateTrailer(buffer) {
  return hasDeflateTrailer(buffer)
    ? buffer.subarray(0, buffer.length - 4)
    : buffer;
}

function appendDeflateTrailer(buffer) {
  if (hasDeflateTrailer(buffer)) return buffer;
  return Buffer.concat([buffer, DEFLATE_TRAILER], buffer.length + DEFLATE_TRAILER.length);
}

function makeDeflateOptions(options) {
  return {
    flush: zlib.constants.Z_SYNC_FLUSH,
    finishFlush: zlib.constants.Z_SYNC_FLUSH,
    level: options.level,
    memLevel: options.memLevel,
    strategy: options.strategy,
    windowBits: options.serverMaxWindowBits,
  };
}

function makeInflateOptions(options) {
  return {
    flush: zlib.constants.Z_SYNC_FLUSH,
    finishFlush: zlib.constants.Z_SYNC_FLUSH,
    windowBits: options.clientMaxWindowBits,
    maxOutputLength: options.maxOutputBytes,
  };
}

function normalizeStrategy(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return zlib.constants.Z_DEFAULT_STRATEGY;

  const allowed = new Set([
    zlib.constants.Z_FILTERED,
    zlib.constants.Z_HUFFMAN_ONLY,
    zlib.constants.Z_RLE,
    zlib.constants.Z_FIXED,
    zlib.constants.Z_DEFAULT_STRATEGY,
  ]);

  return allowed.has(n) ? n : zlib.constants.Z_DEFAULT_STRATEGY;
}

export function normalizeCompressionOptions(options = {}) {
  const maxPayload = toPositiveInt(
    options.maxPayload ?? options.maxMessageBytes,
    DEFAULT_COMPRESSION_OPTIONS.maxInputBytes
  );

  const maxInputBytes = toPositiveInt(
    options.maxInputBytes ?? options.maxCompressedBytes ?? maxPayload,
    maxPayload
  );

  const maxOutputBytes = toPositiveInt(
    options.maxOutputBytes ?? options.maxDecompressedBytes ?? maxPayload,
    maxPayload
  );

  return {
    enabled: options.enabled !== false,
    rfc7692: options.rfc7692 !== false,

    serverNoContextTakeover: options.serverNoContextTakeover !== false,
    clientNoContextTakeover: options.clientNoContextTakeover !== false,

    level: toCompressionLevel(options.level, DEFAULT_COMPRESSION_OPTIONS.level),
    memLevel: toPositiveInt(options.memLevel, DEFAULT_COMPRESSION_OPTIONS.memLevel),
    strategy: normalizeStrategy(options.strategy),

    serverMaxWindowBits: toWindowBits(
      options.serverMaxWindowBits ?? options.windowBits,
      DEFAULT_COMPRESSION_OPTIONS.serverMaxWindowBits
    ),
    clientMaxWindowBits: toWindowBits(
      options.clientMaxWindowBits ?? options.windowBits,
      DEFAULT_COMPRESSION_OPTIONS.clientMaxWindowBits
    ),

    threshold: toNonNegativeInt(options.threshold ?? options.compressThresholdBytes, DEFAULT_COMPRESSION_OPTIONS.threshold),

    preferUncompressed: options.preferUncompressed !== false,
    minSavingsBytes: toNonNegativeInt(options.minSavingsBytes, DEFAULT_COMPRESSION_OPTIONS.minSavingsBytes),
    minSavingsRatio: Math.max(0, toNumber(options.minSavingsRatio, DEFAULT_COMPRESSION_OPTIONS.minSavingsRatio)),

    maxInputBytes,
    maxOutputBytes,
    maxExtensionHeaderBytes: toPositiveInt(
      options.maxExtensionHeaderBytes,
      DEFAULT_COMPRESSION_OPTIONS.maxExtensionHeaderBytes
    ),

    maxInflateRatio: Math.max(0, toNumber(options.maxInflateRatio, DEFAULT_COMPRESSION_OPTIONS.maxInflateRatio)),
    minInflateRatioBytes: toNonNegativeInt(
      options.minInflateRatioBytes,
      DEFAULT_COMPRESSION_OPTIONS.minInflateRatioBytes
    ),

    concurrency: toPositiveInt(options.concurrency, DEFAULT_COMPRESSION_OPTIONS.concurrency),
    maxQueue: toNonNegativeInt(options.maxQueue, DEFAULT_COMPRESSION_OPTIONS.maxQueue),

    timeoutMs: toNonNegativeInt(options.timeoutMs, DEFAULT_COMPRESSION_OPTIONS.timeoutMs),

    limiter: options.limiter && typeof options.limiter.run === 'function'
      ? options.limiter
      : GLOBAL_ZLIB_LIMITER,
  };
}

function zlibAsync(method, input, options, limiter) {
  return limiter.run(() => new Promise((resolve, reject) => {
    method(input, options, (err, result) => {
      if (err) {
        reject(new CompressionError('WebSocket compression zlib operation failed', {
          code: COMPRESSION_ERROR.ZLIB_ERROR,
          closeCode: 1007,
          cause: err,
          zlibCode: err.code,
          inputBytes: input.length,
        }));
        return;
      }

      resolve(result || Buffer.alloc(0));
    });
  }));
}

function withTimeout(promise, timeoutMs, kind) {
  if (!timeoutMs) return promise;

  let timer = null;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new CompressionError(`WebSocket ${kind} timed out`, {
          code: COMPRESSION_ERROR.TIMEOUT,
          closeCode: 1011,
        }));
      }, timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function checkInputLimit(input, options) {
  if (input.length > options.maxInputBytes) {
    throw new CompressionError('WebSocket compression input exceeded configured maximum', {
      code: COMPRESSION_ERROR.INPUT_TOO_LARGE,
      closeCode: 1009,
      inputBytes: input.length,
    });
  }
}

function checkOutputLimit(output, options) {
  if (output.length > options.maxOutputBytes) {
    throw new CompressionError('WebSocket decompressed output exceeded configured maximum', {
      code: COMPRESSION_ERROR.OUTPUT_TOO_LARGE,
      closeCode: 1009,
      outputBytes: output.length,
    });
  }
}

function checkInflateRatio(input, output, options) {
  if (!options.maxInflateRatio || input.length === 0) return;
  if (output.length < options.minInflateRatioBytes) return;

  const ratio = output.length / Math.max(1, input.length);

  if (ratio > options.maxInflateRatio) {
    throw new CompressionError('WebSocket decompression ratio exceeded configured maximum', {
      code: COMPRESSION_ERROR.INFLATE_RATIO,
      closeCode: 1009,
      inputBytes: input.length,
      outputBytes: output.length,
    });
  }
}

/**
 * Backward-compatible compressor function.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string} input
 * @param {object} [options]
 * @returns {Promise<Buffer>}
 */
export async function compressMessage(input, options = {}) {
  const opts = normalizeCompressionOptions(options);
  const source = toBuffer(input);

  checkInputLimit(source, opts);

  const compressed = await withTimeout(
    zlibAsync(zlib.deflateRaw, source, makeDeflateOptions(opts), opts.limiter),
    opts.timeoutMs,
    'compression'
  );

  return opts.rfc7692 ? stripDeflateTrailer(compressed) : compressed;
}

/**
 * Backward-compatible decompressor function.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string} input
 * @param {object} [options]
 * @returns {Promise<Buffer>}
 */
export async function decompressMessage(input, options = {}) {
  const opts = normalizeCompressionOptions(options);
  const source = toBuffer(input);

  checkInputLimit(source, opts);

  const wirePayload = opts.rfc7692
    ? appendDeflateTrailer(source)
    : source;

  const decompressed = await withTimeout(
    zlibAsync(zlib.inflateRaw, wirePayload, makeInflateOptions(opts), opts.limiter),
    opts.timeoutMs,
    'decompression'
  );

  checkOutputLimit(decompressed, opts);
  checkInflateRatio(source, decompressed, opts);

  return decompressed;
}

function splitHeaderList(value, delimiter) {
  const input = String(value || '');
  const out = [];

  let current = '';
  let quote = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }

    if (ch === delimiter) {
      const trimmed = current.trim();
      if (trimmed) out.push(trimmed);
      current = '';
      continue;
    }

    current += ch;
  }

  const trimmed = current.trim();
  if (trimmed) out.push(trimmed);

  return out;
}

function normalizeParamValue(value) {
  if (value == null || value === '') return true;

  let out = String(value).trim();

  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1);
  }

  return out;
}

function parseExtensionHeader(header) {
  const extensions = [];

  for (const rawExt of splitHeaderList(header, ',')) {
    const parts = splitHeaderList(rawExt, ';');
    const name = String(parts.shift() || '').trim().toLowerCase();

    if (!name) continue;

    const params = Object.create(null);

    for (const rawParam of parts) {
      const eq = rawParam.indexOf('=');
      const key = String(eq === -1 ? rawParam : rawParam.slice(0, eq))
        .trim()
        .toLowerCase();

      if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor') {
        continue;
      }

      params[key] = normalizeParamValue(eq === -1 ? true : rawParam.slice(eq + 1));
    }

    extensions.push({ name, params });
  }

  return extensions;
}

/**
 * Negotiates a safe permessage-deflate response header.
 *
 * @param {string} clientHeader
 * @param {object} [options]
 * @returns {{accepted:boolean, header:string, params:object|null, options:object, error?:CompressionError}}
 */
export function negotiatePerMessageDeflate(clientHeader, options = {}) {
  const opts = normalizeCompressionOptions(options);

  if (!opts.enabled || !clientHeader) {
    return { accepted: false, header: '', params: null, options: opts };
  }

  if (Buffer.byteLength(String(clientHeader)) > opts.maxExtensionHeaderBytes) {
    return {
      accepted: false,
      header: '',
      params: null,
      options: opts,
      error: new CompressionError('WebSocket extension header exceeded configured maximum', {
        code: COMPRESSION_ERROR.NEGOTIATION,
        closeCode: 1002,
      }),
    };
  }

  const offer = parseExtensionHeader(clientHeader)
    .find((ext) => ext.name === PERMESSAGE_DEFLATE);

  if (!offer) {
    return { accepted: false, header: '', params: null, options: opts };
  }

  const response = [PERMESSAGE_DEFLATE];

  // Current RawNode implementation is message-scoped. Be explicit and safe.
  if (opts.serverNoContextTakeover) response.push('server_no_context_takeover');
  if (opts.clientNoContextTakeover) response.push('client_no_context_takeover');

  // Only advertise max window bits when tuned below the default.
  if (opts.serverMaxWindowBits < 15) {
    response.push(`server_max_window_bits=${opts.serverMaxWindowBits}`);
  }

  if (opts.clientMaxWindowBits < 15 || offer.params.client_max_window_bits !== undefined) {
    response.push(`client_max_window_bits=${opts.clientMaxWindowBits}`);
  }

  return {
    accepted: true,
    header: response.join('; '),
    params: offer.params,
    options: opts,
  };
}

export class PerMessageDeflate {
  constructor(options = {}) {
    this.options = normalizeCompressionOptions(options);
    this.destroyed = false;

    this.stats = {
      compressedMessages: 0,
      decompressedMessages: 0,
      skippedMessages: 0,
      skippedNoSavings: 0,
      inputBytes: 0,
      compressedBytes: 0,
      decompressedBytes: 0,
      errors: 0,
    };
  }

  shouldCompress(input, options = {}) {
    if (this.destroyed || !this.options.enabled) return false;

    const force = options.force === true || options.compress === true;
    if (force) return true;

    if (options.compress === false) return false;

    const source = toBuffer(input);
    const threshold = toNonNegativeInt(
      options.threshold ?? options.compressThresholdBytes,
      this.options.threshold
    );

    return source.length >= threshold;
  }

  async compress(input, options = {}) {
    const source = toBuffer(input);
    const force = options.force === true || options.compress === true;

    if (!force && !this.shouldCompress(source, options)) {
      this.stats.skippedMessages++;
      return {
        buffer: source,
        compressed: false,
        inputBytes: source.length,
        outputBytes: source.length,
      };
    }

    try {
      const opts = normalizeCompressionOptions({
        ...this.options,
        ...options,
      });

      const compressed = await compressMessage(source, opts);

      const savedBytes = source.length - compressed.length;
      const savedRatio = source.length > 0 ? savedBytes / source.length : 0;

      if (
        !force &&
        opts.preferUncompressed &&
        (savedBytes < opts.minSavingsBytes || savedRatio < opts.minSavingsRatio || compressed.length >= source.length)
      ) {
        this.stats.skippedNoSavings++;
        return {
          buffer: source,
          compressed: false,
          inputBytes: source.length,
          outputBytes: source.length,
        };
      }

      this.stats.compressedMessages++;
      this.stats.inputBytes += source.length;
      this.stats.compressedBytes += compressed.length;

      return {
        buffer: compressed,
        compressed: true,
        inputBytes: source.length,
        outputBytes: compressed.length,
        savedBytes,
        savedRatio,
      };
    } catch (err) {
      this.stats.errors++;
      throw err;
    }
  }

  async decompress(input, options = {}) {
    const source = toBuffer(input);

    try {
      const output = await decompressMessage(source, {
        ...this.options,
        ...options,
      });

      this.stats.decompressedMessages++;
      this.stats.inputBytes += source.length;
      this.stats.decompressedBytes += output.length;

      return output;
    } catch (err) {
      this.stats.errors++;
      throw err;
    }
  }

  snapshot() {
    return {
      destroyed: this.destroyed,
      options: {
        enabled: this.options.enabled,
        rfc7692: this.options.rfc7692,
        threshold: this.options.threshold,
        level: this.options.level,
        memLevel: this.options.memLevel,
        serverNoContextTakeover: this.options.serverNoContextTakeover,
        clientNoContextTakeover: this.options.clientNoContextTakeover,
        serverMaxWindowBits: this.options.serverMaxWindowBits,
        clientMaxWindowBits: this.options.clientMaxWindowBits,
        maxInputBytes: this.options.maxInputBytes,
        maxOutputBytes: this.options.maxOutputBytes,
        maxInflateRatio: this.options.maxInflateRatio,
      },
      stats: { ...this.stats },
      limiter: typeof this.options.limiter?.snapshot === 'function'
        ? this.options.limiter.snapshot()
        : null,
    };
  }

  destroy() {
    this.destroyed = true;
  }
}

export function createPerMessageDeflate(negotiatedExtensions = '', options = {}) {
  if (typeof negotiatedExtensions === 'string' && !negotiatedExtensions.includes(PERMESSAGE_DEFLATE)) {
    return null;
  }

  return new PerMessageDeflate(options);
}

export function compressionLimiterSnapshot() {
  return GLOBAL_ZLIB_LIMITER.snapshot();
}

export default {
  PERMESSAGE_DEFLATE,
  DEFLATE_TRAILER,
  COMPRESSION_ERROR,
  DEFAULT_COMPRESSION_OPTIONS,
  CompressionError,
  PerMessageDeflate,
  normalizeCompressionOptions,
  negotiatePerMessageDeflate,
  createPerMessageDeflate,
  compressMessage,
  decompressMessage,
  compressionLimiterSnapshot,
};
