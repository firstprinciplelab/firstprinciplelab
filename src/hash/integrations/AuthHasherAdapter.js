'use strict';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TOKEN_ENCODINGS = new Set(['hex', 'base64', 'base64url']);
const TOKEN_HASH_METHODS = new Set(['plain', 'sha256', 'hmac-sha256']);
const DEFAULT_MAX_TOKEN_BYTES = 64 * 1024;
const HARD_MAX_TOKEN_BYTES = 1024 * 1024;
const TOKEN_OPTION_KEYS = new Set([
  'secret',
  'tokenHash',
  'tokenEncoding',
  'maxTokenBytes',
]);

function normalizeEncoding(value, fallback = 'hex') {
  const encoding = String(value || fallback).trim().toLowerCase();
  if (!TOKEN_ENCODINGS.has(encoding)) {
    throw new TypeError(`Unsupported auth token encoding: ${value}`);
  }
  return encoding;
}

function normalizeTokenHashMethod(value, fallback = 'hmac-sha256') {
  const method = String(value || fallback).trim().toLowerCase().replace(/_/g, '-');
  const normalized = method === 'sha-256'
    ? 'sha256'
    : (method === 'hmac' || method === 'hmac-sha-256' ? 'hmac-sha256' : method);

  if (!TOKEN_HASH_METHODS.has(normalized)) {
    throw new TypeError(`Unsupported auth token hash method: ${value}`);
  }
  return normalized;
}

function resolveSecret(options = {}) {
  return options.secret
    || process.env.AUTH_TOKEN_SECRET
    || process.env.APP_KEY
    || process.env.RAWNODE_APP_KEY
    || 'rawnode_secret_change_me';
}

function normalizeTokenByteLimit(value) {
  if (value == null || value === '') return DEFAULT_MAX_TOKEN_BYTES;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > HARD_MAX_TOKEN_BYTES) {
    throw new RangeError(`maxTokenBytes must be an integer between 1 and ${HARD_MAX_TOKEN_BYTES}.`);
  }
  return number;
}

function assertTokenByteSize(value, maxTokenBytes) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > maxTokenBytes) {
    throw new RangeError(`Auth token byte length must be an integer between 1 and ${maxTokenBytes}.`);
  }
  return number;
}

function passwordOptions(options = {}) {
  const output = {};
  for (const [key, value] of Object.entries(options)) {
    if (!TOKEN_OPTION_KEYS.has(key)) output[key] = value;
  }
  return output;
}

function randomBytesAsync(size) {
  return new Promise((resolve, reject) => {
    randomBytes(size, (error, value) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

function safeTimingEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !left || !right) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Complete Auth crypto contract backed by RawNode Hash for passwords and by
 * primitive node:crypto for token generation/hashing.
 *
 * Password operations continue through HashManager so all compatibility,
 * pepper rotation, policy, metrics, and worker behavior are retained. Token
 * operations deliberately preserve AuthCrypto's synchronous tokenHash() and
 * asynchronous generateToken() contracts because Auth repositories depend on
 * those exact method shapes.
 */
export class AuthHasherAdapter {
  constructor(manager, options = {}) {
    if (!manager || typeof manager.make !== 'function') {
      throw new TypeError('AuthHasherAdapter requires a Hash manager');
    }

    const tokenHash = normalizeTokenHashMethod(options.tokenHash, 'hmac-sha256');
    const tokenEncoding = normalizeEncoding(options.tokenEncoding, 'hex');
    const maxTokenBytes = normalizeTokenByteLimit(options.maxTokenBytes);

    this.manager = manager;
    this.options = Object.freeze({
      ...options,
      universal: options.universal !== false,
      tokenHash,
      tokenEncoding,
      maxTokenBytes,
      secret: resolveSecret(options),
    });
    this._passwordOptions = Object.freeze(passwordOptions(this.options));
  }

  _passwordOperationOptions(options = {}) {
    return { ...this._passwordOptions, ...passwordOptions(options) };
  }

  make(password, options = {}) {
    return this.manager.make(password, this._passwordOperationOptions(options));
  }

  hash(password, options = {}) {
    return this.make(password, options);
  }

  check(password, storedHash, options = {}) {
    return this.manager.check(password, storedHash, {
      universal: true,
      ...this._passwordOperationOptions(options),
    });
  }

  verify(password, storedHash, options = {}) {
    return this.check(password, storedHash, options);
  }

  verifyDetailed(password, storedHash, options = {}) {
    return this.manager.verify(password, storedHash, {
      universal: true,
      ...this._passwordOperationOptions(options),
    });
  }

  needsRehash(storedHash, options = {}) {
    return this.manager.needsRehash(storedHash, this._passwordOperationOptions(options));
  }

  verifyAndUpgrade(password, storedHash, options = {}) {
    return this.manager.verifyAndUpgrade(password, storedHash, {
      universal: true,
      ...this._passwordOperationOptions(options),
    });
  }

  /**
   * AuthCrypto-compatible cryptographically secure token generator.
   * @returns {Promise<string>}
   */
  async generateToken(bytes = 32, encoding = 'hex') {
    const size = assertTokenByteSize(bytes, this.options.maxTokenBytes);
    const outputEncoding = normalizeEncoding(encoding, 'hex');
    const value = await randomBytesAsync(size);
    return value.toString(outputEncoding);
  }

  randomToken(bytes = 32, encoding = 'hex') {
    return this.generateToken(bytes, encoding);
  }

  /**
   * AuthCrypto-compatible token digest used by API, remember, and MFA stores.
   * This method remains synchronous by contract.
   */
  tokenHash(token, options = {}) {
    if (typeof token !== 'string' || token.length === 0) return '';

    const method = normalizeTokenHashMethod(options.method, this.options.tokenHash);
    const encoding = normalizeEncoding(options.encoding, this.options.tokenEncoding);

    if (method === 'plain') return token;
    if (method === 'sha256') return createHash('sha256').update(token).digest(encoding);

    const secret = options.secret || this.options.secret;
    if (!secret) throw new TypeError('Auth token HMAC secret is required.');
    return createHmac('sha256', secret).update(token).digest(encoding);
  }

  sign(data, secret = this.options.secret) {
    if (!secret) throw new TypeError('Auth signing secret is required.');
    return createHmac('sha256', secret).update(String(data)).digest('hex');
  }

  secureCompare(left, right) {
    if (typeof this.manager.secureCompare === 'function') {
      return this.manager.secureCompare(left, right);
    }
    return safeTimingEqual(left, right);
  }
}

export default AuthHasherAdapter;