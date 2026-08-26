'use strict';

import * as crypto from 'node:crypto';
import { hashError } from '../errors/HashError.js';
import { asPositiveInteger } from '../internal/value.js';

const BASE64URL = /^[A-Za-z0-9_-]*$/;
const HEX = /^[0-9a-fA-F]*$/;

export function toOwnedBuffer(value, options = {}) {
  if (value === undefined) return undefined;
  if (value === null) return Buffer.alloc(0);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof ArrayBuffer) return Buffer.from(value.slice(0));
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
  }
  if (typeof value === 'string') {
    const normalized = options.normalize ? value.normalize(options.normalize) : value;
    return Buffer.from(normalized, options.encoding || 'utf8');
  }
  if (options.allowCoercion === false) {
    throw hashError('PolicyViolationError', 'Expected a string, Buffer, ArrayBuffer, or TypedArray');
  }
  return Buffer.from(String(value), options.encoding || 'utf8');
}

export function zeroize(...values) {
  for (const value of values) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      zeroize(...value);
      continue;
    }
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      try { value.fill(0); } catch {}
      continue;
    }
    if (value instanceof ArrayBuffer) {
      try { new Uint8Array(value).fill(0); } catch {}
      continue;
    }
    if (typeof value.dispose === 'function' && value.constructor?.name === 'SecretBuffer') {
      try { value.dispose(); } catch {}
    }
  }
}

export function b64urlEncode(value) {
  const owned = !Buffer.isBuffer(value);
  const input = owned ? toOwnedBuffer(value) : value;
  try { return input.toString('base64url'); }
  finally { if (owned) zeroize(input); }
}

export function b64urlDecode(value, options = {}) {
  if (typeof value !== 'string') throw hashError('DecodeError', 'base64url input must be a string');
  if (!BASE64URL.test(value)) throw hashError('DecodeError', 'Invalid base64url characters');
  if (value.length % 4 === 1) throw hashError('DecodeError', 'Invalid base64url length');
  const output = Buffer.from(value, 'base64url');
  if (options.canonical !== false && output.toString('base64url') !== value) {
    throw hashError('DecodeError', 'Non-canonical base64url encoding');
  }
  if (options.minBytes != null && output.length < options.minBytes) {
    throw hashError('DecodeError', `Decoded value must contain at least ${options.minBytes} bytes`);
  }
  if (options.maxBytes != null && output.length > options.maxBytes) {
    throw hashError('DecodeError', `Decoded value exceeds ${options.maxBytes} bytes`);
  }
  return output;
}

export function hexEncode(value) {
  const owned = !Buffer.isBuffer(value);
  const input = owned ? toOwnedBuffer(value) : value;
  try { return input.toString('hex'); }
  finally { if (owned) zeroize(input); }
}

export function hexDecode(value, options = {}) {
  if (typeof value !== 'string' || value.length % 2 !== 0 || !HEX.test(value)) {
    throw hashError('DecodeError', 'Invalid hex encoding');
  }
  const output = Buffer.from(value, 'hex');
  if (options.minBytes != null && output.length < options.minBytes) {
    throw hashError('DecodeError', `Decoded value must contain at least ${options.minBytes} bytes`);
  }
  if (options.maxBytes != null && output.length > options.maxBytes) {
    throw hashError('DecodeError', `Decoded value exceeds ${options.maxBytes} bytes`);
  }
  return output;
}

export function decodeEncoded(value, encoding = 'auto', options = {}) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  const selected = String(encoding || 'auto').toLowerCase();
  if (selected === 'buffer') return toOwnedBuffer(value);
  if (selected === 'hex') return hexDecode(String(value), options);
  if (selected === 'base64url') return b64urlDecode(String(value), options);
  if (selected !== 'auto') throw hashError('PolicyViolationError', `Unsupported encoding: ${selected}`);

  const text = String(value);
  if (text.length > 0 && text.length % 2 === 0 && HEX.test(text)) return hexDecode(text, options);
  return b64urlDecode(text, options);
}

export function encodeBuffer(value, encoding = 'hex') {
  const selected = String(encoding || 'hex').toLowerCase();
  if (selected === 'buffer') return Buffer.from(value);
  if (selected === 'hex') return hexEncode(value);
  if (selected === 'base64url') return b64urlEncode(value);
  throw hashError('PolicyViolationError', `Unsupported encoding: ${selected}`);
}

/**
 * Length-oblivious comparison. Both inputs are hashed together with their lengths,
 * then compared using timingSafeEqual. This avoids an early return for unequal lengths.
 */
export function constantTimeEqual(a, b) {
  const left = toOwnedBuffer(a);
  const right = toOwnedBuffer(b);
  try {
    const leftLength = Buffer.allocUnsafe(8);
    const rightLength = Buffer.allocUnsafe(8);
    leftLength.writeBigUInt64BE(BigInt(left.length));
    rightLength.writeBigUInt64BE(BigInt(right.length));
    const leftDigest = crypto.createHash('sha256').update(leftLength).update(left).digest();
    const rightDigest = crypto.createHash('sha256').update(rightLength).update(right).digest();
    try {
      return crypto.timingSafeEqual(leftDigest, rightDigest);
    } finally {
      zeroize(leftDigest);
      zeroize(rightDigest);
      zeroize(leftLength);
      zeroize(rightLength);
    }
  } finally {
    zeroize(left);
    zeroize(right);
  }
}

export function constantTimeEqualOwned(left, right) {
  if (!Buffer.isBuffer(left) || !Buffer.isBuffer(right)) return constantTimeEqual(left, right);
  const leftLength = Buffer.allocUnsafe(8);
  const rightLength = Buffer.allocUnsafe(8);
  leftLength.writeBigUInt64BE(BigInt(left.length));
  rightLength.writeBigUInt64BE(BigInt(right.length));
  const leftDigest = crypto.createHash('sha256').update(leftLength).update(left).digest();
  const rightDigest = crypto.createHash('sha256').update(rightLength).update(right).digest();
  try {
    return crypto.timingSafeEqual(leftDigest, rightDigest);
  } finally {
    zeroize(leftDigest);
    zeroize(rightDigest);
    zeroize(leftLength);
    zeroize(rightLength);
  }
}

export function randomBytesSafe(size, options = {}) {
  const maximum = options.maxBytes ?? 1024 * 1024;
  const length = asPositiveInteger(size, 'random byte count', { max: maximum, code: 'HASH_RANDOM_SIZE_INVALID' });
  return crypto.randomBytes(length);
}

export function randomBytesAsync(size, options = {}) {
  const maximum = options.maxBytes ?? 1024 * 1024;
  const length = asPositiveInteger(size, 'random byte count', { max: maximum, code: 'HASH_RANDOM_SIZE_INVALID' });
  return new Promise((resolve, reject) => {
    crypto.randomBytes(length, (error, value) => error ? reject(error) : resolve(value));
  });
}

export const b64url = Object.freeze({ encode: b64urlEncode, decode: b64urlDecode });
export const hex = Object.freeze({ encode: hexEncode, decode: hexDecode });
