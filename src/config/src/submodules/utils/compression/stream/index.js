'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import fs from "fs";
import Z from "zlib";
import { Transform, PassThrough, pipeline } from "stream";
import { promisify } from "util";
import { getDictionary } from "./compression.dict/index.js";
import { TimeoutError } from "./errors/index.js";

// moved import for fs// moved import for Z// moved import for { Transform, PassThrough, pipeline }// moved import for { promisify }// moved import for { getDictionary }// moved import for { TimeoutError }

const pipelineAsync = promisify(pipeline);

const DEFAULT_DETERMINISTIC_GZIP = Object.freeze({
  level: Z.constants.Z_DEFAULT_COMPRESSION,
  mtime: 0 // reproducible
});

/**
 * Compose an AbortSignal that triggers on either the provided signal or the deadline.
 */
function composeAbortSignal(signal, deadlineMs) {
  const controller = new AbortController();
  let timer = null;

  function onAbort() {
    if (controller.signal.aborted === false) {
      controller.abort(signal && signal.reason ? signal.reason : new Error('Aborted'));
    }
  }

  if (signal && typeof signal.addEventListener === 'function') {
    if (signal.aborted === true) {
      onAbort();
    } else {
      signal.addEventListener('abort', onAbort);
    }
  }

  if (typeof deadlineMs === 'number' && isNaN(deadlineMs) === false) {
    timer = setTimeout(function onDeadline() {
      if (controller.signal.aborted === false) {
        controller.abort(new TimeoutError(deadlineMs));
      }
    }, deadlineMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  function dispose() {
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onAbort);
    }
    if (timer !== null) clearTimeout(timer);
  }

  return { signal: controller.signal, dispose: dispose };
}

/**
 * A pass-through transform that counts bytes.
 */
function byteCounter() {
  let n = 0;
  const t = new Transform({
    transform(chunk, enc, cb) {
      n += chunk.length;
      cb(null, chunk);
    }
  });
  return { stream: t, get value() { return n; } };
}

/**
 * Create an encode/compress Transform stream for the given algo.
 */
function encodeStream(opts) {
  const o = opts || {};
  let algo = typeof o.algo === 'string' ? o.algo : 'gzip';
  if (algo === 'deflateraw') algo = 'deflateRaw';

  const highWaterMark = typeof o.highWaterMark === 'number' ? o.highWaterMark : undefined;
  const chunkSize = typeof o.chunkSize === 'number' ? o.chunkSize : undefined;

  if (algo === 'gzip') {
    const level = typeof o.level === 'number' ? o.level : Z.constants.Z_DEFAULT_COMPRESSION;
    // determinism: mtime: 0
    const gzOpts = Object.assign({ level: level, mtime: 0 }, o.gzip || EMPTY, { highWaterMark: highWaterMark, chunkSize: chunkSize });
    return Z.createGzip(gzOpts);
  }

  if (algo === 'deflate' || algo === 'deflateRaw') {
    const level = typeof o.level === 'number' ? o.level : Z.constants.Z_DEFAULT_COMPRESSION;
    let dictionary = undefined;
    if (o.dict && Buffer.isBuffer(o.dict) === true) {
      dictionary = o.dict;
    } else if (o.dict && typeof o.dict === 'object' && typeof o.dict.name === 'string' && typeof o.dict.version === 'number') {
      dictionary = getDictionary(o.dict.name, o.dict.version);
    }
    const baseOpts = { level: level, dictionary: dictionary, highWaterMark: highWaterMark, chunkSize: chunkSize };
    return algo === 'deflate' ? Z.createDeflate(baseOpts) : Z.createDeflateRaw(baseOpts);
  }

  if (algo === 'br' || algo === 'brotli') {
    const params = {};
    const br = o.brotli || {};
    if (br.mode !== undefined) params[Z.constants.BROTLI_PARAM_MODE] = br.mode;
    if (br.quality !== undefined) params[Z.constants.BROTLI_PARAM_QUALITY] = br.quality;
    if (br.lgwin !== undefined) params[Z.constants.BROTLI_PARAM_LGWIN] = br.lgwin;
    if (br.lgblock !== undefined) params[Z.constants.BROTLI_PARAM_LGBLOCK] = br.lgblock;
    const brotliOpts = { params: params, highWaterMark: highWaterMark, chunkSize: chunkSize };
    return Z.createBrotliCompress(brotliOpts);
  }

  throw new (require('./errors').CodecError)('Unsupported codec for encode: ' + String(algo), { algo: algo });
}

/**
 * Create a decode/decompress Transform stream for the given algo.
 */
function decodeStream(opts) {
  const o = opts || {};
  let algo = typeof o.algo === 'string' ? o.algo : 'gzip';
  if (algo === 'deflateraw') algo = 'deflateRaw';

  const highWaterMark = typeof o.highWaterMark === 'number' ? o.highWaterMark : undefined;
  const chunkSize = typeof o.chunkSize === 'number' ? o.chunkSize : undefined;

  if (algo === 'gzip') {
    return Z.createGunzip({ highWaterMark: highWaterMark, chunkSize: chunkSize });
  }
  if (algo === 'deflate' || algo === 'deflateRaw') {
    let dictionary = undefined;
    if (o.dict && Buffer.isBuffer(o.dict) === true) {
      dictionary = o.dict;
    } else if (o.dict && typeof o.dict === 'object' && typeof o.dict.name === 'string' && typeof o.dict.version === 'number') {
      dictionary = getDictionary(o.dict.name, o.dict.version);
    }
    const baseOpts = { dictionary: dictionary, highWaterMark: highWaterMark, chunkSize: chunkSize };
    return algo === 'deflate' ? Z.createInflate(baseOpts) : Z.createInflateRaw(baseOpts);
  }
  if (algo === 'br' || algo === 'brotli') {
    return Z.createBrotliDecompress({ highWaterMark: highWaterMark, chunkSize: chunkSize });
  }

  throw new (require('./errors').CodecError)('Unsupported codec for decode: ' + String(algo), { algo: algo });
}

/**
 * Back-pressure aware pipeline with AbortSignal/deadline support.
 */
async function runPipeline(streams, opts) {
  const o = opts || {};
  const composed = composeAbortSignal(o.signal, o.deadlineMs);
  try {
    // pipeline(...streams, { signal })
    const args = streams.slice();
    args.push({ signal: composed.signal });
    await pipelineAsync.apply(null, args);
  } finally {
    composed.dispose();
  }
}

/**
 * Create a PassThrough and wire a pipeline that returns the PassThrough (Readable).
 */
function pipeToReadable(readable, transforms, opts) {
  const out = new PassThrough();
  const streams = [readable].concat(transforms).concat([out]);
  // fire and forget; caller consumes `out` and listens for 'error' if needed
  runPipeline(streams, opts).catch(function onPipeErr(err) {
    // propagate to consumer
    out.destroy(err);
  });
  return out;
}

const EMPTY = Object.freeze({});

export default {
  DEFAULT_DETERMINISTIC_GZIP,
  encodeStream,
  decodeStream,
  runPipeline,
  pipeToReadable,
  byteCounter
};


