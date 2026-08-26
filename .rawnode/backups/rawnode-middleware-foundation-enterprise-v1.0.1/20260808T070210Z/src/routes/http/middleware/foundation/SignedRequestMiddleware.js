'use strict';

import { createHmac } from 'node:crypto';
import { requestMethod, requestUrl, safeEqual, sendJson } from './support.js';

export class SignedRequestMiddleware {
  constructor(options = {}) {
    this.secret = options.secret || null;
    this.signatureParameter = options.signatureParameter || 'signature';
    this.expiresParameter = options.expiresParameter || 'expires';
    this.algorithm = options.algorithm || 'sha256';
    this.includeMethod = options.includeMethod !== false;
    this.requireExpiry = options.requireExpiry !== false;
    this.clockSkewMs = Math.max(0, Number(options.clockSkewMs) || 30_000);
  }

  handle(request, response, next) {
    if (!this.secret) {
      const error = Object.assign(new Error('Signed middleware secret is not configured.'), {
        code: 'SIGNED_MIDDLEWARE_SECRET_MISSING', status: 500, expose: false,
      });
      throw error;
    }
    let parsed;
    try { parsed = new URL(requestUrl(request), 'http://rawnode.local'); }
    catch { return sendJson(response, 403, { error: 'Forbidden', code: 'SIGNED_URL_INVALID' }); }
    const signature = parsed.searchParams.get(this.signatureParameter) || '';
    const expiresRaw = parsed.searchParams.get(this.expiresParameter);
    if (this.requireExpiry && !expiresRaw) {
      return sendJson(response, 403, { error: 'Forbidden', code: 'SIGNED_URL_EXPIRY_REQUIRED' });
    }
    if (expiresRaw) {
      const expires = Number(expiresRaw);
      const expiresMs = expires > 10_000_000_000 ? expires : expires * 1000;
      if (!Number.isFinite(expiresMs) || Date.now() - this.clockSkewMs > expiresMs) {
        return sendJson(response, 403, { error: 'Forbidden', code: 'SIGNED_URL_EXPIRED' });
      }
    }
    parsed.searchParams.delete(this.signatureParameter);
    const canonical = `${this.includeMethod ? `${requestMethod(request)}\n` : ''}${parsed.pathname}${parsed.search}`;
    const expected = createHmac(this.algorithm, String(this.secret)).update(canonical).digest('hex');
    if (!signature || !safeEqual(signature, expected)) {
      return sendJson(response, 403, { error: 'Forbidden', code: 'SIGNED_URL_INVALID' });
    }
    request.signature = Object.freeze({ valid: true, expires: expiresRaw ? Number(expiresRaw) : null, canonical });
    return next();
  }
}

export default SignedRequestMiddleware;
