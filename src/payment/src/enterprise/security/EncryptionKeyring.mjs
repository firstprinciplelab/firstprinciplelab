'use strict';

import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PaymentConfigurationError, PaymentValidationError } from '../errors/PaymentError.mjs';

function decodeKey(value, strict = true) {
  if (Buffer.isBuffer(value)) {
    if (value.length !== 32) throw new PaymentConfigurationError('Payment encryption keys must be exactly 32 bytes.');
    return Buffer.from(value);
  }

  const text = String(value || '').trim();
  if (!text) throw new PaymentConfigurationError('Payment encryption key is missing.');

  if (/^[a-f0-9]{64}$/i.test(text)) return Buffer.from(text, 'hex');
  try {
    const decoded = Buffer.from(text, 'base64');
    if (decoded.length === 32) return decoded;
  } catch {}

  if (Buffer.byteLength(text) === 32) return Buffer.from(text);
  if (!strict) return createHash('sha256').update(text).digest();
  throw new PaymentConfigurationError('Payment encryption key must be 32-byte raw text, 64-character hex, or 32-byte base64.');
}

export class EncryptionKeyring {
  constructor(options = {}) {
    const keys = Array.isArray(options.keys)
      ? options.keys
      : (options.key ? [{ id: options.keyId || 'primary', key: options.key, primary: true }] : []);

    this.keys = new Map();
    this.primaryId = null;
    for (const descriptor of keys) {
      const id = String(descriptor.id || '').trim();
      if (!id) throw new PaymentConfigurationError('Every payment encryption key needs an id.');
      this.keys.set(id, decodeKey(descriptor.key ?? descriptor.secret, options.strict !== false));
      if (descriptor.primary === true || this.primaryId == null) this.primaryId = id;
    }
  }

  get enabled() {
    return this.keys.size > 0;
  }

  encrypt(value, options = {}) {
    if (!this.enabled) throw new PaymentConfigurationError('Payment encryption keyring is not configured.');
    const keyId = options.keyId || this.primaryId;
    const key = this.keys.get(keyId);
    if (!key) throw new PaymentConfigurationError(`Payment encryption key [${keyId}] is not available.`);

    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    if (options.aad) cipher.setAAD(Buffer.from(String(options.aad)));
    const plaintext = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', keyId, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
  }

  decrypt(token, options = {}) {
    const parts = String(token || '').split('.');
    if (parts.length !== 5 || parts[0] !== 'v1') {
      throw new PaymentValidationError('Encrypted payment value has an unsupported format.');
    }
    const [, keyId, ivText, tagText, dataText] = parts;
    const key = this.keys.get(keyId);
    if (!key) throw new PaymentConfigurationError(`Payment encryption key [${keyId}] is not available.`);

    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
      if (options.aad) decipher.setAAD(Buffer.from(String(options.aad)));
      decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
      const plaintext = Buffer.concat([decipher.update(Buffer.from(dataText, 'base64url')), decipher.final()]);
      return options.buffer === true ? plaintext : plaintext.toString('utf8');
    } catch (error) {
      throw new PaymentValidationError('Encrypted payment value could not be authenticated.', { cause: error });
    }
  }

  compare(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }
}

export default EncryptionKeyring;
