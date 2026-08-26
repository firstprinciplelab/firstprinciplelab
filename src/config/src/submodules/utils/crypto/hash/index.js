'use strict';
import fs from "fs";
import crypto from "crypto";
import hooks from "../hooks/index.js";
import { Writable } from "stream";
import { pipeline } from "stream/promises";
import { makeError, WeakParamError } from "../errors/index.js";

// moved import for fs// moved import for crypto// moved import for { Writable }// moved import for { pipeline }// moved import for hooks// moved import for { makeError, WeakParamError }

function assertAlgo(algo) {
  if (typeof algo !== 'string') { throw new WeakParamError('hash: algo must be string'); }
  const lower = algo.toLowerCase();
  if (lower === 'md5' || lower === 'sha1' || lower.indexOf('ripemd') !== -1) {
    throw makeError('PolicyViolationError', 'Legacy/weak hash not allowed', { algo });
  }
  return lower;
}

function hash(data, algo = 'sha256') {
  const alg = assertAlgo(algo);
  const start = process.hrtime.bigint();
  const h = crypto.createHash(alg);
  h.update(Buffer.isBuffer(data) ? data : Buffer.from(data || '', 'utf8'));
  const digest = h.digest();
  hooks.emitMetric('crypto_hash_total', { algo: alg }, 1);
  hooks.emitMetric('crypto_bytes_in_total', {}, (Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data || ''))));
  hooks.emitMetric('crypto_bytes_out_total', {}, digest.length);
  hooks.emit('afterKdf', { op: 'hash', algo: alg, durationNs: Number(process.hrtime.bigint() - start) });
  return digest;
}

function hmac(key, data, algo = 'sha256') {
  const alg = assertAlgo(algo);
  const start = process.hrtime.bigint();
  const hm = crypto.createHmac(alg, Buffer.isBuffer(key) ? key : Buffer.from(key || '', 'utf8'));
  hm.update(Buffer.isBuffer(data) ? data : Buffer.from(data || '', 'utf8'));
  const out = hm.digest();
  hooks.emitMetric('crypto_hash_total', { algo: 'hmac-' + alg }, 1);
  hooks.emit('afterKdf', { op: 'hmac', algo: alg, durationNs: Number(process.hrtime.bigint() - start) });
  return out;
}

function hashStream(readable, algo = 'sha256') {
  const alg = assertAlgo(algo);
  const start = process.hrtime.bigint();
  const hasher = crypto.createHash(alg);
  let bytesIn = 0;

  const sink = new Writable({
    write(chunk, _enc, cb) {
      try {
        bytesIn += chunk.length;
        hasher.update(chunk);
        cb();
      } catch (e) { cb(e); }
    }
  });

  return pipeline(readable, sink).then(() => {
    const digest = hasher.digest();
    hooks.emitMetric('crypto_hash_total', { algo: alg }, 1);
    hooks.emitMetric('crypto_bytes_in_total', {}, bytesIn);
    hooks.emitMetric('crypto_bytes_out_total', {}, digest.length);
    hooks.emit('afterKdf', { op: 'hashStream', algo: alg, durationNs: Number(process.hrtime.bigint() - start) });
    return digest;
  });
}

function hashFile(path, algo = 'sha256', opts) {
  if (typeof path !== 'string') { throw new WeakParamError('hashFile: path must be string'); }
  const read = fs.createReadStream(path);
  const options = opts && typeof opts === 'object' ? opts : {};
  const { signal } = options;
  // stream/promises.pipeline supports AbortSignal via options on Node >= 16
  return hashStream(read, algo).then((digest) => digest, (err) => {
    if (signal && signal.aborted === true) { throw makeError('TimeoutError', 'hashFile aborted'); }
    throw err;
  });
}

export default { hash, hmac, hashStream, hashFile };


