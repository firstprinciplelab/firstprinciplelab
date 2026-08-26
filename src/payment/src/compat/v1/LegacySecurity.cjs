'use strict';

const crypto = require('node:crypto');
const LEGACY_DEFAULT = 'default_secret_key_must_be_32_bytes!';

function key() {
  const value = process.env.PAYMENT_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (!value && process.env.NODE_ENV === 'production') throw new Error('PAYMENT_ENCRYPTION_KEY is required in production.');
  const input = value || LEGACY_DEFAULT;
  if (/^[a-f0-9]{64}$/i.test(input)) return Buffer.from(input, 'hex');
  try { const decoded = Buffer.from(input, 'base64'); if (decoded.length === 32) return decoded; } catch {}
  if (Buffer.byteLength(input) === 32) return Buffer.from(input);
  return crypto.createHash('sha256').update(input).digest();
}

exports.encryptData = (text) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return `v2:${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ciphertext.toString('hex')}`;
};
exports.decryptData = (text) => {
  const value = String(text);
  if (value.startsWith('v2:')) {
    const [, iv, tag, ciphertext] = value.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'hex')), decipher.final()]).toString('utf8');
  }
  const [iv, ...rest] = value.split(':');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key(), Buffer.from(iv, 'hex'));
  let output = decipher.update(rest.join(':'), 'hex', 'utf8');
  output += decipher.final('utf8');
  return output;
};
exports.validatePaymentData = (data = {}) => {
  const errors = [];
  if (!Number.isSafeInteger(data.amount) || data.amount <= 0) errors.push('Amount must be a positive integer.');
  if (!/^[A-Za-z]{3}$/.test(String(data.currency || ''))) errors.push('Currency must be a 3-letter code (e.g., USD).');
  if (data.source != null && (typeof data.source !== 'string' || !/^[a-zA-Z0-9_\-]+$/.test(data.source))) errors.push('Source must be a valid token.');
  if (data.description && (typeof data.description !== 'string' || data.description.length > 255)) errors.push('Description must be a string up to 255 characters.');
  return { isValid: errors.length === 0, errors };
};
exports.validateCustomerData = (data = {}) => {
  const errors = [];
  if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push('A valid email is required.');
  return { isValid: errors.length === 0, errors };
};
