'use strict';

import crypto from 'node:crypto';
import { badRequest } from '../errors.js';

export function normalizeKey(key) {
  if (!key) throw badRequest('Encryption key is required');
  const buf = Buffer.isBuffer(key) ? key : Buffer.from(String(key), /^[a-f0-9]{64}$/i.test(String(key)) ? 'hex' : 'base64');
  if (buf.length !== 32) throw badRequest('AES-256-GCM key must be exactly 32 bytes');
  return buf;
}

export function createEncryptTransform({ key, aad = undefined, iv = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = iv ? Buffer.from(iv, typeof iv === 'string' ? 'hex' : undefined) : crypto.randomBytes(12);
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  const cipher = crypto.createCipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) cipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  return {
    stream: cipher,
    iv: nonce,
    getTag: () => cipher.getAuthTag(),
  };
}

export function createDecryptTransform({ key, iv, tag, aad = undefined } = {}) {
  const k = normalizeKey(key);
  const nonce = Buffer.isBuffer(iv) ? iv : Buffer.from(String(iv || ''), 'hex');
  const authTag = Buffer.isBuffer(tag) ? tag : Buffer.from(String(tag || ''), 'hex');
  if (nonce.length !== 12) throw badRequest('AES-256-GCM IV must be 12 bytes');
  if (authTag.length !== 16) throw badRequest('AES-256-GCM tag must be 16 bytes');
  const decipher = crypto.createDecipheriv('aes-256-gcm', k, nonce, { authTagLength: 16 });
  if (aad) decipher.setAAD(Buffer.isBuffer(aad) ? aad : Buffer.from(String(aad)));
  decipher.setAuthTag(authTag);
  return decipher;
}

export async function resolveEncryptionKey(keyResolver, meta = {}) {
  if (!keyResolver) return null;
  if (typeof keyResolver === 'function') return keyResolver(meta);
  if (keyResolver && typeof keyResolver.resolve === 'function') return keyResolver.resolve(meta);
  if (keyResolver.key) return keyResolver;
  return null;
}


