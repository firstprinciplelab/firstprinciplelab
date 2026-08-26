'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export class TwoFactor {
  constructor({ step = 30, digits = 6, window = 1, issuer = 'RawNode' } = {}) {
    this.step = step;
    this.digits = digits;
    this.window = window;
    this.issuer = issuer;
  }

  generateSecret(length = 20) {
    return this.base32Encode(randomBytes(length));
  }

  verify(token, secret, options = {}) {
    return this.verifyDetailed(token, secret, options).ok;
  }

  verifyDetailed(token, secret, { window = this.window, now = Date.now() } = {}) {
    if (!token || !secret) return { ok: false, counter: null, offset: null };
    const clean = String(token).replace(/\s+/g, '');
    if (!/^\d+$/.test(clean)) return { ok: false, counter: null, offset: null };
    const current = Math.floor(Number(now) / 1000 / this.step);
    for (let offset = -window; offset <= window; offset++) {
      const counter = current + offset;
      const expected = this.generateCode(secret, counter);
      if (safeEqual(expected, clean)) return { ok: true, counter, offset, current };
    }
    return { ok: false, counter: null, offset: null, current };
  }

  generateCode(secret, counterValue) {
    const key = this.base32Decode(secret);
    const counter = Buffer.alloc(8);
    counter.writeBigInt64BE(BigInt(counterValue), 0);
    const hmac = createHmac('sha1', key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(binary % 10 ** this.digits).padStart(this.digits, '0');
  }

  generateUrl(label, secret, { issuer = this.issuer, algorithm = 'SHA1' } = {}) {
    const q = new URLSearchParams({ secret, issuer, algorithm, digits: String(this.digits), period: String(this.step) });
    return `otpauth://totp/${encodeURIComponent(label)}?${q.toString()}`;
  }

  base32Encode(buffer) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let output = '', bits = 0, value = 0;
    for (let i = 0; i < buffer.length; i++) {
      value = (value << 8) | buffer[i];
      bits += 8;
      while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
    return output;
  }

  base32Decode(input) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleaned = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    const length = Math.floor((cleaned.length * 5) / 8);
    const buffer = Buffer.alloc(length);
    let bits = 0, value = 0, index = 0;
    for (let i = 0; i < cleaned.length; i++) {
      const charValue = alphabet.indexOf(cleaned[i]);
      if (charValue < 0) continue;
      value = (value << 5) | charValue;
      bits += 5;
      if (bits >= 8) { buffer[index++] = (value >>> (bits - 8)) & 0xff; bits -= 8; }
    }
    return buffer;
  }
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}


