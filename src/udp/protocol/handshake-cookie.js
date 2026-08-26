'use strict';

// src/udp/protocol/handshake-cookie.js
//
// Stateless cookie handshake (anti-amplification / spoof-resistance)
//
// Cookie = trunc(HMAC(secret, prefix + version + bucket + ip + [port] + nonce))
//
// Notes:
// - To support clustering, pass a stable shared `secret` (Buffer or string) to all workers.
// - Cookie lifetime is bounded by rotateMs buckets; verification accepts current + previous bucket by default.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { COOKIE_SIZE, HANDSHAKE_VERSION } from './opcodes.js';

const PREFIX = 'rn|udp|cookie|v1|';

function normalizeSecret(secret) {
  if (!secret) return randomBytes(32);
  if (Buffer.isBuffer(secret)) return secret;
  if (typeof secret === 'string') return Buffer.from(secret, 'utf8');
  throw new TypeError('handshake.secret must be a Buffer or string');
}

export class CookieProtector {
  constructor(options = {}) {
    this.secret = normalizeSecret(options.secret);
    this.rotateMs = Number.isInteger(options.rotateMs) ? options.rotateMs : 60_000;
    this.bindPort = options.bindPort === true;
    this.cookieSize = Number.isInteger(options.cookieSize) ? options.cookieSize : COOKIE_SIZE;

    // Bucket skew tolerance (default: accept current and previous bucket)
    this.allowedSkewBuckets = Number.isInteger(options.allowedSkewBuckets) ? options.allowedSkewBuckets : 1;

    // Small reusable buffers (safe in Node's single-threaded execution model)
    this._versionBuf = Buffer.from([HANDSHAKE_VERSION]);
    this._bucketBuf = Buffer.allocUnsafe(4);
    this._portBuf = Buffer.allocUnsafe(2);
  }

  _bucket(now) {
    return Math.floor(now / this.rotateMs) >>> 0;
  }

  _hmacFor(bucket, rinfo, nonce) {
    const h = createHmac('sha256', this.secret);
    h.update(PREFIX);
    h.update(this._versionBuf);

    this._bucketBuf.writeUInt32BE(bucket >>> 0, 0);
    h.update(this._bucketBuf);

    h.update(rinfo.address);
    h.update('|');

    if (this.bindPort) {
      this._portBuf.writeUInt16BE(rinfo.port & 0xffff, 0);
      h.update(this._portBuf);
    }

    h.update(nonce);
    return h.digest().subarray(0, this.cookieSize);
  }

  issue(rinfo, nonce, now = Date.now()) {
    const bucket = this._bucket(now);
    return this._hmacFor(bucket, rinfo, nonce);
  }

  verify(rinfo, nonce, cookie, now = Date.now()) {
    if (!Buffer.isBuffer(cookie) || cookie.length !== this.cookieSize) return false;

    const base = this._bucket(now);
    for (let skew = -this.allowedSkewBuckets; skew <= this.allowedSkewBuckets; skew++) {
      const expected = this._hmacFor((base + skew) >>> 0, rinfo, nonce);
      if (timingSafeEqual(cookie, expected)) return true;
    }
    return false;
  }
}
