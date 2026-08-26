'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { StylePatchEnvelope } from './StylePatchEnvelope.js';
import { stableStringify } from '../intelligence/support.js';

export class StylePatchSigner {
  constructor(options = {}) {
    this.key = normalizeKey(options.key || options.secret);
    this.keyId = String(options.keyId || 'rawnode-css-patch-v1');
    this.algorithm = 'hmac-sha256';
  }
  sign(input) { if (!this.key) throw Object.assign(new Error('Style patch signing key is unavailable.'), { code: 'CSS_PATCH_SIGNING_KEY_MISSING' }); const envelope = input instanceof StylePatchEnvelope ? input : new StylePatchEnvelope(input); const value = createHmac('sha256', this.key).update(this.keyId).update('\0').update(stableStringify(envelope.signable())).digest('base64url'); return envelope.withSignature(`${this.keyId}.${value}`); }
  verify(input) { if (!this.key) return false; const envelope = input instanceof StylePatchEnvelope ? input : new StylePatchEnvelope(input); const [keyId, supplied] = String(envelope.signature || '').split('.', 2); if (keyId !== this.keyId || !supplied) return false; const expected = createHmac('sha256', this.key).update(this.keyId).update('\0').update(stableStringify(envelope.signable())).digest('base64url'); const left = Buffer.from(expected); const right = Buffer.from(supplied); return left.length === right.length && timingSafeEqual(left, right); }
}
function normalizeKey(value) { if (value == null || value === '') return null; return Buffer.isBuffer(value) ? Buffer.from(value) : Buffer.from(String(value)); }
export default StylePatchSigner;
