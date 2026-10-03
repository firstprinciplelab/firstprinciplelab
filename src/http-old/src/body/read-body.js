'use strict';

import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import {
  PayloadTooLargeError,
  BadRequestError,
  RequestTimeoutError,
  ClientAbortedError,
  UnsupportedMediaTypeError,
} from '../errors/index.js';
import { parseBytes } from './support.js';

/**
 * Bounded request-body reader.
 *
 * The implementation intentionally avoids async iteration and stream.pipeline()
 * over IncomingMessage. Both helpers destroy the input stream when a consumer
 * exits early, which can turn a clean 4xx response into a socket-level parser
 * error. RawNode instead drains rejected bodies and preserves the HTTP response.
 */
export class BodyReader {
  constructor(options = {}) {
    this.limitBytes = parseBytes(options.limitBytes ?? options.limit ?? 1_048_576);
    this.compressedLimitBytes = parseBytes(options.compressedLimitBytes ?? options.compressedLimit ?? this.limitBytes);
    this.timeoutMs = Math.max(0, Number(options.timeoutMs || options.timeout || 0));
    this.inflate = options.inflate !== false;
    this.verifyLength = options.verifyLength !== false;
    this.drainOnError = options.drainOnError !== false;
    this.allowConsumed = options.allowConsumed === true;
    this.signal = options.signal || null;
  }

  async read(req) {
    const measure = req?.app?._metrics?.enabled === true;
    const started = measure ? performance.now() : 0;
    try {
      if (req._bodyConsumed && !this.allowConsumed) {
        throw new BadRequestError('Request body has already been consumed', { code: 'HTTP_BODY_ALREADY_CONSUMED' });
      }
      req._bodyConsumed = true;

      const contentLength = parseContentLength(req.headers?.['content-length']);
      const encoding = normalizeEncoding(req.headers?.['content-encoding']);

      // Preserve the historical classification: the wire-size limit is checked
      // first, even for identity bodies, then the decoded-body limit.
      if (contentLength != null && contentLength > this.compressedLimitBytes) {
        drainRequest(req, this.drainOnError);
        throw new PayloadTooLargeError('Payload too large', {
          code: 'HTTP_BODY_COMPRESSED_LIMIT',
          details: { limitBytes: this.compressedLimitBytes, contentLength },
        });
      }
      if (encoding === 'identity' && contentLength != null && contentLength > this.limitBytes) {
        drainRequest(req, this.drainOnError);
        throw new PayloadTooLargeError('Payload too large', {
          code: 'HTTP_BODY_LIMIT',
          details: { limitBytes: this.limitBytes, contentLength },
        });
      }

      const common = {
        contentLength,
        verifyLength: this.verifyLength,
        timeoutMs: this.timeoutMs,
        signal: this.signal || req.signal,
        drainOnError: this.drainOnError,
      };

      if (encoding === 'identity') {
        return await readIdentity(req, { ...common, limitBytes: this.limitBytes });
      }
      if (!this.inflate) {
        drainRequest(req, this.drainOnError);
        throw new UnsupportedMediaTypeError('Compressed request bodies are disabled', {
          code: 'HTTP_BODY_INFLATE_DISABLED',
        });
      }
      return await readEncoded(req, encoding, {
        ...common,
        limitBytes: this.limitBytes,
        compressedLimitBytes: this.compressedLimitBytes,
      });
    } finally {
      if (measure) req.app._metrics.recordBodyParse(performance.now() - started);
    }
  }

}

export async function readBody(req, options = {}) {
  return new BodyReader(options).read(req);
}

function readIdentity(req, options) {
  const {
    limitBytes,
    contentLength,
    verifyLength,
    timeoutMs,
    signal,
    drainOnError,
  } = options;

  return new Promise((resolve, reject) => {
    const chunks = contentLength == null ? [] : null;
    const output = contentLength == null ? null : Buffer.allocUnsafe(contentLength);
    let total = 0;
    let settled = false;
    let timer = null;
    let abortHandler = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('aborted', onAborted);
      req.off('error', onError);
    };

    const fail = (error, { drain = drainOnError } = {}) => {
      if (settled) return;
      settled = true;
      cleanup();
      drainRequest(req, drain);
      reject(error);
    };

    const succeed = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const onData = (raw) => {
      if (settled) return;
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      const nextTotal = total + chunk.length;
      if (nextTotal > limitBytes) {
        fail(new PayloadTooLargeError('Payload too large', {
          code: 'HTTP_BODY_LIMIT',
          details: { limitBytes, receivedBytes: nextTotal },
        }));
        return;
      }
      if (output && nextTotal > output.length) {
        fail(new BadRequestError('Content-Length does not match received body', {
          code: 'HTTP_CONTENT_LENGTH_MISMATCH',
          details: { expected: contentLength, receivedAtLeast: nextTotal },
          destroyAfterResponse: true,
        }));
        return;
      }
      if (output) chunk.copy(output, total);
      else chunks.push(chunk);
      total = nextTotal;
    };

    const onEnd = () => {
      if (verifyLength && contentLength != null && total !== contentLength) {
        fail(new BadRequestError('Content-Length does not match received body', {
          code: 'HTTP_CONTENT_LENGTH_MISMATCH',
          details: { expected: contentLength, received: total },
        }), { drain: false });
        return;
      }
      if (output) return succeed(total === output.length ? output : output.subarray(0, total));
      if (chunks.length === 0) return succeed(Buffer.alloc(0));
      if (chunks.length === 1) return succeed(chunks[0]);
      succeed(Buffer.concat(chunks, total));
    };

    const onAborted = () => fail(new ClientAbortedError('Request body aborted'), { drain: false });
    const onError = (error) => fail(error, { drain: false });

    req.on('data', onData);
    req.once('end', onEnd);
    req.once('aborted', onAborted);
    req.once('error', onError);

    installDeadline({ timeoutMs, signal, fail, setTimer: (value) => { timer = value; }, setAbort: (value) => { abortHandler = value; } });
    if (req.readableEnded) queueMicrotask(onEnd);
  });
}

function readEncoded(req, encoding, options) {
  const {
    limitBytes,
    compressedLimitBytes,
    contentLength,
    verifyLength,
    timeoutMs,
    signal,
    drainOnError,
  } = options;
  const decoder = createDecoder(encoding);

  return new Promise((resolve, reject) => {
    const chunks = [];
    let compressedBytes = 0;
    let decodedBytes = 0;
    let inputEnded = false;
    let settled = false;
    let timer = null;
    let abortHandler = null;
    let waitingForDrain = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      req.off('data', onInput);
      req.off('end', onInputEnd);
      req.off('aborted', onAborted);
      req.off('error', onInputError);
      decoder.off('data', onOutput);
      decoder.off('end', onOutputEnd);
      decoder.off('error', onDecoderError);
      decoder.off('drain', onDecoderDrain);
    };

    const stopDecoder = () => {
      // Keep a temporary error sink while destruction settles so zlib cannot
      // surface an uncaught asynchronous error after the HTTP error is handled.
      decoder.once('error', () => {});
      try { decoder.destroy(); } catch {}
    };

    const fail = (error, { drain = drainOnError, destroyDecoder = true } = {}) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (destroyDecoder) stopDecoder();
      drainRequest(req, drain);
      reject(error);
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (verifyLength && contentLength != null && compressedBytes !== contentLength) {
        reject(new BadRequestError('Content-Length does not match received body', {
          code: 'HTTP_CONTENT_LENGTH_MISMATCH',
          details: { expected: contentLength, received: compressedBytes },
        }));
        return;
      }
      if (chunks.length === 0) resolve(Buffer.alloc(0));
      else if (chunks.length === 1) resolve(chunks[0]);
      else resolve(Buffer.concat(chunks, decodedBytes));
    };

    const onInput = (raw) => {
      if (settled) return;
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      compressedBytes += chunk.length;
      if (compressedBytes > compressedLimitBytes) {
        fail(new PayloadTooLargeError('Payload too large', {
          code: 'HTTP_BODY_COMPRESSED_LIMIT',
          details: { limitBytes: compressedLimitBytes, receivedBytes: compressedBytes },
        }));
        return;
      }
      if (!decoder.write(chunk) && !waitingForDrain) {
        waitingForDrain = true;
        req.pause();
      }
    };

    const onDecoderDrain = () => {
      waitingForDrain = false;
      if (!settled && !inputEnded) req.resume();
    };

    const onInputEnd = () => {
      inputEnded = true;
      if (!settled) decoder.end();
    };

    const onOutput = (raw) => {
      if (settled) return;
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      decodedBytes += chunk.length;
      if (decodedBytes > limitBytes) {
        fail(new PayloadTooLargeError('Payload too large', {
          code: 'HTTP_BODY_LIMIT',
          details: { limitBytes, receivedBytes: decodedBytes },
        }));
        return;
      }
      chunks.push(chunk);
    };

    const onOutputEnd = () => succeed();
    const onDecoderError = (error) => {
      fail(new BadRequestError('Invalid compressed request body', {
        code: 'HTTP_BODY_DECOMPRESSION_FAILED',
        cause: error,
      }), { destroyDecoder: false });
    };
    const onAborted = () => fail(new ClientAbortedError('Request body aborted'), { drain: false });
    const onInputError = (error) => fail(error, { drain: false });

    req.on('data', onInput);
    req.once('end', onInputEnd);
    req.once('aborted', onAborted);
    req.once('error', onInputError);
    decoder.on('data', onOutput);
    decoder.once('end', onOutputEnd);
    decoder.once('error', onDecoderError);
    decoder.on('drain', onDecoderDrain);

    installDeadline({ timeoutMs, signal, fail, setTimer: (value) => { timer = value; }, setAbort: (value) => { abortHandler = value; } });
    if (req.readableEnded) queueMicrotask(onInputEnd);
  });
}

function installDeadline({ timeoutMs, signal, fail, setTimer, setAbort }) {
  if (timeoutMs > 0) {
    const timer = setTimeout(() => fail(new RequestTimeoutError('Request body timed out', {
      code: 'HTTP_BODY_TIMEOUT',
      details: { timeoutMs },
    })), timeoutMs);
    timer.unref?.();
    setTimer(timer);
  }
  if (!signal) return;
  if (signal.aborted) {
    queueMicrotask(() => fail(new ClientAbortedError('Request body aborted', { cause: signal.reason })));
    return;
  }
  const abortHandler = () => fail(new ClientAbortedError('Request body aborted', { cause: signal.reason }));
  setAbort(abortHandler);
  signal.addEventListener('abort', abortHandler, { once: true });
}

function drainRequest(req, enabled) {
  if (!enabled || !req || req.destroyed || req.readableEnded) return;
  try { req.resume(); } catch {}
}

function parseContentLength(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new BadRequestError('Invalid Content-Length', { code: 'HTTP_INVALID_CONTENT_LENGTH' });
  }
  return number;
}

function normalizeEncoding(value) {
  const encoding = String(value || 'identity').trim().toLowerCase();
  // Multiple content-codings require reverse decoding and are deliberately
  // rejected until explicitly configured; silently accepting them is unsafe.
  if (!encoding || encoding === 'identity') return 'identity';
  if (encoding.includes(',')) {
    throw new UnsupportedMediaTypeError('Multiple Content-Encoding values are not supported', {
      code: 'HTTP_UNSUPPORTED_CONTENT_ENCODING',
    });
  }
  return encoding;
}

function createDecoder(encoding) {
  if (encoding === 'gzip' || encoding === 'x-gzip') return zlib.createGunzip();
  if (encoding === 'deflate') return zlib.createInflate();
  if (encoding === 'br') return zlib.createBrotliDecompress();
  throw new UnsupportedMediaTypeError(`Unsupported Content-Encoding '${encoding}'`, {
    code: 'HTTP_UNSUPPORTED_CONTENT_ENCODING',
  });
}
