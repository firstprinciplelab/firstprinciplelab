'use strict';

const { createCipheriv, createDecipheriv, createHash, randomBytes } = require('node:crypto');

function key(secret) { return createHash('sha256').update(secret || process.env.PAYMENT_ENCRYPTION_KEY || '').digest(); }

class Security {
  static encrypt(value, secret, options = {}) {
    if (!secret && !process.env.PAYMENT_ENCRYPTION_KEY) throw new Error('Payment encryption key is required.');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
    if (options.aad) cipher.setAAD(Buffer.from(String(options.aad)));
    const encrypted = Buffer.concat([cipher.update(typeof value === 'string' ? value : JSON.stringify(value)), cipher.final()]);
    return JSON.stringify({ v: 1, alg: 'A256GCM', iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), data: encrypted.toString('base64url') });
  }
  static decrypt(envelope, secret, options = {}) {
    const value = typeof envelope === 'string' ? JSON.parse(envelope) : envelope;
    const decipher = createDecipheriv('aes-256-gcm', key(secret), Buffer.from(value.iv, 'base64url'));
    if (options.aad) decipher.setAAD(Buffer.from(String(options.aad)));
    decipher.setAuthTag(Buffer.from(value.tag, 'base64url'));
    const output = Buffer.concat([decipher.update(Buffer.from(value.data, 'base64url')), decipher.final()]).toString('utf8');
    try { return JSON.parse(output); } catch { return output; }
  }
  static validatePaymentData(data = {}) {
    if (!Number.isSafeInteger(data.amount) || data.amount <= 0) throw new Error('Invalid payment amount.');
    if (!/^[a-z]{3}$/i.test(String(data.currency || ''))) throw new Error('Invalid payment currency.');
    if (data.number || data.cardNumber || data.cvc || data.cvv) throw new Error('Raw card data is not accepted. Use a provider token.');
    return true;
  }
  static validateCustomerData(data = {}) { if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw new Error('Invalid customer email.'); return true; }
}

module.exports = Security;
