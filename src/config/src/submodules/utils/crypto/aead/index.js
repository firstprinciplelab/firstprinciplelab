'use strict';
import fs from "fs";
import crypto from "crypto";
import hooks from "../hooks/index.js";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
import { randomNonce96, withAbortDeadline, incrementIv96 } from "../util/index.js";
import { makeError, WeakParamError, BadTagError, TimeoutError } from "../errors/index.js";

// moved import for fs// moved import for crypto// moved import for { Transform }// moved import for { pipeline }// moved import for hooks// moved import for { randomNonce96, withAbortDeadline, incrementIv96 }// moved import for { makeError, WeakParamError, BadTagError, TimeoutError }

const AEAD_ALG = 'aes-256-gcm';

function _validateKeyIv(key, iv, tagLength) {
  if (Buffer.isBuffer(key) === false || key.length !== 32) {
    throw new WeakParamError('AES-256-GCM requires 32-byte key');
  }
  if (iv && (Buffer.isBuffer(iv) === false || iv.length !== 12)) {
    throw new WeakParamError('GCM iv must be 12 bytes');
  }
  if (tagLength && (tagLength !== 16 && tagLength !== 12)) {
    throw new WeakParamError('GCM tagLength must be 16 or 12 bytes');
  }
}

async function encrypt(key, plaintext, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const tagLength = typeof options.tagLength === 'number' ? options.tagLength : 16;
  const ad = options.ad ? (Buffer.isBuffer(options.ad) ? options.ad : Buffer.from(options.ad)) : null;
  const iv = options.iv ? options.iv : await randomNonce96();

  _validateKeyIv(key, iv, tagLength);
  const start = process.hrtime.bigint();
  const cipher = crypto.createCipheriv(AEAD_ALG, key, iv, { authTagLength: tagLength });

  if (ad) { cipher.setAAD(ad); }
  const ct1 = cipher.update(Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(String(plaintext || ''), 'utf8'));
  const ct2 = cipher.final();
  const tag = cipher.getAuthTag();

  hooks.emitMetric('crypto_encrypt_total', { alg: 'AES-256-GCM' }, 1);
  hooks.emitMetric('crypto_bytes_in_total', {}, (Buffer.isBuffer(plaintext) ? plaintext.length : Buffer.byteLength(String(plaintext || ''))));
  hooks.emitMetric('crypto_bytes_out_total', {}, (ct1.length + ct2.length + tag.length));
  hooks.emit('afterEncrypt', { op: 'aead.encrypt', alg: 'AES-256-GCM', durationNs: Number(process.hrtime.bigint() - start) });

  return { iv, ciphertext: Buffer.concat([ct1, ct2]), tag };
}

async function decrypt(key, packet) {
  const { iv, ciphertext, tag, ad } = packet || {};
  _validateKeyIv(key, iv, tag ? tag.length : 16);
  if (tag == null) { throw new WeakParamError('aead.decrypt: tag required'); }

  try {
    const start = process.hrtime.bigint();
    const decipher = crypto.createDecipheriv(AEAD_ALG, key, iv, { authTagLength: tag.length });
    if (ad) { decipher.setAAD(Buffer.isBuffer(ad) ? ad : Buffer.from(ad)); }
    decipher.setAuthTag(Buffer.isBuffer(tag) ? tag : Buffer.from(tag));
    const p1 = decipher.update(Buffer.isBuffer(ciphertext) ? ciphertext : Buffer.from(ciphertext || []));
    const p2 = decipher.final();
    const out = Buffer.concat([p1, p2]);

    hooks.emitMetric('crypto_decrypt_total', { alg: 'AES-256-GCM' }, 1);
    hooks.emitMetric('crypto_bytes_in_total', {}, (ciphertext ? ciphertext.length : 0) + tag.length);
    hooks.emitMetric('crypto_bytes_out_total', {}, out.length);
    hooks.emit('afterDecrypt', { op: 'aead.decrypt', alg: 'AES-256-GCM', durationNs: Number(process.hrtime.bigint() - start) });

    return out;
  } catch (e) {
    hooks.emit('onError', { op: 'aead.decrypt', error: e });
    throw new BadTagError('aead.decrypt: authentication failed');
  }
}

class AeadEncryptTransform extends Transform {
  constructor(key, opts) {
    super();
    const o = opts && typeof opts === 'object' ? opts : {};
    const tagLength = typeof o.tagLength === 'number' ? o.tagLength : 16;
    this._iv = o.iv;
    this._ad = o.ad ? (Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)) : null;
    this._key = key;
    this._cipher = null;
    this._tagLength = tagLength;
    this._tag = null;
    this._started = false;
  }
  _start() {
    if (this._started === true) { return; }
    this._started = true;
    if (this._iv == null) {
      // generate once
      // Note: this is synchronous callback style to avoid making stream constructor async
      // We rely on crypto.randomBytes underneath (fast), if needed pre-generate outside.
      this._iv = crypto.randomBytes(12);
    }
    _validateKeyIv(this._key, this._iv, this._tagLength);
    this._cipher = crypto.createCipheriv(AEAD_ALG, this._key, this._iv, { authTagLength: this._tagLength });
    if (this._ad) { this._cipher.setAAD(this._ad); }
  }
  _transform(chunk, _enc, cb) {
    try {
      if (this._started === false) { this._start(); }
      const out = this._cipher.update(chunk);
      this.push(out);
      cb();
    } catch (e) { cb(e); }
  }
  _flush(cb) {
    try {
      if (this._started === false) { this._start(); }
      const fin = this._cipher.final();
      if (fin.length > 0) { this.push(fin); }
      this._tag = this._cipher.getAuthTag();
      cb();
    } catch (e) { cb(e); }
  }
  get iv() { return this._iv; }
  getAuthTag() {
    if (this._tag == null) { throw new WeakParamError('getAuthTag: not finalized'); }
    return this._tag;
  }
}

class AeadDecryptTransform extends Transform {
  constructor(key, opts) {
    super();
    const o = opts && typeof opts === 'object' ? opts : {};
    if (o.iv == null) { throw new WeakParamError('decryptStream: iv required'); }
    if (o.tagLength && (o.tag == null)) {
      // design choice: tag can be set later via setTag() if stream carries it elsewhere
    }
    this._iv = o.iv;
    this._ad = o.ad ? (Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)) : null;
    this._key = key;
    this._decipher = crypto.createDecipheriv(AEAD_ALG, key, this._iv, { authTagLength: (o.tag ? o.tag.length : (o.tagLength || 16)) });
    if (this._ad) { this._decipher.setAAD(this._ad); }
    if (o.tag) { this._decipher.setAuthTag(o.tag); }
  }
  setAuthTag(tag) { this._decipher.setAuthTag(tag); }
  _transform(chunk, _enc, cb) {
    try {
      const out = this._decipher.update(chunk);
      this.push(out);
      cb();
    } catch (e) { cb(e); }
  }
  _flush(cb) {
    try {
      const fin = this._decipher.final();
      if (fin.length > 0) { this.push(fin); }
      cb();
    } catch (_e) {
      cb(new BadTagError('decryptStream: authentication failed'));
    }
  }
}

function encryptStream(key, opts) {
  return new AeadEncryptTransform(key, opts);
}
function decryptStream(key, opts) {
  return new AeadDecryptTransform(key, opts);
}

// File AEAD (chunked): Magic "RNC1" | tagLen(1) | chunkSize(u32) | iv0(12)
// For each chunk i: len(u32) | ciphertext(len) | tag(tagLen)   where iv = iv0 + i
async function encryptFile(srcPath, dstPath, key, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const tagLength = typeof o.tagLength === 'number' ? o.tagLength : 16;
  const chunkSize = typeof o.chunkSize === 'number' ? o.chunkSize : (64 * 1024);
  const ad = o.ad ? (Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)) : null;
  const iv0 = o.iv ? o.iv : await randomNonce96();
  const maxChunks = typeof o.maxChunks === 'number' ? o.maxChunks : 8 * 1024 * 1024; // safety cap

  _validateKeyIv(key, iv0, tagLength);
  if (chunkSize < 1024 || chunkSize > (8 * 1024 * 1024)) {
    throw new WeakParamError('encryptFile: unreasonable chunkSize');
  }

  const startNs = process.hrtime.bigint();
  const src = await fs.promises.open(srcPath, 'r');
  const dst = await fs.promises.open(dstPath, 'w');
  let bytesIn = 0, bytesOut = 0, chunks = 0;

  try {
    const header = Buffer.alloc(4 + 1 + 4 + 12);
    header.write('RNC1', 0, 4, 'ascii');
    header.writeUInt8(tagLength, 4);
    header.writeUInt32BE(chunkSize, 5);
    iv0.copy(header, 9);
    await dst.write(header);
    bytesOut += header.length;

    const buf = Buffer.allocUnsafe(chunkSize);
    let pos = 0;
    while (true) {
      const { bytesRead } = await src.read(buf, 0, chunkSize, pos);
      if (bytesRead === 0) { break; }
      bytesIn += bytesRead;
      const iv = incrementIv96(iv0, chunks >>> 0);
      const cipher = crypto.createCipheriv(AEAD_ALG, key, iv, { authTagLength: tagLength });
      if (ad) { cipher.setAAD(ad); }
      const ct = Buffer.concat([cipher.update(buf.subarray(0, bytesRead)), cipher.final()]);
      const tag = cipher.getAuthTag();

      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(ct.length, 0);
      await dst.write(lenBuf);
      await dst.write(ct);
      await dst.write(tag);
      bytesOut += 4 + ct.length + tag.length;
      chunks += 1;
      pos += bytesRead;

      if (chunks > maxChunks) { throw new WeakParamError('encryptFile: exceeded maxChunks'); }
      if (o.signal && o.signal.aborted === true) { throw new TimeoutError('encryptFile aborted'); }
    }

    hooks.emitMetric('crypto_encrypt_total', { alg: 'AES-256-GCM-file' }, 1);
    hooks.emitMetric('crypto_bytes_in_total', {}, bytesIn);
    hooks.emitMetric('crypto_bytes_out_total', {}, bytesOut);
    hooks.emit('afterEncrypt', { op: 'aead.encryptFile', chunks, durationNs: Number(process.hrtime.bigint() - startNs) });

    return { bytesIn, bytesOut, chunks, iv: iv0, tagLength, chunkSize };
  } finally {
    await Promise.allSettled([src.close(), dst.close()]);
  }
}

async function decryptFile(srcPath, dstPath, key, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const fd = await fs.promises.open(srcPath, 'r');
  const out = await fs.promises.open(dstPath, 'w');
  let bytesIn = 0, bytesOut = 0, chunks = 0;

  try {
    const head = Buffer.alloc(4 + 1 + 4 + 12);
    await fd.read(head, 0, head.length, 0);
    if (head.subarray(0, 4).toString('ascii') !== 'RNC1') { throw new WeakParamError('decryptFile: bad header'); }
    const tagLength = head.readUInt8(4);
    const chunkSize = head.readUInt32BE(5);
    const iv0 = head.subarray(9, 21);
    _validateKeyIv(key, iv0, tagLength);

    let pos = head.length;
    while (true) {
      const lenBuf = Buffer.alloc(4);
      const { bytesRead: lr } = await fd.read(lenBuf, 0, 4, pos);
      if (lr === 0) { break; } // reached EOF (after last chunk)
      if (lr < 4) { throw new WeakParamError('decryptFile: truncated length'); }
      const clen = lenBuf.readUInt32BE(0);
      pos += 4;
      if (clen <= 0 || clen > (chunkSize + 16)) { throw new WeakParamError('decryptFile: unreasonable chunk length'); }

      const ct = Buffer.alloc(clen);
      const { bytesRead: cr } = await fd.read(ct, 0, clen, pos);
      if (cr !== clen) { throw new WeakParamError('decryptFile: truncated ciphertext'); }
      pos += clen;

      const tag = Buffer.alloc(tagLength);
      const { bytesRead: tr } = await fd.read(tag, 0, tagLength, pos);
      if (tr !== tagLength) { throw new WeakParamError('decryptFile: truncated tag'); }
      pos += tagLength;

      bytesIn += 4 + clen + tagLength;

      const iv = incrementIv96(iv0, chunks >>> 0);
      const decipher = crypto.createDecipheriv(AEAD_ALG, key, iv, { authTagLength: tagLength });
      if (o.ad) { decipher.setAAD(Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)); }
      decipher.setAuthTag(tag);

      let plain;
      try {
        plain = Buffer.concat([decipher.update(ct), decipher.final()]);
      } catch (_e) {
        throw new BadTagError('decryptFile: authentication failed');
      }

      await out.write(plain);
      bytesOut += plain.length;
      chunks += 1;

      if (o.signal && o.signal.aborted === true) { throw new TimeoutError('decryptFile aborted'); }
    }

    hooks.emitMetric('crypto_decrypt_total', { alg: 'AES-256-GCM-file' }, 1);
    hooks.emitMetric('crypto_bytes_in_total', {}, bytesIn);
    hooks.emitMetric('crypto_bytes_out_total', {}, bytesOut);
    hooks.emit('afterDecrypt', { op: 'aead.decryptFile', chunks });

    return { bytesIn, bytesOut, chunks };
  } finally {
    await Promise.allSettled([fd.close(), out.close()]);
  }
}

export default {
  encrypt, decrypt,
  encryptStream, decryptStream,
  encryptFile, decryptFile
};


