'use strict';

import crypto from 'node:crypto';

export function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmac(key, data, enc = undefined) {
  return crypto.createHmac('sha256', key).update(data).digest(enc);
}

export function hmacBuffer(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function timingSafeStringEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export function base64(value) {
  return Buffer.isBuffer(value) ? value.toString('base64') : Buffer.from(String(value)).toString('base64');
}

export function base64Url(value) {
  return base64(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function md5Base64(input) {
  return crypto.createHash('md5').update(input).digest('base64');
}


