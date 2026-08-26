'use strict';

import crypto from 'node:crypto';
import { ConfigSecurityError } from '../errors/ConfigError.js';
import { safeClone, stableStringify } from '../internal/primitives.js';

function canonicalEnvelope(envelope) {
  const copy = safeClone(envelope || {});
  delete copy.signature;
  delete copy.sig;
  return stableStringify(copy);
}

function equalText(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class PatchKeyRing {
  constructor(options = {}) {
    this.keys = new Map();
    this.primary = options.primary || null;
    for (const key of options.keys || []) this.add(key, { primary: key.primary === true });
    if (options.hmacKey) this.add({ id: options.kid || 'default', alg: 'hmac-sha256', secret: options.hmacKey }, { primary: true, replace: true });
    if (options.publicKey || options.privateKey) this.add({ id: options.kid || 'default', alg: 'ed25519', publicKey: options.publicKey, privateKey: options.privateKey }, { primary: !this.primary, replace: true });
  }

  add(definition, options = {}) {
    const id = String(definition?.id || definition?.kid || '').trim();
    if (!id) throw new TypeError('patch key id required');
    if (this.keys.has(id) && options.replace !== true) throw new ConfigSecurityError(`Patch key already exists: ${id}`, { code: 'CONFIG_PATCH_KEY_DUPLICATE' });
    const entry = Object.freeze({
      id,
      alg: String(definition.alg || definition.algorithm || 'hmac-sha256').toLowerCase(),
      secret: definition.secret,
      publicKey: definition.publicKey,
      privateKey: definition.privateKey,
      notBefore: definition.notBefore ? new Date(definition.notBefore).getTime() : 0,
      notAfter: definition.notAfter ? new Date(definition.notAfter).getTime() : Infinity,
      verifyOnly: definition.verifyOnly === true,
    });
    this.keys.set(id, entry);
    if (options.primary === true || definition.primary === true || !this.primary) this.primary = id;
    return this;
  }

  remove(id) { if (this.primary === id) this.primary = null; return this.keys.delete(String(id)); }
  get(id = this.primary) { return this.keys.get(String(id || '')) || null; }

  sign(envelope, options = {}) {
    const key = this.get(options.kid || envelope?.kid || this.primary);
    if (!key) throw new ConfigSecurityError('No active config patch signing key', { code: 'CONFIG_PATCH_SIGNING_KEY_MISSING' });
    if (key.verifyOnly) throw new ConfigSecurityError(`Patch key is verify-only: ${key.id}`, { code: 'CONFIG_PATCH_KEY_VERIFY_ONLY' });
    const now = Date.now();
    if (now < key.notBefore || now > key.notAfter) throw new ConfigSecurityError(`Patch key is outside its validity window: ${key.id}`, { code: 'CONFIG_PATCH_KEY_EXPIRED' });
    const canonical = canonicalEnvelope(envelope);
    let value;
    if (key.alg === 'hmac-sha256' || key.alg === 'hmac') {
      if (!key.secret) throw new ConfigSecurityError(`Patch HMAC secret missing: ${key.id}`, { code: 'CONFIG_PATCH_HMAC_KEY_MISSING' });
      value = crypto.createHmac('sha256', key.secret).update(canonical).digest('hex');
    } else if (key.alg === 'ed25519') {
      if (!key.privateKey) throw new ConfigSecurityError(`Patch private key missing: ${key.id}`, { code: 'CONFIG_PATCH_PRIVATE_KEY_MISSING' });
      value = crypto.sign(null, Buffer.from(canonical), key.privateKey).toString('base64');
    } else throw new ConfigSecurityError(`Unsupported patch signature algorithm: ${key.alg}`, { code: 'CONFIG_PATCH_ALGORITHM_UNSUPPORTED' });
    return Object.freeze({ alg: key.alg, kid: key.id, value });
  }

  verify(envelope, options = {}) {
    const signature = envelope?.signature || envelope?.sig;
    if (!signature) return options.required === false ? { ok: true, unsigned: true } : { ok: false, code: 'CONFIG_PATCH_UNSIGNED', message: 'Patch signature is required' };
    const normalized = typeof signature === 'string' ? parseSignature(signature, envelope?.kid) : { alg: signature.alg || signature.algorithm, kid: signature.kid || envelope?.kid, value: signature.value || signature.signature || signature.sig };
    const key = this.get(normalized.kid || this.primary);
    if (!key) return { ok: false, code: 'CONFIG_PATCH_KEY_UNKNOWN', message: `Unknown patch key: ${normalized.kid || ''}` };
    const now = Date.now();
    if (now < key.notBefore || now > key.notAfter) return { ok: false, code: 'CONFIG_PATCH_KEY_EXPIRED', message: `Patch key is outside its validity window: ${key.id}` };
    const canonical = canonicalEnvelope(envelope);
    try {
      if (key.alg === 'hmac-sha256' || key.alg === 'hmac') {
        const expected = crypto.createHmac('sha256', key.secret).update(canonical).digest('hex');
        return equalText(normalized.value, expected) ? { ok: true, alg: 'hmac-sha256', kid: key.id } : { ok: false, code: 'CONFIG_PATCH_BAD_SIGNATURE', message: 'Invalid HMAC signature' };
      }
      if (key.alg === 'ed25519') {
        const ok = crypto.verify(null, Buffer.from(canonical), key.publicKey, Buffer.from(normalized.value || '', 'base64'));
        return ok ? { ok: true, alg: 'ed25519', kid: key.id } : { ok: false, code: 'CONFIG_PATCH_BAD_SIGNATURE', message: 'Invalid Ed25519 signature' };
      }
      return { ok: false, code: 'CONFIG_PATCH_ALGORITHM_UNSUPPORTED', message: `Unsupported patch signature algorithm: ${key.alg}` };
    } catch (error) { return { ok: false, code: 'CONFIG_PATCH_VERIFY_ERROR', message: error.message }; }
  }

  snapshot() {
    return Object.freeze({ primary: this.primary, keys: Object.freeze(Array.from(this.keys.values(), (key) => ({ id: key.id, alg: key.alg, notBefore: key.notBefore, notAfter: key.notAfter, verifyOnly: key.verifyOnly }))) });
  }
}

function parseSignature(signature, kid) {
  const raw = String(signature || '');
  const first = raw.indexOf('=');
  return first > 0 ? { alg: raw.slice(0, first), kid, value: raw.slice(first + 1) } : { alg: '', kid, value: raw };
}

export function createPatchEnvelope(input = {}) {
  const now = Date.now();
  return {
    schemaVersion: 2,
    id: input.id || crypto.randomUUID(),
    nonce: input.nonce || crypto.randomUUID(),
    issuedAt: input.issuedAt || now,
    expiresAt: input.expiresAt || now + (input.ttlMs || 5 * 60_000),
    environment: input.environment || input.env,
    application: input.application || input.app,
    baseVersion: input.baseVersion,
    baseHash: input.baseHash,
    sequence: input.sequence,
    actor: input.actor,
    reason: input.reason,
    ticket: input.ticket,
    operations: input.operations || input.ops || [],
    approvals: input.approvals || [],
  };
}

export default PatchKeyRing;
