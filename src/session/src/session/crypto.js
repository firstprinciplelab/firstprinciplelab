'use strict';

// src/session/crypto.js
// AES-256-GCM, HKDF key separation, rolling key rings, and purpose-bound v3 envelopes.

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { Buffer } from 'node:buffer';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
export const SESSION_TOKEN_V2 = 'RNSESS1';
export const SESSION_TOKEN_V3 = 'RNSESS3';

const INFO_V2_ENC = 'rawnode-session:enc:v2';
const INFO_V2_SIG = 'rawnode-session:sig:v2';
const INFO_V3_ENC = 'rawnode-session:enc:v3';
const INFO_V3_SIG = 'rawnode-session:sig:v3';
const INFO_LEGACY_ENC = 'rawnode-session:enc:v1';
const INFO_LEGACY_SIG = 'rawnode-session:sig:v1';
const SALT = Buffer.alloc(0);

const DEFAULT_WEAK_SECRETS = new Set([
  'secret', 'default_secret', 'rawnode-dev-secret', 'raw_secret_key_change_me', 'change_me', 'changeme',
]);

export function b64urlEncode(value) {
  try { return Buffer.from(value).toString('base64url'); }
  catch { return Buffer.from(value).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'); }
}

export function b64urlDecode(value) {
  try { return Buffer.from(String(value), 'base64url'); }
  catch {
    const normalized = String(value || '');
    const padding = normalized.length % 4;
    return Buffer.from((normalized + '='.repeat(padding === 0 ? 0 : 4 - padding)).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  }
}

function utf8(value) { return Buffer.from(String(value ?? ''), 'utf8'); }

function safeEqual(left, right) {
  const a = utf8(left);
  const b = utf8(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function keyMaterialFromSecret(secret) {
  if (Buffer.isBuffer(secret)) return Buffer.from(secret);
  if (secret instanceof Uint8Array) return Buffer.from(secret);
  const raw = String(secret || '').trim();
  if (raw.startsWith('base64:')) return Buffer.from(raw.slice(7), 'base64');
  if (raw.startsWith('base64url:')) return b64urlDecode(raw.slice(10));
  if (raw.startsWith('hex:')) return Buffer.from(raw.slice(4), 'hex');
  return utf8(raw);
}

function normalizeKeyEntry(entry, index) {
  if (entry && typeof entry === 'object' && !Buffer.isBuffer(entry) && !(entry instanceof Uint8Array)) {
    return {
      id: String(entry.id || entry.kid || entry.keyId || `k${index}`).trim() || `k${index}`,
      secret: entry.secret ?? entry.key ?? entry.value,
      primary: entry.primary === true,
    };
  }
  const raw = String(entry || '').trim();
  const equal = raw.indexOf('=');
  if (equal > 0 && equal < 80 && !raw.startsWith('base64:') && !raw.startsWith('hex:')) {
    return { id: raw.slice(0, equal).trim() || `k${index}`, secret: raw.slice(equal + 1).trim(), primary: false };
  }
  return { id: `k${index}`, secret: entry, primary: false };
}

export function normalizeKeyRing(input) {
  const source = Array.isArray(input) ? input : [input];
  const output = [];
  const seen = new Set();
  for (const entry of source) {
    if (entry == null || entry === '') continue;
    const normalized = normalizeKeyEntry(entry, output.length);
    if (seen.has(normalized.id)) throw new Error(`RawNodeSession: duplicate session key id '${normalized.id}'.`);
    seen.add(normalized.id);
    output.push(normalized);
  }
  const explicit = output.findIndex((entry) => entry.primary);
  if (explicit > 0) output.unshift(output.splice(explicit, 1)[0]);
  return output;
}

export function validateSessionSecrets(input, options = {}) {
  const keys = normalizeKeyRing(input);
  const production = options.production === true || process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production';
  const minBytes = Number.isFinite(Number(options.minBytes)) ? Math.max(16, Number(options.minBytes) | 0) : (production ? 32 : 16);
  const errors = [];
  const warnings = [];
  if (!keys.length) errors.push({ code: 'SESSION_SECRET_MISSING', message: 'At least one session secret/key is required.' });
  for (const key of keys) {
    const raw = String(key.secret || '').trim();
    const material = keyMaterialFromSecret(key.secret);
    if (DEFAULT_WEAK_SECRETS.has(raw.toLowerCase())) {
      const diagnostic = { code: 'SESSION_SECRET_WEAK_DEFAULT', keyId: key.id, message: `Session secret '${key.id}' uses a known weak default.` };
      if (production || options.strict === true) errors.push(diagnostic); else warnings.push(diagnostic);
    }
    if (material.length < minBytes) {
      const diagnostic = { code: 'SESSION_SECRET_TOO_SHORT', keyId: key.id, bytes: material.length, minBytes, message: `Session secret '${key.id}' is ${material.length} bytes; ${minBytes}+ bytes recommended.` };
      if (production || options.strict === true) errors.push(diagnostic); else warnings.push(diagnostic);
    }
  }
  return { ok: errors.length === 0, errors, warnings, keys: keys.map((key) => ({ id: key.id })) };
}

export class CryptoStrategy {
  constructor(secrets, options = {}) {
    const ring = normalizeKeyRing(secrets);
    if (!ring.length) throw new Error('RawNodeSession: secret is required');
    const validation = validateSessionSecrets(ring, options);
    if (!validation.ok && options.allowWeakSecrets !== true) throw new Error(validation.errors[0]?.message || 'RawNodeSession: invalid session secret.');

    this.options = {
      maxTokenBytes: Number.isSafeInteger(Number(options.maxTokenBytes)) ? Number(options.maxTokenBytes) : 1024 * 1024,
      clockSkewMs: Number.isFinite(Number(options.clockSkewMs)) ? Math.max(0, Number(options.clockSkewMs)) : 30_000,
    };
    this.keys = ring.map((entry, index) => {
      const material = keyMaterialFromSecret(entry.secret);
      return {
        id: entry.id || `k${index}`,
        enc: hkdfSync('sha256', material, SALT, INFO_V2_ENC, KEY_BYTES),
        sig: hkdfSync('sha256', material, SALT, INFO_V2_SIG, KEY_BYTES),
        v3Enc: hkdfSync('sha256', material, SALT, INFO_V3_ENC, KEY_BYTES),
        v3Sig: hkdfSync('sha256', material, SALT, INFO_V3_SIG, KEY_BYTES),
        legacyEnc: hkdfSync('sha256', material, SALT, INFO_LEGACY_ENC, KEY_BYTES),
        legacySig: hkdfSync('sha256', material, SALT, INFO_LEGACY_SIG, KEY_BYTES),
      };
    });
    this.primary = this.keys[0];
  }

  encrypt(payload, options = {}) {
    if (Number(options.version) === 3 || options.version === 'v3') return this._encryptV3(payload, options);
    return this._encryptV2(payload, options);
  }

  _encryptV2(payload, options = {}) {
    const json = JSON.stringify(payload);
    const iv = randomBytes(IV_BYTES);
    const key = this.keys.find((candidate) => candidate.id === options.kid) || this.primary;
    const aad = utf8(`${SESSION_TOKEN_V2}.${key.id}`);
    const cipher = createCipheriv(ALGORITHM, key.enc, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${SESSION_TOKEN_V2}.${encodeURIComponent(key.id)}.${b64urlEncode(Buffer.concat([iv, tag, ciphertext]))}`;
  }

  _encryptV3(payload, options = {}) {
    const key = this.keys.find((candidate) => candidate.id === options.kid) || this.primary;
    const purpose = String(options.purpose || 'session');
    const audience = String(options.audience || 'rawnode');
    const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
    const expiresAt = options.expiresAt == null ? null : Number(options.expiresAt);
    const envelope = {
      v: 3,
      p: purpose,
      a: audience,
      iat: now,
      exp: Number.isFinite(expiresAt) ? expiresAt : null,
      d: payload,
    };
    if (options.meta && typeof options.meta === 'object') envelope.m = options.meta;
    const json = JSON.stringify(envelope);
    const iv = randomBytes(IV_BYTES);
    const encodedPurpose = encodeURIComponent(purpose);
    const encodedAudience = encodeURIComponent(audience);
    const aad = utf8(`${SESSION_TOKEN_V3}.${key.id}.${purpose}.${audience}`);
    const cipher = createCipheriv(ALGORITHM, key.v3Enc, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${SESSION_TOKEN_V3}.${encodeURIComponent(key.id)}.${encodedPurpose}.${encodedAudience}.${b64urlEncode(Buffer.concat([iv, tag, ciphertext]))}`;
  }

  decrypt(token, options = {}) {
    if (!token) return invalid(null, false, 'missing');
    const raw = String(token);
    if (Buffer.byteLength(raw) > (Number(options.maxTokenBytes) || this.options.maxTokenBytes)) return invalid(null, false, 'too_large');
    if (raw.startsWith(`${SESSION_TOKEN_V3}.`)) return this._decryptV3(raw, options);
    if (raw.startsWith(`${SESSION_TOKEN_V2}.`)) return this._decryptV2(raw);
    return this._decryptLegacy(raw);
  }

  _decryptV3(raw, options) {
    const parts = raw.split('.');
    if (parts.length !== 5) return invalid(null, false, 'format');
    const kid = decode(parts[1]);
    const purpose = decode(parts[2]);
    const audience = decode(parts[3]);
    const buffer = decodePayload(parts[4]);
    if (!buffer || buffer.length < IV_BYTES + TAG_BYTES + 1) return invalid(kid, false, 'format');

    const iv = buffer.subarray(0, IV_BYTES);
    const tag = buffer.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = buffer.subarray(IV_BYTES + TAG_BYTES);
    const aad = utf8(`${SESSION_TOKEN_V3}.${kid}.${purpose}.${audience}`);
    const order = orderedKeys(this.keys, kid);

    for (const key of order) {
      try {
        const decipher = createDecipheriv(ALGORITHM, key.v3Enc, iv);
        decipher.setAAD(aad);
        decipher.setAuthTag(tag);
        const clear = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        const envelope = JSON.parse(clear.toString('utf8'));
        if (envelope?.v !== 3 || envelope.p !== purpose || envelope.a !== audience) return invalid(kid, false, 'envelope');
        if (options.purpose != null && String(options.purpose) !== purpose) return invalid(kid, false, 'purpose', { purpose, audience, envelope });
        if (options.audience != null && String(options.audience) !== audience) return invalid(kid, false, 'audience', { purpose, audience, envelope });

        const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
        const skew = Number.isFinite(Number(options.clockSkewMs)) ? Math.max(0, Number(options.clockSkewMs)) : this.options.clockSkewMs;
        if (Number.isFinite(Number(envelope.iat)) && Number(envelope.iat) > now + skew) return invalid(kid, false, 'issued_in_future', { purpose, audience, envelope });
        if (options.rejectExpired !== false
          && envelope.exp != null
          && Number.isFinite(Number(envelope.exp))
          && Number(envelope.exp) + skew < now) {
          return invalid(kid, false, 'expired', { purpose, audience, envelope, expired: true });
        }
        return {
          data: envelope.d,
          envelope,
          rekey: key.id !== this.primary.id,
          kid: key.id,
          legacy: false,
          version: 3,
          purpose,
          audience,
          expired: false,
          reason: null,
        };
      } catch {
        // Try the next retained key.
      }
    }
    return invalid(kid, false, 'authentication', { purpose, audience });
  }

  _decryptV2(raw) {
    const parts = raw.split('.');
    if (parts.length !== 3) return invalid(null, false, 'format');
    const kid = decode(parts[1]);
    const buffer = decodePayload(parts[2]);
    if (!buffer || buffer.length < IV_BYTES + TAG_BYTES + 1) return invalid(kid, false, 'format');
    const iv = buffer.subarray(0, IV_BYTES);
    const tag = buffer.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = buffer.subarray(IV_BYTES + TAG_BYTES);
    const aad = utf8(`${SESSION_TOKEN_V2}.${kid}`);
    for (const key of orderedKeys(this.keys, kid)) {
      try {
        const decipher = createDecipheriv(ALGORITHM, key.enc, iv);
        decipher.setAAD(aad);
        decipher.setAuthTag(tag);
        const clear = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return { data: JSON.parse(clear.toString('utf8')), rekey: key.id !== this.primary.id, kid: key.id, legacy: false, version: 2, expired: false, reason: null };
      } catch {}
    }
    return invalid(kid, false, 'authentication');
  }

  _decryptLegacy(raw) {
    const buffer = decodePayload(raw);
    if (!buffer || buffer.length < IV_BYTES + TAG_BYTES + 1) return invalid(null, true, 'format');
    const iv = buffer.subarray(0, IV_BYTES);
    const tag = buffer.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
    const ciphertext = buffer.subarray(IV_BYTES + TAG_BYTES);
    for (const key of this.keys) {
      try {
        const decipher = createDecipheriv(ALGORITHM, key.legacyEnc, iv);
        decipher.setAuthTag(tag);
        const clear = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return { data: JSON.parse(clear.toString('utf8')), rekey: true, kid: key.id, legacy: true, version: 1, expired: false, reason: null };
      } catch {}
    }
    return invalid(null, true, 'authentication');
  }

  sign(value, options = {}) {
    const normalized = String(value || '');
    const key = this.keys.find((candidate) => candidate.id === options.kid) || this.primary;
    const version = Number(options.version) === 3 ? SESSION_TOKEN_V3 : SESSION_TOKEN_V2;
    const signatureKey = version === SESSION_TOKEN_V3 ? key.v3Sig : key.sig;
    const signature = createHmac('sha256', signatureKey).update(normalized).digest('base64url');
    return `${version}.${encodeURIComponent(key.id)}.${normalized}.${signature}`;
  }

  unsign(signedValue) {
    const raw = String(signedValue || '');
    if (raw.startsWith(`${SESSION_TOKEN_V2}.`) || raw.startsWith(`${SESSION_TOKEN_V3}.`)) {
      const version = raw.startsWith(`${SESSION_TOKEN_V3}.`) ? SESSION_TOKEN_V3 : SESSION_TOKEN_V2;
      const parts = raw.split('.');
      if (parts.length < 4) return { valid: false, value: null, rekey: false };
      const kid = decode(parts[1]);
      const signature = parts.pop();
      const value = parts.slice(2).join('.');
      for (const key of orderedKeys(this.keys, kid)) {
        const signatureKey = version === SESSION_TOKEN_V3 ? key.v3Sig : key.sig;
        const expected = createHmac('sha256', signatureKey).update(value).digest('base64url');
        if (safeEqual(signature, expected)) return { valid: true, value, rekey: key.id !== this.primary.id, kid: key.id };
      }
      return { valid: false, value: null, rekey: false };
    }

    const index = raw.lastIndexOf('.');
    if (index <= 0) return { valid: false, value: null, rekey: false };
    const value = raw.slice(0, index);
    const signature = raw.slice(index + 1);
    for (const key of this.keys) {
      const expected = createHmac('sha256', key.legacySig).update(value).digest('base64url');
      if (safeEqual(signature, expected)) return { valid: true, value, rekey: true, kid: key.id };
    }
    return { valid: false, value: null, rekey: false };
  }

  fingerprint(value, purpose = 'session-id', length = 16) {
    return createHmac('sha256', this.primary.v3Sig)
      .update(String(purpose))
      .update('\0')
      .update(String(value ?? ''))
      .digest('base64url')
      .slice(0, Math.max(8, Number(length) || 16));
  }
}

function decode(value) {
  try { return decodeURIComponent(String(value || '')); }
  catch { return String(value || ''); }
}
function decodePayload(value) {
  try { return b64urlDecode(value); }
  catch { return null; }
}
function orderedKeys(keys, kid) {
  const index = keys.findIndex((key) => key.id === kid);
  return index >= 0 ? [keys[index], ...keys.filter((_key, keyIndex) => keyIndex !== index)] : keys;
}
function invalid(kid, legacy, reason, extra = {}) {
  return { data: null, rekey: false, kid, legacy, version: legacy ? 1 : null, expired: extra.expired === true, reason, ...extra };
}

export default CryptoStrategy;
