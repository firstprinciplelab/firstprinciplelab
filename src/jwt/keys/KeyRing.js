'use strict';

import { getKey } from '../utils/key-cache.js';
import { getAlgConfig } from '../algs/index.js';
import { JWTConfigurationError, InvalidAlgorithmError, KeyNotFoundError } from '../utils/errors.js';
import { exportPublicJwk, jwkThumbprint, jwksEtag } from './JwkThumbprint.js';

const VERIFY_STATUSES = new Set(['primary', 'active', 'retiring']);
const SIGN_STATUSES = new Set(['primary', 'active']);

function timestamp(value, fallback) {
  if (value == null) return fallback;
  if (value instanceof Date) return Math.floor(value.getTime() / 1000);
  const number = Number(value);
  return Number.isFinite(number) ? Math.floor(number) : fallback;
}
function array(value) { return value == null ? [] : Array.isArray(value) ? value : [value]; }

function normalizeEntry(input, idHint) {
  const source = input && typeof input === 'object' && Object.prototype.hasOwnProperty.call(input, 'material')
    ? input
    : { material: input };
  const id = String(source.id || source.kid || idHint || '');
  if (!id) throw new JWTConfigurationError('Every KeyRing entry requires id or kid');
  const algorithms = array(source.algorithms || source.algorithm || source.alg).map(String);
  return {
    ...source,
    id,
    kid: String(source.kid || id),
    material: source.material,
    algorithms,
    purposes: array(source.purposes || source.purpose).map(String),
    tenants: array(source.tenants || source.tenant).map(String),
    issuers: array(source.issuers || source.issuer).map(String),
    status: source.status || (source.primary ? 'primary' : 'active'),
    notBefore: timestamp(source.notBefore, 0),
    signUntil: timestamp(source.signUntil, Infinity),
    verifyUntil: timestamp(source.verifyUntil, Infinity),
    createdAt: timestamp(source.createdAt, Math.floor(Date.now() / 1000)),
    signer: source.signer || source.externalSigner || null,
  };
}

function matchesScope(entry, context = {}) {
  if (entry.purposes.length && context.purpose && !entry.purposes.includes(String(context.purpose))) return false;
  if (entry.tenants.length && context.tenant && !entry.tenants.includes(String(context.tenant))) return false;
  if (entry.issuers.length && context.issuer && !entry.issuers.includes(String(context.issuer))) return false;
  return true;
}

function matchesAlgorithm(entry, alg) {
  return !entry.algorithms.length || !alg || entry.algorithms.includes(alg);
}

export class KeyRing {
  constructor(entries = [], options = {}) {
    this.name = options.name || 'default';
    this.events = options.events || null;
    this._entries = new Map();
    this._version = 0;
    if (Array.isArray(entries)) for (const entry of entries) this.add(entry);
    else if (entries && typeof entries === 'object') for (const [id, entry] of Object.entries(entries)) this.add(entry, { id });
  }

  add(input, options = {}) {
    const entry = normalizeEntry(input, options.id);
    if (this._entries.has(entry.kid) && options.replace !== true) throw new JWTConfigurationError(`Duplicate KeyRing kid: ${entry.kid}`);
    if (entry.status === 'primary') {
      for (const existing of this._entries.values()) {
        if (existing.status === 'primary' && overlaps(existing, entry)) existing.status = 'active';
      }
    }
    this._entries.set(entry.kid, entry);
    this._version++;
    this._emit('jwt:key:added', safeEntry(entry));
    return this;
  }

  remove(kid) {
    const removed = this._entries.get(String(kid));
    if (!removed) return false;
    this._entries.delete(String(kid));
    this._version++;
    this._emit('jwt:key:removed', safeEntry(removed));
    return true;
  }

  rotate(input, options = {}) {
    const now = timestamp(options.now, Math.floor(Date.now() / 1000));
    for (const entry of this._entries.values()) {
      if (entry.status === 'primary' && overlaps(entry, normalizeEntry(input, options.id))) {
        entry.status = 'retiring';
        entry.signUntil = Math.min(entry.signUntil, now);
        if (options.verifyFor !== undefined) entry.verifyUntil = now + Number(options.verifyFor);
      }
    }
    return this.add({ ...input, status: 'primary' }, { ...options, replace: options.replace });
  }

  retire(kid, options = {}) {
    const entry = this.require(kid);
    entry.status = 'retiring';
    entry.signUntil = timestamp(options.signUntil, Math.floor(Date.now() / 1000));
    entry.verifyUntil = timestamp(options.verifyUntil, entry.verifyUntil);
    this._version++;
    this._emit('jwt:key:retired', safeEntry(entry));
    return this;
  }

  compromise(kid, options = {}) {
    const entry = this.require(kid);
    entry.status = 'compromised';
    entry.signUntil = timestamp(options.at, Math.floor(Date.now() / 1000));
    entry.verifyUntil = entry.signUntil;
    this._version++;
    this._emit('jwt:key:compromised', safeEntry(entry));
    return this;
  }

  require(kid) {
    const entry = this._entries.get(String(kid));
    if (!entry) throw new KeyNotFoundError(`KeyRing key not found: ${kid}`);
    return entry;
  }

  selectForSign(context = {}) {
    const now = timestamp(context.now, Math.floor(Date.now() / 1000));
    const candidates = Array.from(this._entries.values()).filter((entry) =>
      SIGN_STATUSES.has(entry.status)
      && entry.notBefore <= now
      && now < entry.signUntil
      && matchesAlgorithm(entry, context.alg)
      && matchesScope(entry, context));
    candidates.sort((a, b) => rank(a.status) - rank(b.status) || b.createdAt - a.createdAt);
    const entry = candidates[0];
    if (!entry) throw new KeyNotFoundError(`No signing key is available in KeyRing '${this.name}'`, { details: { alg: context.alg, purpose: context.purpose } });
    if (entry.algorithms.length && context.alg && !entry.algorithms.includes(context.alg)) throw new InvalidAlgorithmError(`Key '${entry.kid}' does not allow ${context.alg}`);
    return selection(entry);
  }

  selectSigningKey(context = {}) { return this.selectForSign(context); }

  getKey(kid, header = {}, _token, context = {}) {
    const now = timestamp(context.now, Math.floor(Date.now() / 1000));
    let entry;
    if (kid) entry = this._entries.get(String(kid));
    else {
      const candidates = Array.from(this._entries.values()).filter((candidate) =>
        VERIFY_STATUSES.has(candidate.status)
        && candidate.notBefore <= now
        && now < candidate.verifyUntil
        && matchesAlgorithm(candidate, header.alg)
        && matchesScope(candidate, context));
      if (candidates.length === 1) entry = candidates[0];
      else if (candidates.length > 1) throw new KeyNotFoundError('Token header is missing kid and KeyRing has multiple verification keys');
    }
    if (!entry) throw new KeyNotFoundError(`No KeyRing key found for kid: ${kid || '<missing>'}`);
    if (!VERIFY_STATUSES.has(entry.status) || now < entry.notBefore || now >= entry.verifyUntil) throw new KeyNotFoundError(`Key '${entry.kid}' is not active for verification`);
    if (!matchesAlgorithm(entry, header.alg)) throw new InvalidAlgorithmError(`Key '${entry.kid}' does not allow ${header.alg}`);
    if (!matchesScope(entry, context)) throw new KeyNotFoundError(`Key '${entry.kid}' is outside the requested scope`);
    return selection(entry);
  }

  async warmup(options = {}) {
    const warmed = [];
    const failed = [];
    for (const entry of this._entries.values()) {
      for (const alg of entry.algorithms) {
        for (const usage of entry.status === 'compromised' ? [] : ['verify', ...(SIGN_STATUSES.has(entry.status) ? ['sign'] : [])]) {
          try {
            await getKey(entry.material, alg, usage, options);
            warmed.push({ kid: entry.kid, alg, usage });
          } catch (error) {
            failed.push({ kid: entry.kid, alg, usage, error: error.message });
            if (options.failFast) throw error;
          }
        }
      }
    }
    return { warmed, failed };
  }

  async publishJwks(options = {}) {
    const now = timestamp(options.now, Math.floor(Date.now() / 1000));
    const keys = [];
    for (const entry of this._entries.values()) {
      if (!VERIFY_STATUSES.has(entry.status) || now < entry.notBefore || now >= entry.verifyUntil) continue;
      try {
        const jwk = await exportPublicJwk(entry.material);
        const kid = entry.kid || jwk.kid || jwkThumbprint(jwk);
        keys.push({
          ...jwk,
          kid,
          ...(entry.algorithms.length === 1 ? { alg: entry.algorithms[0] } : {}),
          use: 'sig',
          key_ops: ['verify'],
        });
      } catch (error) {
        if (options.failFast) throw error;
      }
    }
    keys.sort((a, b) => String(a.kid).localeCompare(String(b.kid)));
    const jwks = { keys };
    return { jwks, etag: jwksEtag(jwks), version: this._version };
  }

  snapshot() {
    return { name: this.name, version: this._version, entries: Array.from(this._entries.values(), safeEntry) };
  }

  health(options = {}) {
    const now = timestamp(options.now, Math.floor(Date.now() / 1000));
    const signing = Array.from(this._entries.values()).filter((entry) => SIGN_STATUSES.has(entry.status) && entry.notBefore <= now && now < entry.signUntil);
    const verifying = Array.from(this._entries.values()).filter((entry) => VERIFY_STATUSES.has(entry.status) && entry.notBefore <= now && now < entry.verifyUntil);
    return { ready: signing.length > 0 && verifying.length > 0, signingKeys: signing.length, verificationKeys: verifying.length, compromised: Array.from(this._entries.values()).filter((entry) => entry.status === 'compromised').length };
  }

  _emit(name, payload) {
    try { this.events?.dispatch?.(name, payload); this.events?.emit?.(name, payload); } catch {}
  }
}

function rank(status) { return status === 'primary' ? 0 : status === 'active' ? 1 : 2; }
function overlaps(a, b) {
  const algorithmOverlap = !a.algorithms.length || !b.algorithms.length || a.algorithms.some((alg) => b.algorithms.includes(alg));
  const purposeOverlap = !a.purposes.length || !b.purposes.length || a.purposes.some((purpose) => b.purposes.includes(purpose));
  return algorithmOverlap && purposeOverlap;
}
function selection(entry) {
  return { material: entry.material, kid: entry.kid, id: entry.id, algorithm: entry.algorithms.length === 1 ? entry.algorithms[0] : undefined, algorithms: entry.algorithms, signer: entry.signer, status: entry.status, entry };
}
function safeEntry(entry) {
  return { id: entry.id, kid: entry.kid, algorithms: [...entry.algorithms], purposes: [...entry.purposes], tenants: [...entry.tenants], issuers: [...entry.issuers], status: entry.status, notBefore: entry.notBefore, signUntil: entry.signUntil, verifyUntil: entry.verifyUntil, createdAt: entry.createdAt, externalSigner: !!entry.signer };
}

export default KeyRing;
