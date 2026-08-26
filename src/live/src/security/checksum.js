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

/**
 * Canonical signed snapshot projection.
 *
 * Version 2 is intentionally preserved byte-for-byte. Version 3 appends a
 * bounded component-tree projection without changing the legacy signature
 * contract, so every existing v2 snapshot remains readable and verifiable.
 */
export function canonicalSnapshot(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const version = Number(s.v || 2);
  const base = {
    v: version,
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

  if (version < 3) return base;

  return {
    ...base,
    treeId: nullableString(s.treeId ?? s.tree?.id),
    rootId: nullableString(s.rootId ?? s.tree?.rootId),
    parentId: nullableString(s.parentId),
    componentKey: nullableString(s.componentKey ?? s.key),
    treePath: nullableString(s.treePath ?? s.path),
    depth: finiteIntegerOrNull(s.depth),
    treeGeneration: finiteIntegerOrNull(s.treeGeneration ?? s.generation),
    componentRevision: finiteIntegerOrNull(s.componentRevision),
    propsRevision: nullableString(s.propsRevision),
    publicPropsRevision: nullableString(s.publicPropsRevision),
    stateRevision: nullableString(s.stateRevision),
    renderRevision: finiteIntegerOrNull(s.renderRevision),
    rootTag: nullableString(s.rootTag),
    children: canonicalChildren(s.children),
  };
}

export function createSnapshot({
  version = null,
  componentName,
  data,
  props = null,
  cid = null,
  userHash = null,
  tenantId = null,
  ttlMs = 30 * 60_000,
  allowedActions = null,
  rev = null,
  tree = null,
  treeId = null,
  rootId = null,
  parentId = null,
  componentKey = null,
  treePath = null,
  depth = null,
  treeGeneration = null,
  componentRevision = null,
  propsRevision = null,
  publicPropsRevision = null,
  stateRevision = null,
  renderRevision = null,
  rootTag = null,
  children = null,
} = {}) {
  const now = Date.now();
  const hasTree = tree != null || treeId != null || rootId != null || parentId != null || componentKey != null || treePath != null || children != null;
  const snapshotVersion = Number.isSafeInteger(Number(version)) && Number(version) > 0
    ? Number(version)
    : hasTree ? 3 : 2;
  const treeProjection = tree && typeof tree === 'object' ? tree : {};
  return canonicalSnapshot({
    v: snapshotVersion,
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
    treeId: treeId ?? treeProjection.id,
    rootId: rootId ?? treeProjection.rootId,
    parentId,
    componentKey,
    treePath,
    depth,
    treeGeneration: treeGeneration ?? treeProjection.generation,
    componentRevision,
    propsRevision,
    publicPropsRevision,
    stateRevision,
    renderRevision,
    rootTag,
    children,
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
  treeId = undefined,
  rootId = undefined,
  parentId = undefined,
  requireScope = false,
  clockSkewMs = 30_000,
} = {}) {
  if (!snapshot || typeof snapshot !== 'object') return { ok: false, reason: 'missing_snapshot' };
  if (!signature || typeof signature !== 'string') return { ok: false, reason: 'missing_signature' };

  const canonical = canonicalSnapshot(snapshot);
  if (componentName && canonical.component !== String(componentName)) return { ok: false, reason: 'component_mismatch' };
  if (cid !== undefined && canonical.cid !== normalizeNullable(cid)) return { ok: false, reason: 'component_instance_mismatch' };
  if (treeId !== undefined && canonical.treeId !== normalizeNullable(treeId)) return { ok: false, reason: 'tree_mismatch' };
  if (rootId !== undefined && canonical.rootId !== normalizeNullable(rootId)) return { ok: false, reason: 'root_component_mismatch' };
  if (parentId !== undefined && canonical.parentId !== normalizeNullable(parentId)) return { ok: false, reason: 'parent_component_mismatch' };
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

function canonicalChildren(value) {
  if (!Array.isArray(value)) return null;
  const children = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || entry.id == null) continue;
    children.push({
      id: String(entry.id),
      name: nullableString(entry.name),
      key: nullableString(entry.key),
      parentId: nullableString(entry.parentId),
      componentRevision: finiteIntegerOrNull(entry.componentRevision ?? entry.revision),
      propsRevision: nullableString(entry.propsRevision),
      stateRevision: nullableString(entry.stateRevision),
      renderRevision: finiteIntegerOrNull(entry.renderRevision),
    });
  }
  return children.sort((left, right) => left.id.localeCompare(right.id));
}

function nullableString(value) {
  return value == null || value === '' ? null : String(value);
}

function normalizeNullable(value) {
  return value == null ? null : String(value);
}

function finiteIntegerOrNull(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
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
    version: 4,
    snapshotFormatVersion: 3,
    readableSnapshotVersions: [3, 2, 1],
    legacyChecksum: true,
    signedSnapshot: true,
    signedComponentTree: true,
    keyRotation: true,
    componentInstanceBinding: true,
    optionalUserBinding: true,
    optionalTenantBinding: true,
    algorithm: 'HMAC-SHA256/base64url',
  };
}
