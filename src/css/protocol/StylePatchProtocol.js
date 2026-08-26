'use strict';

import { StylePatchEnvelope } from './StylePatchEnvelope.js';
import { StylePatchValidator } from './StylePatchValidator.js';
import { StylePatchSigner } from './StylePatchSigner.js';
import { byteLength, deepFreeze } from '../intelligence/support.js';

export class StylePatchProtocol {
  constructor(options = {}) {
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 4 * 1024 * 1024));
    this.validator = options.validator || new StylePatchValidator({ ...options, maxBytes: this.maxBytes });
    this.signer = options.signer || (options.signingKey || options.key ? new StylePatchSigner({ key: options.signingKey || options.key, keyId: options.keyId }) : null);
    this.requireSignature = options.requireSignature === true;
  }

  create(input = {}, options = {}) { let envelope = new StylePatchEnvelope(input, { maxBytes: this.maxBytes }); if (options.sign === true || this.requireSignature) { if (!this.signer) throw Object.assign(new Error('Style patch signer is unavailable.'), { code: 'CSS_PATCH_SIGNER_UNAVAILABLE' }); envelope = this.signer.sign(envelope); } return envelope; }
  encode(input) { const envelope = input instanceof StylePatchEnvelope ? input : this.create(input); const text = JSON.stringify(envelope.toJSON()); if (byteLength(text) > this.maxBytes) throw Object.assign(new RangeError('Encoded style patch exceeds byte limit.'), { code: 'CSS_PATCH_ENCODE_BYTES' }); return text; }
  decode(input, context = {}) { const text = Buffer.isBuffer(input) || input instanceof Uint8Array ? Buffer.from(input).toString('utf8') : String(input); if (byteLength(text) > this.maxBytes) throw Object.assign(new RangeError('Style patch payload exceeds byte limit.'), { code: 'CSS_PATCH_DECODE_BYTES' }); let parsed; try { parsed = JSON.parse(text); } catch (cause) { throw Object.assign(new SyntaxError('Style patch JSON is invalid.'), { code: 'CSS_PATCH_JSON_INVALID', cause }); } const envelope = new StylePatchEnvelope(parsed, { maxBytes: this.maxBytes }); const report = this.validator.validate(envelope, context); if (!report.ok) throw Object.assign(new Error('Style patch validation failed.'), { code: 'CSS_PATCH_VALIDATION_FAILED', report }); if ((this.requireSignature || envelope.signature) && (!this.signer || !this.signer.verify(envelope))) throw Object.assign(new Error('Style patch signature verification failed.'), { code: 'CSS_PATCH_SIGNATURE_INVALID' }); return envelope; }
  inspect(input, context = {}) { try { const envelope = typeof input === 'string' || Buffer.isBuffer(input) ? this.decode(input, context) : input instanceof StylePatchEnvelope ? input : new StylePatchEnvelope(input, { maxBytes: this.maxBytes }); const report = this.validator.validate(envelope, context); const signature = envelope.signature ? Boolean(this.signer?.verify(envelope)) : null; return deepFreeze({ ok: report.ok && signature !== false, envelope, issues: report.issues, signature }); } catch (error) { return deepFreeze({ ok: false, error: { name: error.name, code: error.code || null, message: error.message }, issues: error.report?.issues || [] }); } }
}
export default StylePatchProtocol;
