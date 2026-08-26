'use strict';

import { deepFreeze } from '../support/safe.js';
import { SignatureVerificationError } from '../errors/MicroserviceError.js';

export class ServiceTrustStore {
  constructor(input = {}, options = {}) { this.keys = new Map(); this.frozen = false; this.minimumBytes = Math.max(16, Number(options.minimumBytes) || 16); for (const [id, value] of Object.entries(input || {})) this.register(id, value); }
  register(id, value, options = {}) { if (this.frozen) throw new SignatureVerificationError('Microservice trust store is frozen.', { code: 'MICROSERVICE_TRUST_STORE_FROZEN' }); const record = normalize(id, value, this.minimumBytes); if (this.keys.has(record.id) && options.replace !== true) throw new SignatureVerificationError(`Trust key '${record.id}' already exists.`, { code: 'MICROSERVICE_TRUST_KEY_DUPLICATE' }); this.keys.set(record.id, record); return record; }
  resolve(id, context = {}) { const record = this.keys.get(String(id)); if (!record) return null; if (record.notBefore && Date.now() < record.notBefore) return null; if (record.expiresAt && Date.now() >= record.expiresAt) return null; if (record.services.length && context.service && !record.services.includes(context.service)) return null; return record; }
  freeze() { this.frozen = true; return this; }
  snapshot() { return { frozen: this.frozen, minimumBytes: this.minimumBytes, keys: [...this.keys.values()].map(({ secret: _secret, ...record }) => record) }; }
}
function normalize(id, value, minimumBytes) { const source = typeof value === 'string' || Buffer.isBuffer(value) || value instanceof Uint8Array ? { secret: value } : value || {}; const secret = toBuffer(source.secret); if (secret.length < minimumBytes) throw new SignatureVerificationError(`Trust key '${id}' must be at least ${minimumBytes} bytes.`, { code: 'MICROSERVICE_TRUST_KEY_WEAK', details: { minimumBytes } }); return deepFreeze({ id: String(id), secret, algorithm: source.algorithm || 'hmac-sha256', services: Object.freeze((source.services || []).map(String)), notBefore: source.notBefore ? Number(source.notBefore) : 0, expiresAt: source.expiresAt ? Number(source.expiresAt) : 0, metadata: deepFreeze({ ...(source.metadata || {}) }) }); }
function toBuffer(value) { if (Buffer.isBuffer(value)) return Buffer.from(value); if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength); return Buffer.from(String(value || '')); }
export default ServiceTrustStore;
