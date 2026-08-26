'use strict';

// src/udp/protocol/codec/crypto.js
//
// Minimal crypto helpers: HKDF-SHA256, session salt derivation, random u32.

import { createHmac, createHash, randomBytes } from 'node:crypto';

const EMPTY = Buffer.alloc(0);

function toBuffer(v) {
  if (!v) return null;
  if (Buffer.isBuffer(v)) return v;
  return Buffer.from(String(v), 'utf8');
}

export function normalizeSecrets(secretsOrSecret) {
  if (secretsOrSecret == null) return [];
  const arr = Array.isArray(secretsOrSecret) ? secretsOrSecret : [secretsOrSecret];
  return arr
    .map(toBuffer)
    .filter(Boolean);
}

export function randomU32() {
  return randomBytes(4).readUInt32BE(0) >>> 0;
}

/**
 * Derive a per-session salt from the cookie-handshake (nonce + cookie).
 * Returns Buffer(32) or null if inputs missing.
 */
export function deriveSessionSalt(nonce, cookie) {
  if (!nonce || !cookie) return null;
  const h = createHash('sha256');
  h.update('rn|udp|session|v1|');
  h.update(nonce);
  h.update(cookie);
  return h.digest();
}

function hmacSha256(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

/**
 * HKDF-Extract(salt, IKM) with HMAC-SHA256
 */
export function hkdfExtractSha256(salt, ikm) {
  const s = salt && salt.length ? salt : EMPTY;
  return hmacSha256(s, ikm);
}

/**
 * HKDF-Expand(PRK, info, length) with HMAC-SHA256
 */
export function hkdfExpandSha256(prk, info, length) {
  const inf = (info && info.length) ? (Buffer.isBuffer(info) ? info : Buffer.from(String(info), 'utf8')) : EMPTY;
  const hashLen = 32;
  const n = Math.ceil(length / hashLen);
  if (n > 255) throw new Error('HKDF expand too large');

  const out = Buffer.allocUnsafe(length);
  let t = EMPTY;
  let pos = 0;

  for (let i = 1; i <= n; i++) {
    const h = createHmac('sha256', prk);
    h.update(t);
    h.update(inf);
    h.update(Buffer.from([i]));
    t = h.digest();

    const take = Math.min(hashLen, length - pos);
    t.copy(out, pos, 0, take);
    pos += take;
  }

  return out;
}
