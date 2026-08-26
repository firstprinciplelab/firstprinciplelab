'use strict';

// src/auth/src/crypto.js

import { scrypt, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const randomBytesAsync = promisify(randomBytes);

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

function parseParams(paramsStr) {
  const out = {};
  for (const part of String(paramsStr || '').split(',')) {
    const [k, v] = part.split('=');
    if (!k) continue;
    const n = Number(v);
    out[k.trim()] = Number.isFinite(n) ? n : v;
  }
  return out;
}

function safeTimingEqual(a, b) {
  const aa = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const bb = Buffer.isBuffer(b) ? b : Buffer.from(b);
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

/**
 * RawNode Auth Crypto Module
 * - Async scrypt password hashing
 * - Backwards-compatible verification of legacy hashes
 * - Token hashing helpers (sha256 / hmac-sha256)
 */
export class AuthCrypto {
  constructor(options = {}) {
    this.delegate = options.delegate || options.hashManager || options.hasher || null;
    const secret =
      options.secret ||
      process.env.APP_KEY ||
      process.env.RAWNODE_APP_KEY ||
      'rawnode_secret_change_me';

    this.options = {
      // Password hashing (scrypt)
      saltLen: 16,
      keyLen: 64,
      cost: 16384,
      blockSize: 8,
      parallelization: 1,
      maxmem: 32 * 1024 * 1024,

      // Optional pepper (never stored in DB)
      pepper: '',

      // Token hashing defaults
      tokenHash: 'hmac-sha256', // 'sha256' | 'hmac-sha256' | 'plain'
      tokenEncoding: 'hex', // 'hex' | 'base64url'
      secret,

      ...options,
    };
    delete this.options.delegate;
    delete this.options.hashManager;
    delete this.options.hasher;
  }

  _applyPepper(password) {
    const pepper = this.options.pepper;
    return pepper ? `${password}${pepper}` : password;
  }

  /**
   * New format:
   * $scrypt$N=...,r=...,p=...,dkLen=...$saltHex$hashHex
   */
  async hash(password, operation = {}) {
    if (!isNonEmptyString(password)) {
      throw new TypeError('AuthCrypto.hash(password) expects a non-empty string.');
    }

    if (this.delegate && this.delegate !== this) {
      if (typeof this.delegate.hash === 'function') return await this.delegate.hash(password, operation);
      if (typeof this.delegate.make === 'function') return await this.delegate.make(password, operation);
    }

    const salt = await randomBytesAsync(this.options.saltLen);

    const derivedKey = await scryptAsync(
      this._applyPepper(password),
      salt,
      this.options.keyLen,
      {
        N: this.options.cost,
        r: this.options.blockSize,
        p: this.options.parallelization,
        maxmem: this.options.maxmem,
      }
    );

    const params = `N=${this.options.cost},r=${this.options.blockSize},p=${this.options.parallelization},dkLen=${this.options.keyLen}`;
    return `$scrypt$${params}$${salt.toString('hex')}$${Buffer.from(derivedKey).toString('hex')}`;
  }

  /**
   * Supports:
   * - $scrypt$...$salt$hash  (new)
   * - scrypt:saltHex:hashHex (legacy)
   */
  async verify(password, storedHash, operation = {}) {
    if (!isNonEmptyString(password) || !isNonEmptyString(storedHash)) return false;
    if (this.delegate && this.delegate !== this) {
      if (typeof this.delegate.verify === 'function') return !!(await this.delegate.verify(password, storedHash, operation));
      if (typeof this.delegate.check === 'function') return !!(await this.delegate.check(password, storedHash, operation));
    }

    // New format
    if (storedHash.startsWith('$scrypt$')) {
      const parts = storedHash.split('$'); // ["", "scrypt", "params", "saltHex", "hashHex"]
      if (parts.length !== 5) return false;

      const params = parseParams(parts[2]);
      const salt = Buffer.from(parts[3], 'hex');
      const originalHash = Buffer.from(parts[4], 'hex');

      const dkLen = Number(params.dkLen);
      if (!Number.isFinite(dkLen) || dkLen <= 0) return false;

      const derivedKey = await scryptAsync(
        this._applyPepper(password),
        salt,
        dkLen,
        {
          N: Number(params.N) || this.options.cost,
          r: Number(params.r) || this.options.blockSize,
          p: Number(params.p) || this.options.parallelization,
          maxmem: this.options.maxmem,
        }
      );

      return safeTimingEqual(originalHash, Buffer.from(derivedKey));
    }

    // Legacy format
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;

      const salt = Buffer.from(parts[1], 'hex');
      const originalHash = Buffer.from(parts[2], 'hex');
      const dkLen = originalHash.length;

      const derivedKey = await scryptAsync(
        this._applyPepper(password),
        salt,
        dkLen,
        {
          N: this.options.cost,
          r: this.options.blockSize,
          p: this.options.parallelization,
          maxmem: this.options.maxmem,
        }
      );

      return safeTimingEqual(originalHash, Buffer.from(derivedKey));
    }

    return false;
  }

  needsRehash(storedHash, operation = {}) {
    if (this.delegate && this.delegate !== this && typeof this.delegate.needsRehash === 'function') return this.delegate.needsRehash(storedHash, operation);
    if (!isNonEmptyString(storedHash)) return true;
    if (!storedHash.startsWith('$scrypt$')) return true;

    const parts = storedHash.split('$');
    if (parts.length !== 5) return true;

    const params = parseParams(parts[2]);
    return (
      Number(params.N) !== this.options.cost ||
      Number(params.r) !== this.options.blockSize ||
      Number(params.p) !== this.options.parallelization ||
      Number(params.dkLen) !== this.options.keyLen
    );
  }

  async generateToken(bytes = 32, encoding = 'hex') {
    const buf = await randomBytesAsync(bytes);
    if (encoding === 'base64url') return buf.toString('base64url');
    return buf.toString('hex');
  }

  sign(data, secret = this.options.secret) {
    return createHmac('sha256', secret).update(String(data)).digest('hex');
  }

  /**
   * Hash tokens for DB storage (API tokens / remember tokens).
   */
  tokenHash(token, { method = this.options.tokenHash, encoding = this.options.tokenEncoding, secret = this.options.secret } = {}) {
    if (!isNonEmptyString(token)) return '';
    if (method === 'plain') return token;

    const digest =
      method === 'hmac-sha256'
        ? createHmac('sha256', secret).update(token).digest()
        : createHash('sha256').update(token).digest();

    if (encoding === 'base64url') return digest.toString('base64url');
    return digest.toString('hex');
  }

  async make(password, operation = {}) { return await this.hash(password, operation); }
  async check(password, storedHash, operation = {}) { return await this.verify(password, storedHash, operation); }

  capabilities() {
    return Object.freeze({
      delegated: !!this.delegate,
      delegate: this.delegate?.constructor?.name || null,
      algorithms: this.delegate?.capabilities?.()?.algorithms || ['scrypt'],
      tokenHash: this.options.tokenHash,
    });
  }

  secureCompare(a, b) {
    if (!isNonEmptyString(a) || !isNonEmptyString(b)) return false;
    if (a.length !== b.length) return false;
    return safeTimingEqual(Buffer.from(a), Buffer.from(b));
  }
}




