'use strict';

import { createHash, hkdf, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { deepFreeze, digest } from '../support.js';

const hkdfAsync = promisify(hkdf);
const randomBytesAsync = promisify(randomBytes);
const DEFAULT_PURPOSES = Object.freeze([
  'password-pepper',
  'personal-access-token',
  'remember-token',
  'refresh-token',
  'password-reset',
  'email-verification',
  'trusted-device',
  'mfa-encryption',
  'device-fingerprint',
  'audit-pseudonymization',
  'cluster-message',
]);

export class AuthKeyCoordinator {
  constructor(options = {}) {
    const master = options.masterKey || options.secret || process.env.AUTH_MASTER_KEY || process.env.APP_KEY || process.env.RAWNODE_APP_KEY || null;
    this.masterKey = normalizeSecret(master);
    this.application = String(options.application || process.env.APP_NAME || 'rawnode');
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development');
    this.primaryId = String(options.primaryId || options.keyId || 'auth-master-v1');
    this.minimumBytes = Number(options.minimumBytes || 32);
    this.requireRotationMetadata = options.requireRotationMetadata === true;
    this.events = options.events || null;
    this.purposeIds = normalizePurposeIds(options.purposes);
    const declaredPurposes = Array.isArray(options.purposes) ? options.purposes : DEFAULT_PURPOSES;
    this.purposes = new Set([...DEFAULT_PURPOSES, ...declaredPurposes.map(String)]);
    this.keys = new Map();
    this.derived = new Map();
    this.allowDerived = options.allowDerived !== false;
    this._load(options.keys || []);
  }

  _load(entries) {
    for (const entry of entries || []) {
      const id = String(entry?.id || entry?.kid || '');
      const purpose = String(entry?.purpose || '');
      const material = normalizeSecret(entry?.secret || entry?.material);
      if (!id || !purpose || !material) continue;
      const list = this.keys.get(purpose) || [];
      list.push(Object.freeze({
        id,
        purpose,
        material,
        primary: entry.primary === true,
        createdAt: normalizeDate(entry.createdAt),
        activatesAt: normalizeDate(entry.activatesAt),
        retiresAt: normalizeDate(entry.retiresAt),
        verifyOnly: entry.verifyOnly === true,
      }));
      this.keys.set(purpose, list);
      this.purposes.add(purpose);
    }
  }

  async resolve(purpose, options = {}) {
    const name = String(purpose || '');
    if (!name) throw new TypeError('Auth key purpose is required.');
    const requestedId = options.id || this.purposeIds[name] || null;
    const explicit = this._explicit(name, requestedId);
    if (explicit) return explicit;
    if (!this.allowDerived || !this.masterKey) return null;
    const selectedId = String(requestedId || this.primaryId);
    const cacheKey = `${name}:${selectedId}`;
    if (this.derived.has(cacheKey)) return this.derived.get(cacheKey);
    const material = Buffer.from(await hkdfAsync(
      'sha256',
      this.masterKey,
      Buffer.from(`rawnode:${this.environment}:${this.application}:auth`, 'utf8'),
      Buffer.from(`purpose:${name}:id:${selectedId}`, 'utf8'),
      Number(options.bytes || 32),
    ));
    const record = Object.freeze({ id: selectedId, purpose: name, material, primary: true, derived: true, verifyOnly: false });
    this.derived.set(cacheKey, record);
    return record;
  }

  async verificationKeys(purpose) {
    const name = String(purpose || '');
    const explicit = (this.keys.get(name) || []).filter(activeForVerification);
    const primary = await this.resolve(name);
    const output = [...explicit];
    if (primary && !output.some((entry) => entry.id === primary.id)) output.unshift(primary);
    return Object.freeze(output);
  }

  async randomKey(bytes = 32) { return await randomBytesAsync(bytes); }

  register(entry, options = {}) {
    const purpose = String(entry?.purpose || '').trim();
    const id = String(entry?.id || entry?.kid || '').trim();
    const material = normalizeSecret(entry?.material || entry?.secret);
    if (!purpose || !id || !material) throw new TypeError('Authentication keys require purpose, id, and material.');
    if (material.length < this.minimumBytes && options.allowWeak !== true) {
      throw Object.assign(new Error(`Authentication key [${purpose}:${id}] must contain at least ${this.minimumBytes} bytes.`), { code: 'AUTH_KEY_TOO_SHORT' });
    }
    const list = [...(this.keys.get(purpose) || [])];
    const index = list.findIndex((value) => value.id === id);
    if (index !== -1 && options.replace !== true) throw Object.assign(new Error(`Authentication key [${purpose}:${id}] already exists.`), { code: 'AUTH_KEY_DUPLICATE' });
    const record = keyRecord({ ...entry, id, purpose, material });
    if (record.primary) {
      for (let cursor = 0; cursor < list.length; cursor++) list[cursor] = keyRecord({ ...list[cursor], primary: false });
    }
    if (index === -1) list.push(record); else list[index] = record;
    this.keys.set(purpose, list);
    this.purposes.add(purpose);
    this._invalidatePurpose(purpose);
    void emit(this.events, 'auth:key:registered', { purpose, id, primary: record.primary });
    return publicKey(record);
  }

  async rotate(purpose, options = {}) {
    const name = String(purpose || '').trim();
    if (!name) throw new TypeError('Key rotation requires a purpose.');
    const now = new Date();
    const id = String(options.id || `${name}-${now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`);
    const material = options.material || options.secret || await this.randomKey(options.bytes || 32);
    const list = [...(this.keys.get(name) || [])];
    const retireAt = options.retirePreviousAt || (options.retirePrevious === true ? now : null);
    for (let index = 0; index < list.length; index++) {
      if (!list[index].primary) continue;
      list[index] = keyRecord({
        ...list[index],
        primary: false,
        verifyOnly: options.previousVerifyOnly !== false,
        retiresAt: retireAt || list[index].retiresAt,
      });
    }
    this.keys.set(name, list);
    const registered = this.register({
      id,
      purpose: name,
      material,
      primary: true,
      createdAt: options.createdAt || now,
      activatesAt: options.activatesAt || now,
      retiresAt: options.retiresAt || null,
      verifyOnly: false,
    }, { replace: options.replace === true, allowWeak: options.allowWeak === true });
    void emit(this.events, 'auth:key:rotated', { purpose: name, id, previous: list.filter((value) => value.verifyOnly).map((value) => value.id) });
    return registered;
  }

  retire(purpose, id, options = {}) {
    const name = String(purpose || '');
    const keyId = String(id || '');
    const list = [...(this.keys.get(name) || [])];
    const index = list.findIndex((entry) => entry.id === keyId);
    if (index === -1) return false;
    list[index] = keyRecord({
      ...list[index],
      primary: false,
      verifyOnly: options.verifyOnly !== false,
      retiresAt: options.retiresAt || new Date(),
    });
    this.keys.set(name, list);
    this._invalidatePurpose(name);
    void emit(this.events, 'auth:key:retired', { purpose: name, id: keyId });
    return publicKey(list[index]);
  }

  list(purpose = null) {
    const output = [];
    for (const [name, entries] of this.keys) {
      if (purpose && String(purpose) !== name) continue;
      for (const entry of entries) output.push(publicKey(entry));
    }
    return Object.freeze(output.sort((left, right) => `${left.purpose}:${left.id}`.localeCompare(`${right.purpose}:${right.id}`)));
  }

  async fingerprint(purpose, value, encoding = 'hex') {
    const key = await this.resolve(purpose);
    if (!key) throw new Error(`Authentication key purpose [${purpose}] is unavailable.`);
    const hmac = await import('node:crypto').then(({ createHmac }) => createHmac('sha256', key.material).update(String(value)).digest(encoding));
    return hmac;
  }

  constantTimeEqual(left, right) {
    const a = Buffer.isBuffer(left) ? left : Buffer.from(String(left ?? ''));
    const b = Buffer.isBuffer(right) ? right : Buffer.from(String(right ?? ''));
    return a.length === b.length && timingSafeEqual(a, b);
  }

  validate(options = {}) {
    const production = options.production === true;
    const errors = [];
    const warnings = [];
    if (!this.masterKey && !this.keys.size) errors.push({ code: 'AUTH_MASTER_KEY_MISSING', message: 'No authentication key material is configured.' });
    if (this.masterKey && this.masterKey.length < this.minimumBytes) (production ? errors : warnings).push({ code: 'AUTH_MASTER_KEY_WEAK', message: `Authentication master key must contain at least ${this.minimumBytes} bytes.` });
    const duplicate = new Map();
    for (const [purpose, entries] of this.keys) {
      const primaries = entries.filter((entry) => entry.primary && activeForSigning(entry));
      if (primaries.length > 1) errors.push({ code: 'AUTH_KEY_MULTIPLE_PRIMARIES', message: `Purpose [${purpose}] has multiple active primary keys.` });
      for (const entry of entries) {
        if (this.requireRotationMetadata && (!entry.createdAt || !entry.activatesAt)) {
          (production ? errors : warnings).push({ code: 'AUTH_KEY_ROTATION_METADATA_MISSING', message: `Key [${purpose}:${entry.id}] is missing rotation metadata.` });
        }
        const hash = createHash('sha256').update(entry.material).digest('hex');
        const list = duplicate.get(hash) || [];
        list.push(purpose);
        duplicate.set(hash, list);
      }
    }
    for (const purposes of duplicate.values()) if (new Set(purposes).size > 1) warnings.push({ code: 'AUTH_KEY_PURPOSE_REUSE', purposes: [...new Set(purposes)] });
    return deepFreeze({ ok: errors.length === 0, errors, warnings, purposes: [...this.purposes].sort() });
  }

  assertReady(options = {}) {
    const result = this.validate({ ...options, production: options.production ?? true });
    if (!result.ok) {
      const error = Object.assign(new Error(result.errors.map((entry) => entry.message || entry.code).join('; ') || 'Authentication key material is unavailable.'), {
        name: 'AuthKeyConfigurationError',
        code: 'AUTH_KEYS_NOT_READY',
        status: 500,
        details: result,
      });
      throw error;
    }
    return result;
  }

  snapshot() {
    const explicit = [];
    for (const [purpose, entries] of this.keys) for (const entry of entries) explicit.push({ id: entry.id, purpose, primary: entry.primary, verifyOnly: entry.verifyOnly, createdAt: entry.createdAt, activatesAt: entry.activatesAt, retiresAt: entry.retiresAt });
    return deepFreeze({
      application: this.application,
      environment: this.environment,
      primaryId: this.primaryId,
      minimumBytes: this.minimumBytes,
      requireRotationMetadata: this.requireRotationMetadata,
      masterConfigured: !!this.masterKey,
      masterFingerprint: this.masterKey ? digest(this.masterKey).slice(0, 16) : null,
      purposes: [...this.purposes].sort(),
      purposeIds: { ...this.purposeIds },
      keys: explicit,
      derivedCached: this.derived.size,
    });
  }

  close() {
    if (this.masterKey) this.masterKey.fill(0);
    for (const entries of this.keys.values()) for (const value of entries) value.material?.fill?.(0);
    for (const value of this.derived.values()) value.material?.fill?.(0);
    this.keys.clear();
    this.derived.clear();
  }

  _invalidatePurpose(purpose) {
    for (const key of this.derived.keys()) if (key.startsWith(`${purpose}:`)) this.derived.delete(key);
  }

  _explicit(purpose, id = null) {
    const now = Date.now();
    const candidates = (this.keys.get(purpose) || []).filter((entry) => activeForSigning(entry, now));
    if (id) return candidates.find((entry) => entry.id === String(id)) || null;
    return candidates.find((entry) => entry.primary) || candidates[0] || null;
  }
}

function keyRecord(entry) {
  return Object.freeze({
    id: String(entry.id),
    purpose: String(entry.purpose),
    material: normalizeSecret(entry.material),
    primary: entry.primary === true,
    createdAt: normalizeDate(entry.createdAt),
    activatesAt: normalizeDate(entry.activatesAt),
    retiresAt: normalizeDate(entry.retiresAt),
    verifyOnly: entry.verifyOnly === true,
    derived: entry.derived === true,
  });
}
function publicKey(entry) {
  return Object.freeze({
    id: entry.id,
    purpose: entry.purpose,
    primary: entry.primary,
    verifyOnly: entry.verifyOnly,
    derived: entry.derived === true,
    bytes: entry.material?.length || 0,
    createdAt: entry.createdAt,
    activatesAt: entry.activatesAt,
    retiresAt: entry.retiresAt,
  });
}
async function emit(events, name, payload) { try { return await (events?.dispatch?.(name, payload) ?? events?.emit?.(name, payload)); } catch { return false; } }

function normalizePurposeIds(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object') return Object.freeze({});
  const aliases = {
    passwordPepper: 'password-pepper',
    tokens: 'personal-access-token',
    personalAccessToken: 'personal-access-token',
    refresh: 'refresh-token',
    refreshToken: 'refresh-token',
    remember: 'remember-token',
    reset: 'password-reset',
    passwordReset: 'password-reset',
    verification: 'email-verification',
    emailVerification: 'email-verification',
    mfa: 'mfa-encryption',
    devices: 'trusted-device',
    trustedDevice: 'trusted-device',
    deviceFingerprint: 'device-fingerprint',
    audit: 'audit-pseudonymization',
    cluster: 'cluster-message',
  };
  const output = Object.create(null);
  for (const [key, id] of Object.entries(value)) {
    if (id == null || String(id).trim() === '') continue;
    const purpose = aliases[key] || String(key).trim();
    if (purpose) output[purpose] = String(id).trim();
  }
  if (output['trusted-device'] && !output['device-fingerprint']) output['device-fingerprint'] = output['trusted-device'];
  if (output['personal-access-token'] && !output['refresh-token']) output['refresh-token'] = output['personal-access-token'];
  return Object.freeze(output);
}

function normalizeSecret(value) {
  if (value == null || value === '') return null;
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value);
  const text = String(value);
  if (/^[A-Za-z0-9_-]{43,}$/.test(text)) {
    try { return Buffer.from(text, 'base64url'); } catch {}
  }
  return Buffer.from(text, 'utf8');
}
function normalizeDate(value) { if (!value) return null; const date = value instanceof Date ? value : new Date(value); return Number.isNaN(date.getTime()) ? null : date.toISOString(); }
function activeForSigning(entry, now = Date.now()) {
  if (entry.verifyOnly) return false;
  if (entry.activatesAt && new Date(entry.activatesAt).getTime() > now) return false;
  if (entry.retiresAt && new Date(entry.retiresAt).getTime() <= now) return false;
  return true;
}
function activeForVerification(entry) {
  if (entry.activatesAt && new Date(entry.activatesAt).getTime() > Date.now()) return false;
  return true;
}

export default AuthKeyCoordinator;
