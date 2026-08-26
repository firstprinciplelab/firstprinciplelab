'use strict';

import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DEFAULT_HISTORY_LIMIT = 32;
const DEFAULT_AUDIT_LIMIT = 2048;
const DEFAULT_NONCE_TTL_MS = 5 * 60_000;
const DEFAULT_SIGNATURE_SKEW_MS = 60_000;
const SECRET_KEY_RE = /(^|[._-])(secret|password|passwd|pwd|token|api[_-]?key|private[_-]?key|credential|authorization|bearer|dsn|connectionstring)($|[._-])/i;
const gPerformance = globalThis.performance && typeof globalThis.performance.now === 'function'
  ? globalThis.performance
  : { now: () => Date.now() };

const REQUEST_CONTEXT = new AsyncLocalStorage();

function nowIso() {
  return new Date().toISOString();
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function safeClone(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const arr = [];
    seen.set(value, arr);
    for (let i = 0; i < value.length; i += 1) arr[i] = safeClone(value[i], seen);
    return arr;
  }
  const out = Object.create(null);
  seen.set(value, out);
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = safeClone(value[key], seen);
  }
  return out;
}

function stableStringify(value) {
  const seen = new WeakSet();
  const encode = (v) => {
    if (v === null) return 'null';
    const t = typeof v;
    if (t === 'string') return JSON.stringify(v);
    if (t === 'number') return Number.isFinite(v) ? String(v) : 'null';
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'bigint') return JSON.stringify(String(v));
    if (t === 'undefined' || t === 'function' || t === 'symbol') return 'null';
    if (seen.has(v)) return '"[Circular]"';
    seen.add(v);
    if (Array.isArray(v)) return '[' + v.map(encode).join(',') + ']';
    const keys = Object.keys(v).filter((k) => !DANGEROUS_KEYS.has(k)).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + encode(v[k])).join(',') + '}';
  };
  return encode(value);
}

function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : stableStringify(value)).digest('hex');
}

function hmacSha256Hex(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest('hex');
}

function timingSafeEqualString(a, b) {
  const aa = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function normalizePath(path) {
  if (Array.isArray(path)) return path.map(String).join('.');
  return String(path || '').trim();
}

function pathTokens(path) {
  const normalized = normalizePath(path).replace(/\[(\d+)\]/g, '.$1');
  if (!normalized) return [];
  const tokens = normalized.split('.').map((p) => p.trim()).filter(Boolean);
  for (const token of tokens) {
    if (DANGEROUS_KEYS.has(token)) throw new Error(`Unsafe config path token: ${token}`);
  }
  return tokens;
}

function getAt(root, path, fallback = undefined) {
  const tokens = pathTokens(path);
  let cur = root;
  for (const token of tokens) {
    if (cur == null || typeof cur !== 'object') return fallback;
    cur = cur[token];
  }
  return cur === undefined ? fallback : cur;
}

function setAt(root, path, value) {
  const tokens = pathTokens(path);
  if (!tokens.length) throw new Error('Config path is required');
  let cur = root;
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const key = tokens[i];
    if (!isPlainObject(cur[key]) && !Array.isArray(cur[key])) cur[key] = Object.create(null);
    cur = cur[key];
  }
  cur[tokens[tokens.length - 1]] = value;
  return root;
}

function deleteAt(root, path) {
  const tokens = pathTokens(path);
  if (!tokens.length) return root;
  let cur = root;
  for (let i = 0; i < tokens.length - 1; i += 1) {
    cur = cur?.[tokens[i]];
    if (cur == null || typeof cur !== 'object') return root;
  }
  delete cur[tokens[tokens.length - 1]];
  return root;
}

function deepMerge(target, source) {
  if (!isPlainObject(source) && !Array.isArray(source)) return target;
  const keys = Object.keys(source);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const sv = source[key];
    if (isPlainObject(sv)) {
      if (!isPlainObject(target[key])) target[key] = Object.create(null);
      deepMerge(target[key], sv);
    } else if (Array.isArray(sv)) {
      target[key] = sv.map((item) => safeClone(item));
    } else {
      target[key] = safeClone(sv);
    }
  }
  return target;
}

function flattenObject(value, prefix = '', out = []) {
  if (!isPlainObject(value)) return out;
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const child = value[key];
    if (isPlainObject(child)) flattenObject(child, path, out);
    else out.push({ path, value: child });
  }
  return out;
}

function globToRegExp(glob) {
  const src = String(glob || '')
    .split('**').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]*')).join('.*');
  return new RegExp(`^${src}$`);
}

function matchesAny(path, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return false;
  return patterns.some((pattern) => {
    if (typeof pattern !== 'string') return false;
    if (pattern === path) return true;
    if (pattern.includes('*')) return globToRegExp(pattern).test(path);
    return path === pattern || path.startsWith(pattern + '.');
  });
}

function createMetrics() {
  const counters = Object.create(null);
  const gauges = Object.create(null);
  const histograms = Object.create(null);
  return {
    inc(name, labels = {}, value = 1) {
      const key = metricKey(name, labels);
      counters[key] = (counters[key] || 0) + value;
    },
    gauge(name, labels = {}, value = 0) {
      const key = metricKey(name, labels);
      gauges[key] = value;
    },
    observe(name, labels = {}, value = 0) {
      const key = metricKey(name, labels);
      const h = histograms[key] || { count: 0, sum: 0, min: Infinity, max: -Infinity };
      h.count += 1;
      h.sum += value;
      h.min = Math.min(h.min, value);
      h.max = Math.max(h.max, value);
      histograms[key] = h;
    },
    snapshot() {
      return { counters: { ...counters }, gauges: { ...gauges }, histograms: safeClone(histograms) };
    },
    prometheus(prefix = 'rawnode_config') {
      const lines = [];
      for (const [key, value] of Object.entries(counters)) lines.push(`${prefix}_${key} ${value}`);
      for (const [key, value] of Object.entries(gauges)) lines.push(`${prefix}_${key} ${value}`);
      for (const [key, h] of Object.entries(histograms)) {
        lines.push(`${prefix}_${key}_count ${h.count}`);
        lines.push(`${prefix}_${key}_sum ${h.sum}`);
        lines.push(`${prefix}_${key}_min ${Number.isFinite(h.min) ? h.min : 0}`);
        lines.push(`${prefix}_${key}_max ${Number.isFinite(h.max) ? h.max : 0}`);
      }
      return lines.join('\n') + '\n';
    },
  };
}

function metricKey(name, labels = {}) {
  const labelKeys = Object.keys(labels).sort();
  if (!labelKeys.length) return String(name).replace(/[^a-zA-Z0-9_]/g, '_');
  const suffix = labelKeys.map((k) => `${k}_${String(labels[k]).replace(/[^a-zA-Z0-9_]/g, '_')}`).join('_');
  return `${String(name).replace(/[^a-zA-Z0-9_]/g, '_')}_${suffix}`;
}

function redactByPath(value, path = '', options = {}) {
  const redactPaths = Array.isArray(options.redactPaths) ? options.redactPaths : [];
  const should = SECRET_KEY_RE.test(path) || SECRET_KEY_RE.test(path.split('.').at(-1) || '') || matchesAny(path, redactPaths);
  if (should) return '[redacted]';
  if (Array.isArray(value)) return value.map((v, i) => redactByPath(v, `${path}[${i}]`, options));
  if (isPlainObject(value)) {
    const out = Object.create(null);
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      const nextPath = path ? `${path}.${key}` : key;
      out[key] = redactByPath(value[key], nextPath, options);
    }
    return out;
  }
  return value;
}

function diffPaths(a, b, prefix = '', out = [], limit = 4096) {
  if (out.length >= limit) return out;
  if (Object.is(a, b)) return out;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    out.push(prefix || '$');
    return out;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const next = prefix ? `${prefix}.${key}` : key;
    diffPaths(a[key], b[key], next, out, limit);
    if (out.length >= limit) break;
  }
  return out;
}

function normalizeEnterpriseOptions(service, opts = {}) {
  const base = service?.options?.enterprise || service?._enterprise?.controlOptions || {};
  const merged = deepMerge(deepMerge(Object.create(null), base), opts || {});
  merged.historyLimit = Number.isFinite(Number(merged.historyLimit)) ? Number(merged.historyLimit) : DEFAULT_HISTORY_LIMIT;
  merged.auditLimit = Number.isFinite(Number(merged.auditLimit)) ? Number(merged.auditLimit) : DEFAULT_AUDIT_LIMIT;
  merged.env = merged.env || service?.options?.env || process.env.APP_ENV || process.env.NODE_ENV || 'development';
  merged.production = merged.production ?? (merged.env === 'production');
  merged.redactPaths = Array.isArray(merged.redactPaths)
    ? merged.redactPaths
    : (Array.isArray(service?.options?.redactPaths) ? service.options.redactPaths : []);
  merged.mutation = {
    allow: ['features.**', 'feature.**', 'runtime.**'],
    deny: ['app.key', 'app.debug', 'database.password', 'db.password', 'secrets.**'],
    ...(isPlainObject(merged.mutation) ? merged.mutation : {}),
  };
  merged.patch = {
    requireSignature: merged.production === true,
    requireNonce: true,
    nonceTtlMs: DEFAULT_NONCE_TTL_MS,
    clockSkewMs: DEFAULT_SIGNATURE_SKEW_MS,
    hmacKey: process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_KEY || '',
    publicKey: process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY || '',
    allowUnsignedLocal: merged.production !== true,
    ...(isPlainObject(merged.patch) ? merged.patch : {}),
  };
  return merged;
}

function createAuditRecord(type, payload, options = {}) {
  return Object.freeze({
    id: crypto.randomUUID ? crypto.randomUUID() : sha256(`${Date.now()}:${Math.random()}`),
    ts: nowIso(),
    type,
    ...redactByPath(payload, '', options),
  });
}

function recordAudit(service, type, payload = {}) {
  const state = service._enterprise;
  if (!state) return null;
  const options = normalizeEnterpriseOptions(service);
  const rec = createAuditRecord(type, payload, options);
  state.audit.push(rec);
  while (state.audit.length > options.auditLimit) state.audit.shift();
  try { service.emit('config:audit', rec); } catch {}
  return rec;
}

function normalizeSignature(signature) {
  if (!signature) return { alg: '', value: '' };
  if (typeof signature === 'object') {
    return { alg: String(signature.alg || signature.algorithm || '').toLowerCase(), value: String(signature.value || signature.signature || signature.sig || '') };
  }
  const raw = String(signature);
  const idx = raw.indexOf('=');
  if (idx > 0 && idx < 32) return { alg: raw.slice(0, idx).toLowerCase(), value: raw.slice(idx + 1) };
  return { alg: '', value: raw };
}

function canonicalPatchEnvelope(envelope) {
  const clean = safeClone(envelope || {});
  delete clean.signature;
  delete clean.sig;
  return stableStringify(clean);
}

export function signPatchEnvelope(envelope, options = {}) {
  const key = options.hmacKey || process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_KEY;
  if (!key) throw new Error('Missing HMAC key for config patch signing');
  const canonical = canonicalPatchEnvelope(envelope);
  return `hmac-sha256=${hmacSha256Hex(key, canonical)}`;
}

export function verifyPatchEnvelope(envelope, options = {}) {
  const o = { requireSignature: true, ...options };
  const sig = normalizeSignature(envelope?.signature || envelope?.sig);
  const canonical = canonicalPatchEnvelope(envelope);

  if (!sig.value) {
    if (o.requireSignature === true) return { ok: false, code: 'CONFIG_PATCH_UNSIGNED', message: 'Config patch signature is required' };
    return { ok: true, code: 'CONFIG_PATCH_UNSIGNED_ALLOWED', unsigned: true };
  }

  const alg = sig.alg || (o.hmacKey ? 'hmac-sha256' : (o.publicKey ? 'ed25519' : ''));

  if (alg === 'hmac-sha256' || alg === 'sha256' || alg === 'hmac') {
    const key = o.hmacKey || process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_KEY;
    if (!key) return { ok: false, code: 'CONFIG_PATCH_HMAC_KEY_MISSING', message: 'Missing HMAC verification key' };
    const expected = hmacSha256Hex(key, canonical);
    return timingSafeEqualString(sig.value, expected)
      ? { ok: true, alg: 'hmac-sha256' }
      : { ok: false, code: 'CONFIG_PATCH_BAD_SIGNATURE', message: 'Invalid config patch HMAC signature' };
  }

  if (alg === 'ed25519') {
    const publicKey = o.publicKey || process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY;
    if (!publicKey) return { ok: false, code: 'CONFIG_PATCH_PUBLIC_KEY_MISSING', message: 'Missing Ed25519 public key' };
    try {
      const ok = crypto.verify(null, Buffer.from(canonical), publicKey, Buffer.from(sig.value, 'base64'));
      return ok ? { ok: true, alg: 'ed25519' } : { ok: false, code: 'CONFIG_PATCH_BAD_SIGNATURE', message: 'Invalid config patch Ed25519 signature' };
    } catch (err) {
      return { ok: false, code: 'CONFIG_PATCH_VERIFY_ERROR', message: err.message };
    }
  }

  return { ok: false, code: 'CONFIG_PATCH_UNKNOWN_SIGNATURE_ALG', message: `Unsupported patch signature algorithm: ${alg || '(none)'}` };
}

function normalizePatchOps(envelope) {
  if (Array.isArray(envelope)) return envelope.map(normalizePatchOp);
  if (Array.isArray(envelope?.ops)) return envelope.ops.map(normalizePatchOp);
  if (envelope && typeof envelope === 'object' && envelope.op) return [normalizePatchOp(envelope)];
  if (envelope && typeof envelope === 'object' && envelope.value && !envelope.op) return [normalizePatchOp({ op: 'merge', value: envelope.value })];
  throw new Error('Invalid config patch envelope: expected ops[] or op');
}

function normalizePatchOp(op) {
  const normalized = {
    op: String(op.op || 'merge').toLowerCase(),
    path: op.path == null ? undefined : normalizePath(op.path),
    value: safeClone(op.value),
    scope: op.scope === 'session' ? 'session' : 'runtime',
  };
  if (!['set', 'merge', 'delete', 'del', 'remove'].includes(normalized.op)) {
    throw new Error(`Unsupported config patch op: ${normalized.op}`);
  }
  if ((normalized.op === 'set' || normalized.op === 'delete' || normalized.op === 'del' || normalized.op === 'remove') && !normalized.path) {
    throw new Error(`Config patch op '${normalized.op}' requires path`);
  }
  if (normalized.path) pathTokens(normalized.path);
  return normalized;
}

function validateMutationPath(path, options = {}) {
  const p = normalizePath(path);
  if (!p) return { ok: false, code: 'CONFIG_PATH_REQUIRED', message: 'Config path is required' };
  try { pathTokens(p); } catch (err) { return { ok: false, code: 'CONFIG_PATH_UNSAFE', message: err.message }; }
  const mutation = options.mutation || {};
  if (matchesAny(p, mutation.deny)) {
    return { ok: false, code: 'CONFIG_PATH_DENIED', message: `Runtime mutation denied for '${p}'` };
  }
  if (Array.isArray(mutation.allow) && mutation.allow.length > 0 && !matchesAny(p, mutation.allow)) {
    return { ok: false, code: 'CONFIG_PATH_NOT_ALLOWED', message: `Runtime mutation is not allowlisted for '${p}'` };
  }
  return { ok: true };
}

function applyOpsToCandidate(candidate, ops) {
  for (const op of ops) {
    if (op.op === 'set') setAt(candidate, op.path, op.value);
    else if (op.op === 'merge') deepMerge(candidate, op.value || {});
    else if (op.op === 'delete' || op.op === 'del' || op.op === 'remove') deleteAt(candidate, op.path);
  }
  return candidate;
}

function runProductionPolicy(snapshot, options = {}) {
  const errors = [];
  const env = options.env || 'development';
  const production = options.production === true || env === 'production';

  const add = (code, path, message) => errors.push({ code, path, message });

  if (production) {
    const debug = getAt(snapshot, 'app.debug', false);
    if (debug === true || debug === 'true') add('CONFIG_PROD_DEBUG_ENABLED', 'app.debug', 'app.debug must be false in production');

    const appKey = String(getAt(snapshot, 'app.key', getAt(snapshot, 'app.secret', '')) || '');
    if (!appKey || /default|secret|change[_-]?me|raw_secret_key/i.test(appKey) || appKey.length < 24) {
      add('CONFIG_PROD_APP_KEY_WEAK', 'app.key', 'Production app key is missing, default, or too short');
    }

    const sessionSecure = getAt(snapshot, 'session.cookieOptions.secure', getAt(snapshot, 'session.cookie.secure', undefined));
    if (!(sessionSecure === true || sessionSecure === 'true' || sessionSecure === 'auto')) {
      add('CONFIG_PROD_COOKIE_INSECURE', 'session.cookie.secure', 'Production session cookies should be secure or secure:auto');
    }

    const corsOrigins = getAt(snapshot, 'cors.allowedOrigins', getAt(snapshot, 'http.cors.origins', []));
    if (corsOrigins === '*' || (Array.isArray(corsOrigins) && corsOrigins.includes('*'))) {
      add('CONFIG_PROD_CORS_WILDCARD', 'cors.allowedOrigins', 'Wildcard CORS origins are not allowed in production');
    }

    const patchEnabled = getAt(snapshot, 'config.runtimeMutation.enabled', false);
    const signatureRequired = getAt(snapshot, 'config.runtimeMutation.requireSignature', true);
    if (patchEnabled === true && signatureRequired !== true) {
      add('CONFIG_PROD_UNSIGNED_PATCHES', 'config.runtimeMutation.requireSignature', 'Runtime mutation must require signatures in production');
    }
  }

  if (typeof options.policy === 'function') {
    try {
      const custom = options.policy(snapshot, options);
      if (custom && Array.isArray(custom.errors)) errors.push(...custom.errors);
    } catch (err) {
      add('CONFIG_POLICY_EXCEPTION', '', err.message);
    }
  }

  return { ok: errors.length === 0, errors };
}

function sweepNonces(nonces, now = Date.now()) {
  for (const [nonce, expiresAt] of nonces) {
    if (expiresAt <= now) nonces.delete(nonce);
  }
}

async function rememberNonce(service, nonce, options) {
  const n = String(nonce || '');
  if (!n) return { ok: false, code: 'CONFIG_PATCH_NONCE_REQUIRED', message: 'Config patch nonce is required' };
  const store = options.nonceStore;
  const ttlMs = Number(options.patch?.nonceTtlMs || DEFAULT_NONCE_TTL_MS);
  if (store && typeof store.get === 'function' && typeof store.set === 'function') {
    const key = `rawnode:config:patch:nonce:${n}`;
    const seen = await store.get(key);
    if (seen) return { ok: false, code: 'CONFIG_PATCH_REPLAY', message: 'Config patch nonce was already used' };
    await store.set(key, '1', ttlMs);
    return { ok: true };
  }
  const nonces = service._enterprise.nonces;
  const now = Date.now();
  sweepNonces(nonces, now);
  if (nonces.has(n)) return { ok: false, code: 'CONFIG_PATCH_REPLAY', message: 'Config patch nonce was already used' };
  nonces.set(n, now + ttlMs);
  return { ok: true };
}

function currentSnapshot(service) {
  if (service?.snapshotRef && typeof service.snapshotRef === 'object') return service.snapshotRef;
  if (service?._tree && typeof service._tree === 'object') return service._tree;
  if (typeof service?.snapshot === 'function') return service.snapshot();
  return Object.freeze({});
}

function publishRuntimeCandidate(service, candidate, meta = {}) {
  if (typeof service._publish === 'function') {
    service._publish(candidate, meta);
    return true;
  }
  if ('snapshotRef' in service) {
    service.snapshotRef = candidate;
    return true;
  }
  if ('_tree' in service) {
    service._tree = Object.freeze(candidate);
    return true;
  }
  return false;
}

function commitOpsToRuntime(service, ops, candidate, meta = {}) {
  const runtime = service.runtimeOverrides || service._runtime;
  if (isPlainObject(runtime)) {
    for (const op of ops) {
      if (op.op === 'set') setAt(runtime, op.path, op.value);
      else if (op.op === 'merge') deepMerge(runtime, op.value || {});
      else if (op.op === 'delete' || op.op === 'del' || op.op === 'remove') deleteAt(runtime, op.path);
    }
  }
  publishRuntimeCandidate(service, candidate, meta);
  return true;
}

function tenantOverlay(service, tenantId) {
  const id = String(tenantId || '').trim();
  if (!id) return {};
  return getAt(currentSnapshot(service), `tenants.${id}`, getAt(currentSnapshot(service), `tenant.${id}`, {})) || {};
}

function overlayGet(base, overlays, path, fallback) {
  for (let i = overlays.length - 1; i >= 0; i -= 1) {
    const v = getAt(overlays[i], path, undefined);
    if (v !== undefined) return v;
  }
  return getAt(base, path, fallback);
}

export function installEnterpriseControlPlane(service, options = {}) {
  if (!service || typeof service !== 'object') throw new TypeError('installEnterpriseControlPlane(service) requires a config service object');
  if (service.__enterpriseControlPlaneInstalled === true) return service;

  Object.defineProperty(service, '__enterpriseControlPlaneInstalled', { value: true, enumerable: false });

  const state = {
    version: 0,
    history: [],
    audit: [],
    nonces: new Map(),
    sourceStatus: new Map(),
    metrics: createMetrics(),
    lastCommit: null,
    lastError: null,
    createdAt: Date.now(),
    controlOptions: options || {},
  };

  Object.defineProperty(service, '_enterprise', { value: state, enumerable: false, configurable: true });

  const originalPublish = typeof service._publish === 'function' ? service._publish.bind(service) : null;
  if (originalPublish) {
    service._publish = function enterprisePublish(snapshot, meta = {}) {
      const before = currentSnapshot(this);
      const start = gPerformance.now();
      originalPublish(snapshot);
      const after = currentSnapshot(this);
      const durationMs = gPerformance.now() - start;
      const optionsNow = normalizeEnterpriseOptions(this, meta.enterprise || {});
      const hash = sha256(after);
      state.version += 1;
      const changedPaths = diffPaths(before, after, '', [], 4096);
      const commit = Object.freeze({
        version: state.version,
        hash,
        previousHash: before ? sha256(before) : null,
        changedPaths,
        changedPathCount: changedPaths.length,
        source: meta.source || meta.actor || 'config',
        actor: meta.actor || 'system',
        durationMs,
        committedAt: nowIso(),
      });
      state.lastCommit = commit;
      state.history.push({ ...commit, snapshot: safeClone(after) });
      while (state.history.length > optionsNow.historyLimit) state.history.shift();
      state.metrics.inc('commit_total', { status: 'success' });
      state.metrics.observe('commit_duration_ms', {}, durationMs);
      state.metrics.gauge('snapshot_version', {}, state.version);
      recordAudit(this, 'config.commit', commit);
      try { this.emit('config:commit', commit); } catch {}
      return undefined;
    };
  }

  const originalSet = typeof service.set === 'function' ? service.set.bind(service) : null;
  if (originalSet) {
    service.set = function governedSet(path, value, opts = {}) {
      const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || {});
      if (opts.__enterpriseVerified !== true) {
        const v = validateMutationPath(path, optionsNow);
        if (!v.ok) {
          state.metrics.inc('mutation_total', { status: 'rejected' });
          recordAudit(this, 'config.mutation.rejected', { path, reason: v.code, message: v.message, actor: opts.actor || 'runtime' });
          const err = new Error(v.message);
          err.code = v.code;
          if (this.options?.strict === true) throw err;
          return false;
        }
      }
      const prevAllow = this.options && Object.prototype.hasOwnProperty.call(this.options, 'allowSet') ? this.options.allowSet : undefined;
      if (opts.__enterpriseVerified === true && this.options) this.options.allowSet = true;
      try {
        const ok = originalSet(path, value, opts);
        state.metrics.inc('mutation_total', { status: ok ? 'accepted' : 'rejected' });
        recordAudit(this, ok ? 'config.mutation.accepted' : 'config.mutation.rejected', { path, value, actor: opts.actor || 'runtime' });
        return ok;
      } finally {
        if (opts.__enterpriseVerified === true && this.options) this.options.allowSet = prevAllow;
      }
    };
  }

  service.snapshotRefUnsafe = function snapshotRefUnsafe() {
    return currentSnapshot(this);
  };

  service.version = function version() {
    return state.version;
  };

  service.hash = function hash() {
    return sha256(currentSnapshot(this));
  };

  service.health = function health() {
    const snapshot = currentSnapshot(this);
    const policy = runProductionPolicy(snapshot, normalizeEnterpriseOptions(this));
    return {
      status: policy.ok ? 'ok' : 'degraded',
      loaded: this.loaded ?? this.ready ?? false,
      version: state.version,
      hash: sha256(snapshot),
      createdAt: new Date(state.createdAt).toISOString(),
      lastCommit: state.lastCommit,
      lastError: state.lastError,
      errors: typeof this.errors === 'function' ? this.errors() : (this.errorsList || []),
      policy,
      sources: Object.fromEntries(state.sourceStatus),
      metrics: state.metrics.snapshot(),
    };
  };

  service.audit = function audit(opts = {}) {
    const limit = Number.isFinite(Number(opts.limit)) ? Math.max(0, Number(opts.limit)) : state.audit.length;
    const list = limit ? state.audit.slice(-limit) : state.audit.slice();
    return opts.raw === true ? list : safeClone(list);
  };

  service.metrics = function metrics() {
    return state.metrics.snapshot();
  };

  service.metricsText = function metricsText(prefix = 'rawnode_config') {
    return state.metrics.prometheus(prefix);
  };

  service.markSource = function markSource(name, status = {}) {
    const entry = { name: String(name || 'unknown'), ...status, updatedAt: nowIso() };
    state.sourceStatus.set(entry.name, entry);
    return entry;
  };

  service.policyCheck = function policyCheck(snapshot = currentSnapshot(this), opts = {}) {
    return runProductionPolicy(snapshot, normalizeEnterpriseOptions(this, opts));
  };

  service.applyPatchEnvelope = async function applyPatchEnvelope(envelope, opts = {}) {
    const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || opts || {});
    const actor = envelope?.actor || opts.actor || 'unknown';
    const source = envelope?.source || opts.source || 'patch';
    const issuedAt = Number(envelope?.issuedAt || envelope?.iat || Date.now());
    const expiresAt = Number(envelope?.expiresAt || envelope?.exp || 0);
    const now = Date.now();

    try {
      if (expiresAt && expiresAt < now - Number(optionsNow.patch.clockSkewMs || 0)) {
        throw Object.assign(new Error('Config patch envelope expired'), { code: 'CONFIG_PATCH_EXPIRED' });
      }
      if (issuedAt && issuedAt > now + Number(optionsNow.patch.clockSkewMs || DEFAULT_SIGNATURE_SKEW_MS)) {
        throw Object.assign(new Error('Config patch issuedAt is in the future'), { code: 'CONFIG_PATCH_FUTURE' });
      }

      const requireSignature = optionsNow.patch.requireSignature === true && !(optionsNow.patch.allowUnsignedLocal === true && opts.local === true);
      const verified = verifyPatchEnvelope(envelope, { ...optionsNow.patch, requireSignature });
      if (!verified.ok) throw Object.assign(new Error(verified.message || 'Config patch verification failed'), { code: verified.code, verification: verified });

      if (optionsNow.patch.requireNonce !== false) {
        const nonceResult = await rememberNonce(this, envelope?.nonce || envelope?.id, optionsNow);
        if (!nonceResult.ok) throw Object.assign(new Error(nonceResult.message), { code: nonceResult.code });
      }

      if (envelope?.env && String(envelope.env) !== String(optionsNow.env)) {
        throw Object.assign(new Error(`Config patch env mismatch: expected ${optionsNow.env}, got ${envelope.env}`), { code: 'CONFIG_PATCH_ENV_MISMATCH' });
      }

      if (envelope?.baseVersion != null && Number(envelope.baseVersion) !== state.version) {
        throw Object.assign(new Error(`Config patch version mismatch: expected ${state.version}, got ${envelope.baseVersion}`), { code: 'CONFIG_PATCH_VERSION_MISMATCH' });
      }

      const ops = normalizePatchOps(envelope);
      for (const op of ops) {
        if (op.path) {
          const v = validateMutationPath(op.path, optionsNow);
          if (!v.ok) throw Object.assign(new Error(v.message), { code: v.code, path: op.path });
        }
        if (op.op === 'merge') {
          for (const item of flattenObject(op.value || {})) {
            const v = validateMutationPath(item.path, optionsNow);
            if (!v.ok) throw Object.assign(new Error(v.message), { code: v.code, path: item.path });
          }
        }
      }

      const before = currentSnapshot(this);
      const candidate = applyOpsToCandidate(safeClone(before), ops);
      const policy = runProductionPolicy(candidate, { ...optionsNow, policy: optionsNow.policy });
      if (!policy.ok && optionsNow.enforcePolicy !== false) {
        const err = new Error('Config patch rejected by enterprise policy');
        err.code = 'CONFIG_PATCH_POLICY_REJECTED';
        err.errors = policy.errors;
        throw err;
      }

      commitOpsToRuntime(this, ops, candidate, { source, actor, enterprise: optionsNow });
      const after = currentSnapshot(this);
      const changedPaths = diffPaths(before, after, '', [], 4096);
      const result = { ok: true, version: state.version, hash: sha256(after), changedPaths, actor, source, verification: verified };
      state.metrics.inc('patch_total', { status: 'accepted' });
      recordAudit(this, 'config.patch.accepted', { ...result, ops });
      try { this.emit('config:patch:accepted', result); } catch {}
      return result;
    } catch (err) {
      state.lastError = { message: err.message, code: err.code || 'CONFIG_PATCH_ERROR', at: nowIso() };
      state.metrics.inc('patch_total', { status: 'rejected' });
      recordAudit(this, 'config.patch.rejected', { actor, source, error: state.lastError, envelope });
      try { this.emit('config:patch:rejected', { error: err, envelope }); } catch {}
      if (opts.throw !== false) throw err;
      return { ok: false, error: state.lastError };
    }
  };

  service.rollback = async function rollback(version, opts = {}) {
    const target = state.history.find((item) => Number(item.version) === Number(version));
    if (!target) {
      const err = new Error(`Config version not found for rollback: ${version}`);
      err.code = 'CONFIG_ROLLBACK_VERSION_NOT_FOUND';
      throw err;
    }
    const before = currentSnapshot(this);
    publishRuntimeCandidate(this, safeClone(target.snapshot), { source: 'rollback', actor: opts.actor || 'system' });
    const after = currentSnapshot(this);
    const result = { ok: true, rolledBackTo: target.version, version: state.version, hash: sha256(after), changedPaths: diffPaths(before, after) };
    state.metrics.inc('rollback_total', { status: 'success' });
    recordAudit(this, 'config.rollback', { ...result, actor: opts.actor || 'system' });
    return result;
  };

  service.withRequestConfig = function withRequestConfig(overlays, fn) {
    if (typeof fn !== 'function') throw new TypeError('withRequestConfig(overlays, fn) requires fn');
    const normalized = Array.isArray(overlays) ? overlays : [overlays || {}];
    return REQUEST_CONTEXT.run({ overlays: normalized.map(safeClone) }, fn);
  };

  service.getEffective = function getEffective(path, fallback, ctx = {}) {
    const overlays = [];
    const requestStore = REQUEST_CONTEXT.getStore();
    if (requestStore?.overlays) overlays.push(...requestStore.overlays);
    if (ctx.tenantId) overlays.push(tenantOverlay(this, ctx.tenantId));
    if (ctx.overlay) overlays.push(ctx.overlay);
    return overlayGet(currentSnapshot(this), overlays, path, fallback);
  };

  service.forTenant = function forTenant(tenantId) {
    const svc = this;
    const overlay = tenantOverlay(svc, tenantId);
    return {
      tenantId: String(tenantId || ''),
      get(path, fallback) { return overlayGet(currentSnapshot(svc), [overlay], path, fallback); },
      has(path) { return overlayGet(currentSnapshot(svc), [overlay], path, undefined) !== undefined; },
      snapshot() { return deepMerge(safeClone(currentSnapshot(svc)), overlay); },
      config(path, fallback) { return this.get(path, fallback); },
    };
  };

  service.forRequest = function forRequest(req) {
    const tenantId = req?.tenant?.id || req?.tenantId || req?.headers?.['x-tenant-id'] || req?.headers?.['x-rawnode-tenant'];
    return this.forTenant(tenantId || 'default');
  };

  service.secretRef = function secretRef(provider, key, meta = {}) {
    return Object.freeze({ __rawnodeSecretRef: true, provider: String(provider || 'env'), key: String(key || ''), ...safeClone(meta) });
  };

  service.resolveSecretRef = function resolveSecretRef(ref, resolver) {
    if (!ref || ref.__rawnodeSecretRef !== true) return ref;
    recordAudit(this, 'config.secret.resolve', { provider: ref.provider, key: ref.key });
    if (typeof resolver === 'function') return resolver(ref);
    if (ref.provider === 'env') return process.env[ref.key];
    throw new Error(`No secret resolver registered for provider: ${ref.provider}`);
  };

  recordAudit(service, 'config.enterprise.installed', { version: state.version });
  return service;
}

export default installEnterpriseControlPlane;


