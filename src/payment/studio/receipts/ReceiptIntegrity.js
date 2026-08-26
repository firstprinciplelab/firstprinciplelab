'use strict';

import { clone, hmacSha256, secureEqual, sha256, stableStringify } from '../support/index.js';
import { PaymentReceiptIntegrityError } from '../errors/PaymentStudioError.js';

export class ReceiptIntegrity {
  constructor(options = {}) { this.algorithm = options.algorithm || (options.key ? 'hmac-sha256' : 'sha256'); this.key = options.key || null; this.keyId = options.keyId || null; }
  canonical(snapshot) { const source = clone(snapshot, { circular: 'throw' }); delete source.integrity; return stableStringify(source); }
  sign(snapshot) { const canonical = this.canonical(snapshot); const digest = this.algorithm === 'hmac-sha256' ? hmacSha256(canonical, this.requireKey()) : sha256(canonical); return Object.freeze({ algorithm: this.algorithm, keyId: this.keyId, digest, canonicalBytes: Buffer.byteLength(canonical), signedAt: new Date().toISOString() }); }
  verify(snapshot, options = {}) { const stored = snapshot?.integrity; if (!stored?.digest) return { ok: false, reason: 'integrity_missing' }; const algorithm = stored.algorithm || this.algorithm; const canonical = this.canonical(snapshot); const expected = algorithm === 'hmac-sha256' ? hmacSha256(canonical, this.requireKey()) : sha256(canonical); const ok = secureEqual(expected, stored.digest); const result = { ok, algorithm, keyId: stored.keyId || null, expected: options.exposeDigest ? expected : undefined, actual: options.exposeDigest ? stored.digest : undefined, canonicalBytes: Buffer.byteLength(canonical) }; if (!ok && options.throw !== false) throw new PaymentReceiptIntegrityError('Receipt integrity verification failed.', { details: result }); return result; }
  requireKey() { if (!this.key) throw new PaymentReceiptIntegrityError('Receipt HMAC key is not configured.', { code: 'PAYMENT_RECEIPT_INTEGRITY_KEY_MISSING' }); return this.key; }
}
export default ReceiptIntegrity;
