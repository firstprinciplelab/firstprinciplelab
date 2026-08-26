'use strict';

import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { CacheConfigurationError, CacheCorruptionError } from '../errors.js';

const MAGIC = Buffer.from([0x52, 0x4e, 0x43, 0x58]); // RNCX
const VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BITS = 128;

function byteKey(value, options = {}) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const output = Buffer.from(value);
    if (output.length === 32) return output;
    if (options.derive === true) return createHash('sha256').update(output).digest();
    throw new CacheConfigurationError('Cache encryption keys must contain exactly 32 bytes.', { code: 'CACHE_ENCRYPTION_KEY_LENGTH' });
  }
  const input = String(value || '').trim();
  if (!input) throw new CacheConfigurationError('Cache encryption key is empty.', { code: 'CACHE_ENCRYPTION_KEY_MISSING' });
  let output;
  if (input.startsWith('base64:')) output = Buffer.from(input.slice(7), 'base64');
  else if (input.startsWith('hex:')) output = Buffer.from(input.slice(4), 'hex');
  else if (/^[a-f0-9]{64}$/i.test(input)) output = Buffer.from(input, 'hex');
  else output = Buffer.from(input, 'utf8');
  if (output.length === 32) return output;
  if (options.derive === true) return createHash('sha256').update(output).digest();
  throw new CacheConfigurationError('Cache encryption keys must contain exactly 32 bytes; use base64:, hex:, or enable deriveKey explicitly.', {
    code: 'CACHE_ENCRYPTION_KEY_LENGTH',
    details: { bytes: output.length },
  });
}

function normalizeKeys(options) {
  const entries = [];
  if (Array.isArray(options.keys)) entries.push(...options.keys);
  if (options.key != null) entries.unshift({ id: options.primaryId || 'primary', key: options.key, primary: true });
  const map = new Map();
  let primaryId = options.primaryId ? String(options.primaryId) : null;
  for (const entry of entries) {
    const rawBytes = Buffer.isBuffer(entry) || entry instanceof Uint8Array;
    const source = entry && typeof entry === 'object' && !rawBytes ? entry : { key: entry };
    const id = String(source.id || `key-${map.size + 1}`);
    if (!id || Buffer.byteLength(id) > 255) throw new CacheConfigurationError('Cache encryption key id must be between 1 and 255 bytes.', { code: 'CACHE_ENCRYPTION_KEY_ID_INVALID' });
    if (map.has(id)) throw new CacheConfigurationError(`Duplicate cache encryption key id [${id}].`, { code: 'CACHE_ENCRYPTION_KEY_ID_DUPLICATE', details: { keyId: id } });
    const bytes = byteKey(source.key ?? source.secret ?? source.value, { derive: source.derive ?? options.deriveKey });
    map.set(id, { id, bytes, cryptoKey: null });
    if (source.primary === true || !primaryId) primaryId = id;
  }
  return { map, primaryId };
}

function hasMagic(bytes) { return bytes.length >= MAGIC.length && bytes.subarray(0, MAGIC.length).equals(MAGIC); }
function aadBytes(value) { return value == null || value === '' ? null : Buffer.from(String(value), 'utf8'); }

/** AES-256-GCM L2 envelope protection with key rotation and plaintext migration reads. */
export class CacheEncryption {
  constructor(options = {}) {
    const source = options === true ? { enabled: true } : (options && typeof options === 'object' ? options : {});
    this.enabled = source.enabled === true;
    this.allowPlaintextRead = source.allowPlaintextRead !== false;
    this.readRepair = source.readRepair !== false;
    this.deleteCorrupt = source.deleteCorrupt !== false;
    this.deleteUnreadable = source.deleteUnreadable === true;
    this.aad = source.aad || '';
    this.algorithm = 'AES-GCM';
    this.closed = false;
    this.stats = { encrypted: 0, decrypted: 0, plaintextReads: 0, rotationReads: 0, failures: 0 };
    const normalized = this.enabled ? normalizeKeys(source) : { map: new Map(), primaryId: null };
    this.keys = normalized.map;
    this.primaryId = normalized.primaryId;
    if (this.enabled && (!this.primaryId || !this.keys.has(this.primaryId))) {
      throw new CacheConfigurationError('Cache encryption requires a primary key.', { code: 'CACHE_ENCRYPTION_PRIMARY_MISSING' });
    }
  }

  isEncrypted(input) { return hasMagic(Buffer.from(input)); }

  async _key(entry) {
    if (entry.cryptoKey) return entry.cryptoKey;
    entry.cryptoKey = await webcrypto.subtle.importKey('raw', entry.bytes, { name: this.algorithm }, false, ['encrypt', 'decrypt']);
    return entry.cryptoKey;
  }

  async seal(input, options = {}) {
    const payload = Buffer.from(input);
    if (!this.enabled) return payload;
    if (this.closed) throw new CacheConfigurationError('Cache encryption service is closed.', { code: 'CACHE_ENCRYPTION_CLOSED' });
    const entry = this.keys.get(this.primaryId);
    const nonce = randomBytes(NONCE_BYTES);
    const id = Buffer.from(entry.id, 'utf8');
    const additionalData = aadBytes(options.aad ?? this.aad);
    try {
      const encrypted = await webcrypto.subtle.encrypt({
        name: this.algorithm,
        iv: nonce,
        tagLength: TAG_BITS,
        ...(additionalData ? { additionalData } : {}),
      }, await this._key(entry), payload);
      const header = Buffer.allocUnsafe(6 + id.length + NONCE_BYTES);
      MAGIC.copy(header, 0);
      header[4] = VERSION;
      header[5] = id.length;
      id.copy(header, 6);
      nonce.copy(header, 6 + id.length);
      this.stats.encrypted++;
      return Buffer.concat([header, Buffer.from(encrypted)]);
    } catch (cause) {
      this.stats.failures++;
      throw new CacheCorruptionError('Cache L2 encryption failed.', { cause, code: 'CACHE_ENCRYPTION_FAILED' });
    }
  }

  async open(input, options = {}) {
    const bytes = Buffer.from(input);
    if (!hasMagic(bytes)) {
      if (!this.enabled || this.allowPlaintextRead) {
        this.stats.plaintextReads++;
        return { payload: bytes, encrypted: false, keyId: null, rotationNeeded: this.enabled && this.readRepair };
      }
      throw new CacheCorruptionError('Plaintext cache entry is forbidden by the L2 encryption policy.', { code: 'CACHE_ENCRYPTION_PLAINTEXT_FORBIDDEN' });
    }
    if (!this.enabled) throw new CacheCorruptionError('Encrypted cache entry cannot be opened because cache encryption is disabled.', { code: 'CACHE_ENCRYPTION_DISABLED' });
    if (bytes.length < 6 + NONCE_BYTES + 16) throw new CacheCorruptionError('Encrypted cache entry is truncated.', { code: 'CACHE_ENCRYPTION_TRUNCATED' });
    const version = bytes[4];
    if (version !== VERSION) throw new CacheCorruptionError(`Unsupported cache encryption envelope version [${version}].`, { code: 'CACHE_ENCRYPTION_VERSION' });
    const idLength = bytes[5];
    const headerLength = 6 + idLength + NONCE_BYTES;
    if (idLength < 1 || bytes.length < headerLength + 16) throw new CacheCorruptionError('Encrypted cache key identity is invalid.', { code: 'CACHE_ENCRYPTION_KEY_ID_INVALID' });
    const keyId = bytes.subarray(6, 6 + idLength).toString('utf8');
    const entry = this.keys.get(keyId);
    if (!entry) throw new CacheCorruptionError(`Cache encryption key [${keyId}] is unavailable.`, { code: 'CACHE_ENCRYPTION_KEY_UNAVAILABLE', details: { keyId } });
    const nonce = bytes.subarray(6 + idLength, headerLength);
    const ciphertext = bytes.subarray(headerLength);
    const additionalData = aadBytes(options.aad ?? this.aad);
    try {
      const decrypted = await webcrypto.subtle.decrypt({
        name: this.algorithm,
        iv: nonce,
        tagLength: TAG_BITS,
        ...(additionalData ? { additionalData } : {}),
      }, await this._key(entry), ciphertext);
      const rotationNeeded = keyId !== this.primaryId;
      this.stats.decrypted++;
      if (rotationNeeded) this.stats.rotationReads++;
      return { payload: Buffer.from(decrypted), encrypted: true, keyId, rotationNeeded };
    } catch (cause) {
      this.stats.failures++;
      throw new CacheCorruptionError('Encrypted cache entry failed authentication.', { cause, code: 'CACHE_ENCRYPTION_AUTH_FAILED', details: { keyId } });
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      primaryId: this.primaryId,
      keyIds: Array.from(this.keys.keys()),
      allowPlaintextRead: this.allowPlaintextRead,
      readRepair: this.readRepair,
      deleteCorrupt: this.deleteCorrupt,
      deleteUnreadable: this.deleteUnreadable,
      stats: { ...this.stats },
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.keys.values()) { entry.bytes.fill(0); entry.cryptoKey = null; }
    this.keys.clear();
  }
}

export { MAGIC as CACHE_ENCRYPTION_MAGIC, VERSION as CACHE_ENCRYPTION_VERSION };
export default CacheEncryption;
