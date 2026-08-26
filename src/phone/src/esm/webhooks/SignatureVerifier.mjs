
'use strict';

import { createHmac, createHash, timingSafeEqual, verify as cryptoVerify, createPublicKey } from 'node:crypto';

function safeEqual(a, b, encoding = 'utf8') {
  const left = Buffer.isBuffer(a) ? a : Buffer.from(String(a || ''), encoding);
  const right = Buffer.isBuffer(b) ? b : Buffer.from(String(b || ''), encoding);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function requestHeader(request, name) {
  const headers = request?.headers || request?.raw?.headers || {};
  const lower = String(name).toLowerCase();
  if (typeof request?.header === 'function') {
    const value = request.header(name) ?? request.header(lower);
    if (value != null) return Array.isArray(value) ? value[0] : String(value);
  }
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === lower) return Array.isArray(value) ? value[0] : value == null ? null : String(value);
  }
  return null;
}

export function requestRawBody(request) {
  const value = request?.rawBody ?? request?.bodyRaw ?? request?.raw?.body ?? request?.body ?? '';
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return Buffer.from(value);
  return Buffer.from(JSON.stringify(value ?? {}));
}

export function requestUrl(request, configured = null) {
  if (configured) return String(configured);
  if (request?.absoluteUrl) return String(request.absoluteUrl);
  if (request?.originalUrl && /^https?:\/\//i.test(String(request.originalUrl))) return String(request.originalUrl);
  if (request?.url && /^https?:\/\//i.test(String(request.url))) return String(request.url);
  const protocol = request?.protocol || requestHeader(request, 'x-forwarded-proto') || (request?.socket?.encrypted ? 'https' : 'http');
  const host = requestHeader(request, 'x-forwarded-host') || requestHeader(request, 'host');
  const path = request?.originalUrl || request?.url || '/';
  return host ? `${protocol}://${host}${path}` : String(path);
}

export class SignatureVerifier {
  static hmac({ algorithm = 'sha256', secret, payload, signature, signatureEncoding = 'hex' }) {
    if (!secret || !signature) return false;
    const expected = createHmac(algorithm, secret).update(payload).digest(signatureEncoding);
    return safeEqual(expected, signature);
  }

  static twilio({ authToken, url, params = {}, signature }) {
    if (!authToken || !signature || !url) return false;
    let payload = String(url);
    for (const key of Object.keys(params || {}).sort()) {
      const value = params[key];
      if (Array.isArray(value)) for (const item of value) payload += `${key}${item}`;
      else payload += `${key}${value == null ? '' : value}`;
    }
    const expected = createHmac('sha1', authToken).update(payload).digest('base64');
    return safeEqual(expected, signature);
  }

  static twilioJson({ authToken, url, rawBody, signature }) {
    if (!authToken || !signature || !url) return false;
    let parsed;
    try { parsed = new URL(String(url)); } catch { return false; }
    const declaredHash = parsed.searchParams.get('bodySHA256');
    if (declaredHash) {
      const actualHash = createHash('sha256').update(rawBody || '').digest('hex');
      if (!safeEqual(actualHash, declaredHash)) return false;
    }
    const expected = createHmac('sha1', authToken).update(String(url)).digest('base64');
    return safeEqual(expected, signature);
  }

  static telnyx({ publicKey, timestamp, rawBody, signature }) {
    if (!publicKey || !timestamp || !signature) return false;
    try {
      const key = typeof publicKey === 'string' || Buffer.isBuffer(publicKey) ? createPublicKey(publicKey) : publicKey;
      const payload = Buffer.concat([
        Buffer.from(String(timestamp)), Buffer.from('|'),
        Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || '')),
      ]);
      return cryptoVerify(null, payload, key, Buffer.from(String(signature), 'base64'));
    } catch { return false; }
  }
}

export class ReplayGuard {
  constructor(options = {}) {
    this.windowMs = Math.max(1000, Number(options.windowMs || 5 * 60_000));
    this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000));
    this.entries = new Map();
  }
  check({ signature, timestamp, payload }) {
    const now = Date.now();
    const ts = Number(timestamp) * (String(timestamp).length <= 10 ? 1000 : 1);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > this.windowMs) return false;
    const key = createHash('sha256').update(`${signature}:${timestamp}:`).update(payload || '').digest('hex');
    const existing = this.entries.get(key);
    if (existing && existing > now) return false;
    this.entries.set(key, now + this.windowMs);
    while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
    return true;
  }
  prune(now = Date.now()) { for (const [key, expiresAt] of this.entries) if (expiresAt <= now) this.entries.delete(key); }
  snapshot() { return { windowMs: this.windowMs, entries: this.entries.size, maxEntries: this.maxEntries }; }
}

export default SignatureVerifier;
