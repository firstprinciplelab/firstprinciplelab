// src/live/src/security/checksum.js
'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { stableStringify } from '../util/stableStringify.js';

function toBuf(value) {
  return Buffer.from(String(value || ''), 'utf8');
}

function safeEqual(a, b) {
  const aa = toBuf(a);
  const bb = toBuf(b);
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

function normalizeSecret(secret) {
  if (secret == null) return '';
  if (Buffer.isBuffer(secret)) return secret;
  return String(secret);
}

export function normalizeKeyRing({ secret, keys } = {}) {
  const out = [];

  if (Array.isArray(keys)) {
    for (const entry of keys) {
      if (!entry) continue;
      if (typeof entry === 'string' || Buffer.isBuffer(entry)) {
        out.push({ kid: `k${out.length + 1}`, secret: entry, primary: out.length === 0 });
        continue;
      }
      if (entry.secret || entry.key) {
        out.push({
          kid: String(entry.id || entry.kid || `k${out.length + 1}`),
          secret: entry.secret || entry.key,
          primary: entry.primary === true,
        });
      }
    }
  }

  if (out.length === 0 && secret) out.push({ kid: 'default', secret, primary: true });
  if (!out.some((entry) => entry.primary) && out[0]) out[0].primary = true;
  return out;
}

export function assertLiveSecretConfigured({ secret, keys, env = process.env.NODE_ENV || process.env.APP_ENV || 'production' } = {}) {
  const ring = normalizeKeyRing({ secret, keys });
  const production = String(env || '').toLowerCase() === 'production';
  const configured = ring.some((entry) => String(entry.secret || '').trim() && String(entry.secret) !== 'dev-secret-change-me');

  if (production && !configured) {
    const err = new Error('RawNode Live requires live.secret or live.keys in production. Refusing to boot with the development fallback secret.');
    err.code = 'LIVE_SECRET_REQUIRED';
    throw err;
  }

  return configured;
}

function hmac(secret, value) {
  return createHmac('sha256', normalizeSecret(secret)).update(String(value)).digest('base64url');
}

function canonicalSnapshot(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  return {
    v: Number(s.v || 2),
    component: String(s.component || ''),
    cid: s.cid == null ? null : String(s.cid),
    data: s.data ?? null,
    props: s.props ?? null,
    userHash: s.userHash == null ? null : String(s.userHash),
    tenantId: s.tenantId == null ? null : String(s.tenantId),
    issuedAt: Number(s.issuedAt || 0),
    expiresAt: Number(s.expiresAt || 0),
    nonce: s.nonce == null ? null : String(s.nonce),
    rev: Number.isFinite(Number(s.rev)) ? Number(s.rev) : null,
    allowedActions: Array.isArray(s.allowedActions) ? s.allowedActions.map(String).sort() : null,
  };
}

export function createSnapshot({ componentName, data, props = null, cid = null, userHash = null, tenantId = null, ttlMs = 30 * 60_000, allowedActions = null, rev = null } = {}) {
  const now = Date.now();
  return canonicalSnapshot({
    v: 2,
    component: componentName,
    cid,
    data: data ?? null,
    props,
    userHash,
    tenantId,
    issuedAt: now,
    expiresAt: ttlMs > 0 ? now + ttlMs : 0,
    nonce: randomBytes(12).toString('base64url'),
    rev,
    allowedActions,
  });
}

export function signSnapshot({ secret, keys, kid, snapshot }) {
  const ring = normalizeKeyRing({ secret, keys });
  const chosen = (kid && ring.find((entry) => entry.kid === kid)) || ring.find((entry) => entry.primary) || ring[0];
  if (!chosen) throw new Error('Cannot sign Live snapshot without a secret/key.');
  const canonical = canonicalSnapshot(snapshot);
  const signature = hmac(chosen.secret, stableStringify(canonical));
  return `${chosen.kid}.${signature}`;
}

/**
 * Verify signature, expiry and optional server-derived scope.
 *
 * Scope values must come from authenticated server context, never from the
 * browser payload. Null legacy scope remains readable unless requireScope is
 * enabled, preserving existing signed snapshots during migration.
 */
export function verifySnapshot({
  secret,
  keys,
  snapshot,
  signature,
  now = Date.now(),
  componentName = null,
  cid = undefined,
  userHash = undefined,
  tenantId = undefined,
  requireScope = false,
  clockSkewMs = 30_000,
} = {}) {
  if (!snapshot || typeof snapshot !== 'object') return { ok: false, reason: 'missing_snapshot' };
  if (!signature || typeof signature !== 'string') return { ok: false, reason: 'missing_signature' };

  const canonical = canonicalSnapshot(snapshot);
  if (componentName && canonical.component !== String(componentName)) return { ok: false, reason: 'component_mismatch' };
  if (cid !== undefined && canonical.cid !== (cid == null ? null : String(cid))) return { ok: false, reason: 'component_instance_mismatch' };
  if (canonical.issuedAt && canonical.issuedAt > now + Math.max(0, Number(clockSkewMs) || 0)) return { ok: false, reason: 'issued_in_future' };
  if (canonical.expiresAt && now > canonical.expiresAt) return { ok: false, reason: 'expired' };

  const userCheck = compareScope('user', canonical.userHash, userHash, requireScope);
  if (!userCheck.ok) return userCheck;
  const tenantCheck = compareScope('tenant', canonical.tenantId, tenantId, requireScope);
  if (!tenantCheck.ok) return tenantCheck;

  const dot = signature.indexOf('.');
  const kid = dot === -1 ? 'default' : signature.slice(0, dot);
  const sig = dot === -1 ? signature : signature.slice(dot + 1);
  const ring = normalizeKeyRing({ secret, keys });
  const candidates = ring.filter((entry) => entry.kid === kid);
  if (candidates.length === 0 && kid === 'default') candidates.push(...ring);

  for (const entry of candidates) {
    const expected = hmac(entry.secret, stableStringify(canonical));
    if (safeEqual(expected, sig)) return { ok: true, kid: entry.kid, snapshot: canonical };
  }

  return { ok: false, reason: 'signature_mismatch' };
}

function compareScope(name, actual, expected, requireScope) {
  if (expected === undefined) {
    if (requireScope && actual == null) return { ok: false, reason: `${name}_scope_missing` };
    return { ok: true };
  }
  const normalized = expected == null ? null : String(expected);
  if (actual == null && !requireScope) return { ok: true, legacyScope: true };
  return actual === normalized ? { ok: true } : { ok: false, reason: `${name}_mismatch` };
}

/**
 * Backward-compatible checksum used by existing `raw-data` + `raw-checksum`
 * clients. This contract remains intentionally stable.
 */
export function signChecksum({ secret, componentName, data }) {
  const h = createHmac('sha256', normalizeSecret(secret));
  h.update(String(componentName || ''));
  h.update('|');
  h.update(stableStringify(data ?? null));
  return h.digest('base64url');
}

export function verifyChecksum({ secret, componentName, data, checksum }) {
  const expected = signChecksum({ secret, componentName, data });
  return safeEqual(expected, checksum);
}

export function checksumContract() {
  return {
    version: 3,
    snapshotFormatVersion: 2,
    legacyChecksum: true,
    signedSnapshot: true,
    keyRotation: true,
    componentInstanceBinding: true,
    optionalUserBinding: true,
    optionalTenantBinding: true,
    algorithm: 'HMAC-SHA256/base64url',
  };
}
