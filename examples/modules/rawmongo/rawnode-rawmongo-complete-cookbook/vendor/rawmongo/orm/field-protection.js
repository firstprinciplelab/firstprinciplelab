'use strict';

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { canonicalize } from '../utils/canonical.js';
import { deepClone, getPath, setPath } from '../utils/document.js';
import { RawMongoConfigurationError } from '../errors.js';

const ENVELOPE = '__rawmongoProtected';
const VERSION = 1;
const ALGORITHM = 'A256GCM';

function secretBytes(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value);
  return Buffer.from(String(value || ''), 'utf8');
}
function normalizeValue(value, policy = {}) {
  if (typeof value !== 'string') return value;
  let output = value;
  if (policy.trim === true) output = output.trim();
  if (policy.lowercase === true || policy.normalize === 'lowercase') output = output.toLowerCase();
  if (policy.unicode !== false) output = output.normalize(policy.unicode || 'NFKC');
  return output;
}
function aad(path, tenantId, purpose = 'field') {
  return Buffer.from(`rawmongo:${purpose}:v1\0${path}\0${tenantId == null ? '' : String(tenantId)}`, 'utf8');
}
function encodeValue(value) {
  return Buffer.from(JSON.stringify({ value }), 'utf8');
}
function decodeValue(buffer) {
  return JSON.parse(buffer.toString('utf8')).value;
}
function policyEntries(definition = {}) {
  const fields = definition.fields || definition;
  return Object.entries(fields || {}).filter(([key]) => !['auto', 'keyId', 'purpose', 'tenantSeparated'].includes(key));
}

/** Application-level field encryption and blind-index coordinator. */
export class FieldProtector {
  constructor(options = {}) {
    const supplied = options.keys || (options.secret ? [{ id: options.keyId || 'primary', secret: options.secret, primary: true }] : []);
    this.keys = new Map();
    this.primaryKeyId = options.primaryKeyId || null;
    this.purpose = options.purpose || 'rawmongo-field-protection';
    this.minimumKeyBytes = Math.max(16, Number(options.minimumKeyBytes || 32));
    for (const item of supplied) this.addKey(item.id || item.kid || 'primary', item.secret ?? item.key, { primary: item.primary === true });
    if (!this.primaryKeyId && this.keys.size) this.primaryKeyId = this.keys.keys().next().value;
  }

  addKey(id, secret, options = {}) {
    const keyId = String(id || '').trim();
    const bytes = secretBytes(secret);
    if (!keyId) throw new RawMongoConfigurationError('Field protection key id is required.', { code: 'RAWMONGO_FIELD_KEY_ID_REQUIRED' });
    if (bytes.length < this.minimumKeyBytes) throw new RawMongoConfigurationError(`Field protection key [${keyId}] must be at least ${this.minimumKeyBytes} bytes.`, { code: 'RAWMONGO_FIELD_KEY_WEAK' });
    this.keys.set(keyId, bytes);
    if (options.primary === true || !this.primaryKeyId) this.primaryKeyId = keyId;
    return this;
  }

  _key(keyId, purpose, tenantId = null) {
    const id = keyId || this.primaryKeyId;
    const root = this.keys.get(id);
    if (!root) throw new RawMongoConfigurationError(`Field protection key [${id || 'none'}] is unavailable.`, { code: 'RAWMONGO_FIELD_KEY_MISSING' });
    const salt = Buffer.from(`rawmongo:${purpose}:salt:v1`, 'utf8');
    const info = Buffer.from(`${this.purpose}:${purpose}:${tenantId == null ? 'global' : String(tenantId)}`, 'utf8');
    return { id, key: Buffer.from(hkdfSync('sha256', root, salt, info, 32)) };
  }

  encrypt(value, options = {}) {
    if (value == null) return value;
    if (this.isProtected(value)) return value;
    const path = String(options.path || 'field');
    const normalized = normalizeValue(value, options);
    const { id, key } = this._key(options.keyId, `encrypt:${path}`, options.tenantId);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    cipher.setAAD(aad(path, options.tenantId, 'encrypt'));
    const ciphertext = Buffer.concat([cipher.update(encodeValue(normalized)), cipher.final()]);
    const tag = cipher.getAuthTag();
    key.fill(0);
    return Object.freeze({
      [ENVELOPE]: 1,
      v: VERSION,
      alg: ALGORITHM,
      kid: id,
      iv: iv.toString('base64url'),
      tag: tag.toString('base64url'),
      data: ciphertext.toString('base64url'),
    });
  }

  decrypt(envelope, options = {}) {
    if (envelope == null || !this.isProtected(envelope)) return envelope;
    if (envelope.v !== VERSION || envelope.alg !== ALGORITHM) throw new RawMongoConfigurationError(`Unsupported field protection envelope ${envelope.alg || 'unknown'} v${envelope.v || 'unknown'}.`, { code: 'RAWMONGO_FIELD_ENVELOPE_UNSUPPORTED' });
    const path = String(options.path || 'field');
    const { key } = this._key(envelope.kid, `encrypt:${path}`, options.tenantId);
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'), { authTagLength: 16 });
      decipher.setAAD(aad(path, options.tenantId, 'encrypt'));
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'));
      return decodeValue(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64url')), decipher.final()]));
    } finally { key.fill(0); }
  }

  blindIndex(value, options = {}) {
    if (value == null) return null;
    const path = String(options.path || 'field');
    const normalized = normalizeValue(value, options);
    const { key } = this._key(options.keyId, `blind:${path}`, options.tenantId);
    try {
      return createHmac('sha256', key).update(aad(path, options.tenantId, 'blind')).update(canonicalize(normalized)).digest('base64url');
    } finally { key.fill(0); }
  }

  compareBlindIndex(value, index, options = {}) {
    const expected = Buffer.from(this.blindIndex(value, options), 'base64url');
    let actual;
    try { actual = Buffer.from(String(index || ''), 'base64url'); } catch { return false; }
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  protectDocument(document, definition = {}, options = {}) {
    const output = deepClone(document || {});
    const tenantId = options.tenantId ?? getPath(output, definition.tenantField || 'tenant_id', null);
    for (const [path, rawPolicy] of policyEntries(definition)) {
      const policy = rawPolicy === true ? {} : rawPolicy || {};
      if (policy.mode === 'deterministic') throw new RawMongoConfigurationError(`Deterministic encryption for [${path}] is intentionally unsupported; use randomized encryption plus blindIndex.`, { code: 'RAWMONGO_DETERMINISTIC_ENCRYPTION_UNSAFE' });
      const value = getPath(output, path);
      if (value === undefined) continue;
      if (policy.blindIndex) setPath(output, policy.blindIndex === true ? `${path}_blind` : String(policy.blindIndex), this.blindIndex(value, { ...policy, path, tenantId }));
      setPath(output, path, this.encrypt(value, { ...policy, path, tenantId }));
    }
    return output;
  }

  decryptDocument(document, definition = {}, options = {}) {
    const output = deepClone(document || {});
    const tenantId = options.tenantId ?? getPath(output, definition.tenantField || 'tenant_id', null);
    for (const [path, rawPolicy] of policyEntries(definition)) {
      const policy = rawPolicy === true ? {} : rawPolicy || {};
      const value = getPath(output, path);
      if (this.isProtected(value)) setPath(output, path, this.decrypt(value, { ...policy, path, tenantId }));
    }
    return output;
  }

  protectUpdate(update, definition = {}, options = {}) {
    const output = deepClone(update || {});
    const tenantId = options.tenantId ?? null;
    for (const [path, rawPolicy] of policyEntries(definition)) {
      const policy = rawPolicy === true ? {} : rawPolicy || {};
      for (const operator of ['$inc', '$mul', '$push', '$pull', '$addToSet', '$rename']) {
        if (output[operator] && Object.prototype.hasOwnProperty.call(output[operator], path)) throw new RawMongoConfigurationError(`Atomic operator [${operator}] is not supported for protected field [${path}].`, { code: 'RAWMONGO_PROTECTED_FIELD_OPERATOR_DENIED' });
      }
      for (const operator of ['$set', '$setOnInsert']) {
        if (!output[operator] || !Object.prototype.hasOwnProperty.call(output[operator], path)) continue;
        const value = output[operator][path];
        if (policy.blindIndex) output[operator][policy.blindIndex === true ? `${path}_blind` : String(policy.blindIndex)] = this.blindIndex(value, { ...policy, path, tenantId });
        output[operator][path] = this.encrypt(value, { ...policy, path, tenantId });
      }
      if (output.$unset?.[path] !== undefined && policy.blindIndex) output.$unset[policy.blindIndex === true ? `${path}_blind` : String(policy.blindIndex)] = '';
    }
    return output;
  }

  rotate(envelope, options = {}) { return this.encrypt(this.decrypt(envelope, options), { ...options, keyId: options.keyId || this.primaryKeyId }); }
  isProtected(value) { return !!(value && typeof value === 'object' && value[ENVELOPE] === 1); }
  snapshot() { return Object.freeze({ keyIds: Object.freeze(Array.from(this.keys.keys())), primaryKeyId: this.primaryKeyId, algorithm: ALGORITHM, version: VERSION, purpose: this.purpose }); }
}

export default FieldProtector;
