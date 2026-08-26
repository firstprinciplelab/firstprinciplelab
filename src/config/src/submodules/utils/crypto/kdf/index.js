'use strict';
import crypto from "crypto";
import hooks from "../hooks/index.js";
import { promisify } from "util";
import { WeakParamError, makeError } from "../errors/index.js";

// moved import for crypto// moved import for { promisify }// moved import for hooks// moved import for { WeakParamError, makeError }

const scryptAsync = promisify(crypto.scrypt);
const pbkdf2Async = promisify(crypto.pbkdf2);
const hkdfAsync = promisify(crypto.hkdf);

function scrypt(pass, salt, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const N = typeof o.N === 'number' ? o.N : 16384;
  const r = typeof o.r === 'number' ? o.r : 8;
  const p = typeof o.p === 'number' ? o.p : 1;
  const dkLen = typeof o.dkLen === 'number' ? o.dkLen : 32;

  if ((N & (N - 1)) !== 0) { throw new WeakParamError('scrypt: N must be a power of two'); }
  if (dkLen < 16 || dkLen > 64) { throw new WeakParamError('scrypt: dkLen must be between 16 and 64'); }

  const start = process.hrtime.bigint();
  const pwd = Buffer.isBuffer(pass) ? pass : Buffer.from(String(pass || ''), 'utf8');
  const s = Buffer.isBuffer(salt) ? salt : Buffer.from(String(salt || ''), 'utf8');

  const kdfP = scryptAsync(pwd, s, dkLen, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return kdfP.then((buf) => {
    hooks.emitMetric('crypto_kdf_total', { name: 'scrypt' }, 1);
    hooks.emit('afterKdf', { op: 'scrypt', N, r, p, dkLen, durationNs: Number(process.hrtime.bigint() - start) });
    return Buffer.from(buf);
  });
}

function pbkdf2(pass, salt, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const iter = typeof o.iter === 'number' ? o.iter : 310000;
  const hash = typeof o.hash === 'string' ? o.hash.toLowerCase() : 'sha256';
  const dkLen = typeof o.dkLen === 'number' ? o.dkLen : 32;

  if (hash === 'sha1' || hash === 'md5') { throw new WeakParamError('pbkdf2: weak hash rejected'); }
  if (iter < 100000) { throw new WeakParamError('pbkdf2: iter is too small'); }
  if (dkLen < 16 || dkLen > 64) { throw new WeakParamError('pbkdf2: dkLen must be between 16 and 64'); }

  const start = process.hrtime.bigint();
  const pwd = Buffer.isBuffer(pass) ? pass : Buffer.from(String(pass || ''), 'utf8');
  const s = Buffer.isBuffer(salt) ? salt : Buffer.from(String(salt || ''), 'utf8');

  return pbkdf2Async(pwd, s, iter, dkLen, hash).then((buf) => {
    hooks.emitMetric('crypto_kdf_total', { name: 'pbkdf2' }, 1);
    hooks.emit('afterKdf', { op: 'pbkdf2', iter, dkLen, hash, durationNs: Number(process.hrtime.bigint() - start) });
    return Buffer.from(buf);
  });
}

function hkdf(ikm, salt, info, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const hash = typeof o.hash === 'string' ? o.hash.toLowerCase() : 'sha256';
  const length = typeof o.length === 'number' ? o.length : 32;
  if (hash === 'sha1' || hash === 'md5') { throw new WeakParamError('hkdf: weak hash rejected'); }
  if (length < 16 || length > 64) { throw new WeakParamError('hkdf: length must be between 16 and 64'); }

  const start = process.hrtime.bigint();
  const _ikm = Buffer.isBuffer(ikm) ? ikm : Buffer.from(String(ikm || ''), 'utf8');
  const _salt = Buffer.isBuffer(salt) ? salt : Buffer.from(String(salt || ''), 'utf8');
  const _info = Buffer.isBuffer(info) ? info : Buffer.from(String(info || ''), 'utf8');

  return hkdfAsync(hash, _ikm, _salt, _info, length).then((buf) => {
    hooks.emitMetric('crypto_kdf_total', { name: 'hkdf' }, 1);
    hooks.emit('afterKdf', { op: 'hkdf', hash, length, durationNs: Number(process.hrtime.bigint() - start) });
    return Buffer.from(buf);
  });
}

export default { scrypt, pbkdf2, hkdf };


