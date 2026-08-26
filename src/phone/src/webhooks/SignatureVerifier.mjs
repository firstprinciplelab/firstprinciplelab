'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';

export class SignatureVerifier {
  static hmac(payload, secret, options = {}) { return createHmac(options.algorithm || 'sha256', secret).update(payload).digest(options.encoding || 'hex'); }
  static equal(left, right) { const a = Buffer.from(String(left || '')); const b = Buffer.from(String(right || '')); return a.length === b.length && timingSafeEqual(a, b); }
  static verifyHmac(payload, signature, secret, options = {}) { return this.equal(signature, this.hmac(payload, secret, options)); }
}
export default SignatureVerifier;
