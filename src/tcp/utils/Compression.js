'use strict';

import zlib from 'node:zlib';
import { TcpCapacityError, TcpTimeoutError } from '../errors/TcpError.js';

export const COMPRESSION_ALGO = Object.freeze({ NONE: 'none', DEFLATE: 'deflate' });
export function shouldCompress(byteLen, thresholdBytes) { return thresholdBytes > 0 && byteLen >= thresholdBytes; }

function abortError(signal) { return signal?.reason instanceof Error ? signal.reason : new Error('ABORTED'); }

function withTimeout(operation, options = {}) {
  const timeoutMs = Number(options.timeoutMs) || 0;
  const signal = options.signal;
  if (!timeoutMs && !signal) return operation;
  return new Promise((resolve, reject) => {
    let settled = false; let timer = null;
    const finish = (fn, value) => { if (settled) return; settled = true; if (timer) clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); fn(value); };
    const onAbort = () => finish(reject, abortError(signal));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (timeoutMs > 0) { timer = setTimeout(() => finish(reject, new TcpTimeoutError('Compression operation timed out', { code: 'TCP_COMPRESSION_TIMEOUT' })), timeoutMs); if (options.unrefTimers) timer.unref?.(); }
    Promise.resolve(operation).then((v) => finish(resolve, v), (e) => finish(reject, e));
  });
}

export function deflateRaw(buf, level = 6, options = {}) {
  const input = Buffer.from(buf);
  const maxInputBytes = Number(options.maxInputBytes) || Infinity;
  if (input.length > maxInputBytes) return Promise.reject(new TcpCapacityError('Compression input limit exceeded', { code: 'TCP_COMPRESSION_INPUT_LIMIT', meta: { inputBytes: input.length, maxInputBytes } }));
  const promise = new Promise((resolve, reject) => zlib.deflateRaw(input, { level }, (error, output) => error ? reject(error) : resolve(output)));
  return withTimeout(promise, options);
}

export function inflateRawLimited(buf, maxOutputBytes = 8 * 1024 * 1024, options = {}) {
  const input = Buffer.from(buf);
  const maxInputBytes = Number(options.maxInputBytes) || Infinity;
  const maxRatio = Number(options.maxRatio) || 0;
  const ratioGraceBytes = Math.max(0, Number(options.ratioGraceBytes) || 64 * 1024);
  if (input.length > maxInputBytes) return Promise.reject(new TcpCapacityError('Compressed input limit exceeded', { code: 'TCP_COMPRESSED_INPUT_LIMIT', meta: { inputBytes: input.length, maxInputBytes } }));
  const operation = new Promise((resolve, reject) => {
    const inflater = zlib.createInflateRaw();
    const chunks = []; let total = 0; let finished = false;
    const fail = (error) => { if (finished) return; finished = true; try { inflater.destroy(); } catch {} reject(error); };
    inflater.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxOutputBytes) return fail(new TcpCapacityError('Inflate output limit exceeded', { code: 'TCP_INFLATE_LIMIT_EXCEEDED', meta: { total, maxOutputBytes } }));
      if (maxRatio > 0 && input.length > 0 && total > ratioGraceBytes && total / input.length > maxRatio) return fail(new TcpCapacityError('Compression ratio limit exceeded', { code: 'TCP_COMPRESSION_RATIO_EXCEEDED', meta: { ratio: total / input.length, maxRatio } }));
      chunks.push(chunk);
    });
    inflater.once('end', () => { if (finished) return; finished = true; resolve(Buffer.concat(chunks, total)); });
    inflater.once('error', fail);
    inflater.end(input);
  });
  return withTimeout(operation, options);
}

export async function compress(algorithm, buf, options = {}) {
  if (!algorithm || algorithm === COMPRESSION_ALGO.NONE) return Buffer.from(buf);
  if (algorithm === COMPRESSION_ALGO.DEFLATE) return deflateRaw(buf, Number.isFinite(options.level) ? options.level : 6, options);
  throw new Error(`UNSUPPORTED_COMPRESSION:${algorithm}`);
}
export async function decompress(algorithm, buf, options = {}) {
  if (!algorithm || algorithm === COMPRESSION_ALGO.NONE) return Buffer.from(buf);
  if (algorithm === COMPRESSION_ALGO.DEFLATE) return inflateRawLimited(buf, Number.isFinite(options.maxOutputBytes) ? options.maxOutputBytes : 8 * 1024 * 1024, options);
  throw new Error(`UNSUPPORTED_COMPRESSION:${algorithm}`);
}
