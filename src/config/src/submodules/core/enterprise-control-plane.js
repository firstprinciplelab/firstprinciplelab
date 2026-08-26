'use strict';

import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const DEFAULT_HISTORY_LIMIT = 32;
const DEFAULT_AUDIT_LIMIT = 2048;
const DEFAULT_HISTORY_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_AUDIT_MAX_BYTES = 16 * 1024 * 1024;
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

function epochMilliseconds(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string' && !/^[-+]?\d+(?:\.\d+)?$/.test(value.trim())) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  // JWT-style seconds remain accepted for compatibility, while v2 envelopes
  // use explicit millisecond timestamps.
  return Math.abs(number) < 1_000_000_000_000 ? Math.trunc(number * 1000) : Math.trunc(number);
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
    } else if (sv && typeof sv === 'object') {
      // Preserve configured service objects (key rings, nonce stores, audit
      // sinks, transports). Cloning them into plain objects would discard
      // prototype methods and silently disable enterprise integrations.
      target[key] = sv;
    } else {
      target[key] = sv;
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
  const configuredAtInstall = service?._enterprise?.controlOptions || {};
  const configuredAtBoot = service?.options?.enterprise || {};
  const base = deepMerge(deepMerge(Object.create(null), configuredAtInstall), configuredAtBoot);
  const merged = deepMerge(base, opts || {});
  merged.historyLimit = Number.isFinite(Number(merged.historyLimit)) ? Math.max(0, Number(merged.historyLimit)) : DEFAULT_HISTORY_LIMIT;
  merged.auditLimit = Number.isFinite(Number(merged.auditLimit)) ? Math.max(0, Number(merged.auditLimit)) : DEFAULT_AUDIT_LIMIT;
  merged.historyMaxBytes = Number.isFinite(Number(merged.historyMaxBytes)) ? Math.max(0, Number(merged.historyMaxBytes)) : DEFAULT_HISTORY_MAX_BYTES;
  merged.auditMaxBytes = Number.isFinite(Number(merged.auditMaxBytes)) ? Math.max(0, Number(merged.auditMaxBytes)) : DEFAULT_AUDIT_MAX_BYTES;
  merged.env = merged.env || service?.options?.env || process.env.APP_ENV || process.env.NODE_ENV || 'development';
  merged.production = merged.production ?? (merged.env === 'production');
  merged.tenantResolver = typeof merged.tenantResolver === 'function'
    ? merged.tenantResolver
    : (typeof service?.options?.tenantResolver === 'function' ? service.options.tenantResolver : null);
  merged.requireTrustedTenantResolver = merged.requireTrustedTenantResolver
    ?? service?.options?.compatibility?.requireTrustedTenantResolver
    ?? merged.production;
  merged.redactPaths = Array.isArray(merged.redactPaths)
    ? merged.redactPaths
    : (Array.isArray(service?.options?.redactPaths) ? service.options.redactPaths : []);
  if (typeof merged.tenantResolver !== 'function' && typeof service?.options?.tenantResolver === 'function') merged.tenantResolver = service.options.tenantResolver;
  if (!merged.auditSink && service?.options?.auditSink) merged.auditSink = service.options.auditSink;
  if (!merged.nonceStore && service?.options?.nonceStore) merged.nonceStore = service.options.nonceStore;
  merged.enforceMutationPolicy = merged.enforceMutationPolicy ?? merged.production;
  // Compatibility mode retains the pre-enterprise contract: once allowSet is
  // enabled, any safe path may be changed. Production receives conservative
  // defaults, while callers can always provide an explicit policy.
  const mutationDefaults = merged.production === true
    ? {
        allow: ['features.**', 'feature.**', 'runtime.**'],
        deny: ['app.key', 'app.debug', 'database.password', 'db.password', 'secrets.**'],
      }
    : { allow: [], deny: [] };
  merged.mutation = {
    ...mutationDefaults,
    ...(isPlainObject(merged.mutation) ? merged.mutation : {}),
  };
  merged.patch = {
    schemaVersion: 2,
    requireSignature: merged.production === true,
    requireNonce: true,
    requireBaseHash: merged.production === true,
    requireSequence: false,
    nonceTtlMs: DEFAULT_NONCE_TTL_MS,
    clockSkewMs: DEFAULT_SIGNATURE_SKEW_MS,
    hmacKey: process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_KEY || '',
    publicKey: process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY || '',
    application: process.env.RAWNODE_APP_NAME || process.env.APP_NAME || '',
    allowUnsignedLocal: merged.production !== true,
    ...(isPlainObject(merged.patch) ? merged.patch : {}),
  };
  return merged;
}

function createAuditRecord(type, payload, options = {}, previousHash = null) {
  const safePayload = redactByPath(payload, '', options);
  const subjectPreviousHash = safePayload && typeof safePayload === 'object' ? safePayload.previousHash : undefined;
  if (safePayload && typeof safePayload === 'object') delete safePayload.previousHash;
  const body = {
    id: crypto.randomUUID ? crypto.randomUUID() : sha256(`${Date.now()}:${Math.random()}`),
    ts: nowIso(),
    type,
    ...safePayload,
    ...(subjectPreviousHash === undefined ? {} : { subjectPreviousHash }),
    previousHash,
  };
  return Object.freeze({ ...body, hash: sha256(body) });
}

function serializedBytes(value) {
  return Buffer.byteLength(stableStringify(value), 'utf8');
}

function trimByCountAndBytes(list, state, countKey, bytesKey, maxCount, maxBytes) {
  while (list.length > maxCount || (maxBytes > 0 && state[bytesKey] > maxBytes)) {
    const removed = list.shift();
    state[bytesKey] = Math.max(0, state[bytesKey] - Number(removed?.[countKey] || 0));
  }
}

function recordAudit(service, type, payload = {}) {
  const state = service._enterprise;
  if (!state) return null;
  const options = normalizeEnterpriseOptions(service);
  const rec = createAuditRecord(type, payload, options, state.lastAuditHash);
  const bytes = serializedBytes(rec);
  const stored = Object.freeze({ ...rec, __bytes: bytes });
  state.audit.push(stored);
  state.auditBytes += bytes;
  state.lastAuditHash = rec.hash;
  trimByCountAndBytes(state.audit, state, '__bytes', 'auditBytes', options.auditLimit, options.auditMaxBytes);
  try { service.emit('config:audit', rec); } catch {}
  const sink = options.auditSink;
  if (sink) {
    const append = typeof sink === 'function' ? sink : (typeof sink.append === 'function' ? sink.append.bind(sink) : (typeof sink.write === 'function' ? sink.write.bind(sink) : null));
    if (append) void Promise.resolve().then(() => append(rec)).catch((error) => {
      state.lastError = { code: error?.code || 'CONFIG_AUDIT_SINK_ERROR', message: error?.message || String(error), at: nowIso() };
      try { service.emit('config:audit:error', error); } catch {}
    });
  }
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
  if (options.keyRing && typeof options.keyRing.sign === 'function') {
    return options.keyRing.sign(envelope, { kid: options.kid || envelope?.kid });
  }
  const key = options.hmacKey || process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY || process.env.RAWNODE_CONFIG_PATCH_KEY;
  if (!key) throw new Error('Missing HMAC key for config patch signing');
  const canonical = canonicalPatchEnvelope(envelope);
  return `hmac-sha256=${hmacSha256Hex(key, canonical)}`;
}

export function verifyPatchEnvelope(envelope, options = {}) {
  const o = { requireSignature: true, ...options };
  if (o.keyRing && typeof o.keyRing.verify === 'function') {
    return o.keyRing.verify(envelope, { required: o.requireSignature === true });
  }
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
  if (Array.isArray(envelope?.operations)) return envelope.operations.map(normalizePatchOp);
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
  if (store && typeof store.claim === 'function') {
    const claimed = await store.claim(n, ttlMs);
    return claimed
      ? { ok: true }
      : { ok: false, code: 'CONFIG_PATCH_REPLAY', message: 'Config patch nonce was already used' };
  }
  // Compatibility adapter for older stores. This shape is safe only for a
  // single process; production profiles should supply an atomic claim() store.
  if (store && typeof store.get === 'function' && typeof store.set === 'function') {
    if (options.production === true) {
      return { ok: false, code: 'CONFIG_PATCH_NONCE_STORE_NON_ATOMIC', message: 'Production nonce stores must implement atomic claim(nonce, ttlMs)' };
    }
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
  const stagedRuntime = isPlainObject(runtime) ? safeClone(runtime) : Object.create(null);
  for (const op of ops) {
    if (op.op === 'set') setAt(stagedRuntime, op.path, op.value);
    else if (op.op === 'merge') deepMerge(stagedRuntime, op.value || {});
    else if (op.op === 'delete' || op.op === 'del' || op.op === 'remove') deleteAt(stagedRuntime, op.path);
  }

  // Publish first. Only replace the runtime overlay after the candidate has
  // passed every validator, policy, hook, and snapshot publication boundary.
  const published = publishRuntimeCandidate(service, candidate, { ...meta, runtime: stagedRuntime });
  if (!published) return false;
  if ('runtimeOverrides' in service) service.runtimeOverrides = stagedRuntime;
  else if ('_runtime' in service) service._runtime = stagedRuntime;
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
    historyBytes: 0,
    audit: [],
    auditBytes: 0,
    lastAuditHash: null,
    lastSequence: null,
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
      const publishResult = originalPublish(snapshot, meta);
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
        reason: meta.reason || null,
        sequence: meta.sequence ?? null,
        durationMs,
        committedAt: nowIso(),
      });
      state.lastCommit = commit;
      const historyPayload = {
        ...commit,
        snapshot: safeClone(after),
        runtime: safeClone(meta.runtime || this.runtimeOverrides || this._runtime || {}),
      };
      const historyBytes = serializedBytes(historyPayload);
      state.history.push(Object.freeze({ ...historyPayload, __bytes: historyBytes }));
      state.historyBytes += historyBytes;
      trimByCountAndBytes(state.history, state, '__bytes', 'historyBytes', optionsNow.historyLimit, optionsNow.historyMaxBytes);
      state.metrics.inc('commit_total', { status: 'success' });
      state.metrics.observe('commit_duration_ms', {}, durationMs);
      state.metrics.gauge('snapshot_version', {}, state.version);
      state.metrics.gauge('history_bytes', {}, state.historyBytes);
      state.metrics.gauge('audit_bytes', {}, state.auditBytes);
      recordAudit(this, 'config.commit', commit);
      try { this.emit('config:commit', commit); } catch {}
      return publishResult;
    };
  }

  const originalSet = typeof service.set === 'function' ? service.set.bind(service) : null;
  if (originalSet) {
    service.set = function governedSet(path, value, opts = {}) {
      const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || {});
      if (opts.__enterpriseVerified !== true && optionsNow.enforceMutationPolicy === true) {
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
      lifecycle: typeof this.lifecycle === 'function' ? this.lifecycle() : undefined,
      lastKnownGood: typeof this.lastKnownGood === 'function' ? this.lastKnownGood() : null,
      history: { entries: state.history.length, bytes: state.historyBytes },
      audit: { entries: state.audit.length, bytes: state.auditBytes, lastHash: state.lastAuditHash },
      patch: { lastSequence: state.lastSequence, keyStatus: this.patchKeyStatus?.() },
      metrics: state.metrics.snapshot(),
    };
  };

  service.audit = function audit(opts = {}) {
    const limit = Number.isFinite(Number(opts.limit)) ? Math.max(0, Number(opts.limit)) : state.audit.length;
    const list = limit ? state.audit.slice(-limit) : state.audit.slice();
    if (opts.raw === true) return list;
    return list.map((entry) => {
      const copy = safeClone(entry);
      delete copy.__bytes;
      return copy;
    });
  };

  service.history = function history(opts = {}) {
    const limit = Number.isFinite(Number(opts.limit)) ? Math.max(0, Number(opts.limit)) : state.history.length;
    const list = limit ? state.history.slice(-limit) : state.history.slice();
    return list.map((entry) => {
      const copy = safeClone(entry);
      delete copy.__bytes;
      if (opts.includeSnapshot !== true) delete copy.snapshot;
      return copy;
    });
  };

  const enterpriseMetricsSnapshot = function enterpriseMetricsSnapshot() {
    return state.metrics.snapshot();
  };
  service.metricsSnapshot = enterpriseMetricsSnapshot;
  if (service.metrics == null || typeof service.metrics === 'function') service.metrics = enterpriseMetricsSnapshot;
  else service.enterpriseMetrics = enterpriseMetricsSnapshot;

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

  service.signPatchEnvelope = function enterpriseSignPatchEnvelope(envelope, opts = {}) {
    const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || opts || {});
    return signPatchEnvelope(envelope, { ...optionsNow.patch, ...opts });
  };

  service.verifyPatchEnvelope = function enterpriseVerifyPatchEnvelope(envelope, opts = {}) {
    const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || opts || {});
    const requireSignature = opts.requireSignature ?? optionsNow.patch.requireSignature;
    return verifyPatchEnvelope(envelope, { ...optionsNow.patch, ...opts, requireSignature });
  };

  service.patchKeyStatus = function patchKeyStatus() {
    const optionsNow = normalizeEnterpriseOptions(this);
    return optionsNow.patch.keyRing?.snapshot?.() || {
      mode: optionsNow.patch.publicKey ? 'ed25519' : (optionsNow.patch.hmacKey ? 'hmac-sha256' : 'unconfigured'),
      requireSignature: optionsNow.patch.requireSignature === true,
    };
  };

  service.applyPatchEnvelope = async function applyPatchEnvelope(envelope, opts = {}) {
    const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || opts || {});
    const actor = envelope?.actor || opts.actor || 'unknown';
    const source = envelope?.source || opts.source || 'patch';
    const reason = envelope?.reason || opts.reason || null;
    const issuedAt = epochMilliseconds(envelope?.issuedAt ?? envelope?.iat, Date.now());
    const expiresAt = epochMilliseconds(envelope?.expiresAt ?? envelope?.exp, 0);
    const envelopeEnvironment = envelope?.environment ?? envelope?.env;
    const envelopeApplication = envelope?.application ?? envelope?.app;
    const sequence = envelope?.sequence == null ? null : Number(envelope.sequence);
    const now = Date.now();
    const dryRun = opts.dryRun === true;

    try {
      if (!envelope || typeof envelope !== 'object') {
        throw Object.assign(new TypeError('Config patch envelope must be an object'), { code: 'CONFIG_PATCH_ENVELOPE_INVALID' });
      }
      const schemaVersion = Number(envelope.schemaVersion || 1);
      if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > Number(optionsNow.patch.schemaVersion || 2)) {
        throw Object.assign(new Error(`Unsupported config patch envelope schema version: ${envelope.schemaVersion}`), { code: 'CONFIG_PATCH_SCHEMA_VERSION_UNSUPPORTED' });
      }
      if (expiresAt && expiresAt < now - Number(optionsNow.patch.clockSkewMs || 0)) {
        throw Object.assign(new Error('Config patch envelope expired'), { code: 'CONFIG_PATCH_EXPIRED' });
      }
      if (issuedAt && issuedAt > now + Number(optionsNow.patch.clockSkewMs || DEFAULT_SIGNATURE_SKEW_MS)) {
        throw Object.assign(new Error('Config patch issuedAt is in the future'), { code: 'CONFIG_PATCH_FUTURE' });
      }

      const requireSignature = optionsNow.patch.requireSignature === true && !(optionsNow.patch.allowUnsignedLocal === true && opts.local === true);
      const verified = verifyPatchEnvelope(envelope, { ...optionsNow.patch, requireSignature });
      if (!verified.ok) throw Object.assign(new Error(verified.message || 'Config patch verification failed'), { code: verified.code, verification: verified });

      const nonce = envelope?.nonce || envelope?.id;
      if (optionsNow.patch.requireNonce !== false && !nonce) {
        throw Object.assign(new Error('Config patch nonce is required'), { code: 'CONFIG_PATCH_NONCE_REQUIRED' });
      }
      if (!dryRun && optionsNow.patch.requireNonce !== false) {
        const nonceResult = await rememberNonce(this, nonce, optionsNow);
        if (!nonceResult.ok) throw Object.assign(new Error(nonceResult.message), { code: nonceResult.code });
      }

      if (envelopeEnvironment != null && String(envelopeEnvironment) !== String(optionsNow.env)) {
        throw Object.assign(new Error(`Config patch environment mismatch: expected ${optionsNow.env}, got ${envelopeEnvironment}`), { code: 'CONFIG_PATCH_ENV_MISMATCH' });
      }
      const expectedApplication = optionsNow.patch.application || '';
      if (envelopeApplication != null && expectedApplication && String(envelopeApplication) !== String(expectedApplication)) {
        throw Object.assign(new Error(`Config patch application mismatch: expected ${expectedApplication}, got ${envelopeApplication}`), { code: 'CONFIG_PATCH_APPLICATION_MISMATCH' });
      }

      if (envelope?.baseVersion != null && Number(envelope.baseVersion) !== state.version) {
        throw Object.assign(new Error(`Config patch version mismatch: expected ${state.version}, got ${envelope.baseVersion}`), { code: 'CONFIG_PATCH_VERSION_MISMATCH' });
      }
      const currentHash = sha256(currentSnapshot(this));
      if (envelope?.baseHash != null && String(envelope.baseHash) !== currentHash) {
        throw Object.assign(new Error(`Config patch base hash mismatch: expected ${currentHash}, got ${envelope.baseHash}`), { code: 'CONFIG_PATCH_HASH_MISMATCH' });
      }
      if (optionsNow.patch.requireBaseHash === true && envelope?.baseHash == null) {
        throw Object.assign(new Error('Config patch baseHash is required by policy'), { code: 'CONFIG_PATCH_BASE_HASH_REQUIRED' });
      }
      if (optionsNow.patch.requireSequence === true && sequence == null) {
        throw Object.assign(new Error('Config patch sequence is required by policy'), { code: 'CONFIG_PATCH_SEQUENCE_REQUIRED' });
      }
      if (sequence != null) {
        if (!Number.isSafeInteger(sequence) || sequence < 0) {
          throw Object.assign(new Error('Config patch sequence must be a non-negative safe integer'), { code: 'CONFIG_PATCH_SEQUENCE_INVALID' });
        }
        if (state.lastSequence != null && sequence <= state.lastSequence) {
          throw Object.assign(new Error(`Config patch sequence ${sequence} is not newer than ${state.lastSequence}`), { code: 'CONFIG_PATCH_SEQUENCE_REPLAY' });
        }
      }

      const ops = normalizePatchOps(envelope);
      for (const op of ops) {
        if (op.path) {
          const validation = validateMutationPath(op.path, optionsNow);
          if (!validation.ok) throw Object.assign(new Error(validation.message), { code: validation.code, path: op.path });
        }
        if (op.op === 'merge') {
          for (const item of flattenObject(op.value || {})) {
            const validation = validateMutationPath(item.path, optionsNow);
            if (!validation.ok) throw Object.assign(new Error(validation.message), { code: validation.code, path: item.path });
          }
        }
      }

      const before = currentSnapshot(this);
      let candidate = applyOpsToCandidate(safeClone(before), ops);
      if (typeof this.validateCandidate === 'function') {
        const validation = await this.validateCandidate(candidate, { strict: true, source: 'patch' });
        if (!validation.ok) {
          const error = new Error('Config patch failed schema validation');
          error.code = 'CONFIG_PATCH_SCHEMA_REJECTED';
          error.errors = validation.errors;
          throw error;
        }
        candidate = validation.normalized || candidate;
      }
      const policy = runProductionPolicy(candidate, { ...optionsNow, policy: optionsNow.policy });
      if (!policy.ok && optionsNow.enforcePolicy !== false) {
        const error = new Error('Config patch rejected by enterprise policy');
        error.code = 'CONFIG_PATCH_POLICY_REJECTED';
        error.errors = policy.errors;
        throw error;
      }

      const changedPaths = diffPaths(before, candidate, '', [], 4096);
      const preview = {
        ok: true,
        dryRun,
        version: dryRun ? state.version : state.version + 1,
        baseHash: currentHash,
        hash: sha256(candidate),
        changedPaths,
        actor,
        source,
        reason,
        sequence,
        verification: verified,
        policy,
      };
      if (dryRun) {
        state.metrics.inc('patch_dry_run_total', { status: 'accepted' });
        try { this.emit('config:patch:validated', preview); } catch {}
        return preview;
      }

      await this._runHook?.('beforePatchCommit', { envelope, candidate, ops, preview });
      const committed = commitOpsToRuntime(this, ops, candidate, { source, actor, reason, sequence, enterprise: optionsNow });
      if (!committed) throw Object.assign(new Error('Config service could not publish the patch candidate'), { code: 'CONFIG_PATCH_PUBLISH_FAILED' });
      if (sequence != null) state.lastSequence = sequence;
      const after = currentSnapshot(this);
      const result = { ...preview, dryRun: false, version: state.version, hash: sha256(after) };
      state.metrics.inc('patch_total', { status: 'accepted' });
      recordAudit(this, 'config.patch.accepted', { ...result, ops });
      await this._runHook?.('afterPatchCommit', { envelope, result, ops });
      try { this.emit('config:patch:accepted', result); } catch {}
      return result;
    } catch (error) {
      state.lastError = { message: error.message, code: error.code || 'CONFIG_PATCH_ERROR', at: nowIso() };
      state.metrics.inc(dryRun ? 'patch_dry_run_total' : 'patch_total', { status: 'rejected' });
      recordAudit(this, dryRun ? 'config.patch.validation_rejected' : 'config.patch.rejected', { actor, source, error: state.lastError, envelope });
      try { this.emit(dryRun ? 'config:patch:validation-rejected' : 'config:patch:rejected', { error, envelope }); } catch {}
      if (opts.throw !== false) throw error;
      return { ok: false, dryRun, error: state.lastError };
    }
  };

  service.rollback = async function rollback(version, opts = {}) {
    const target = state.history.find((item) => Number(item.version) === Number(version));
    if (!target) {
      const error = new Error(`Config version not found for rollback: ${version}`);
      error.code = 'CONFIG_ROLLBACK_VERSION_NOT_FOUND';
      throw error;
    }
    if (target.hash !== sha256(target.snapshot)) {
      const error = new Error(`Config rollback snapshot hash mismatch for version ${version}`);
      error.code = 'CONFIG_ROLLBACK_HASH_MISMATCH';
      throw error;
    }
    const validation = typeof this.validateCandidate === 'function'
      ? await this.validateCandidate(target.snapshot, { strict: true, source: 'rollback' })
      : { ok: true, normalized: safeClone(target.snapshot), errors: [] };
    if (!validation.ok) {
      const error = new Error('Rollback target failed current schema validation');
      error.code = 'CONFIG_ROLLBACK_SCHEMA_REJECTED';
      error.errors = validation.errors;
      throw error;
    }
    const candidate = validation.normalized || safeClone(target.snapshot);
    const optionsNow = normalizeEnterpriseOptions(this, opts.enterprise || opts || {});
    const policy = runProductionPolicy(candidate, optionsNow);
    if (!policy.ok && optionsNow.enforcePolicy !== false) {
      const error = new Error('Rollback target rejected by current enterprise policy');
      error.code = 'CONFIG_ROLLBACK_POLICY_REJECTED';
      error.errors = policy.errors;
      throw error;
    }
    const before = currentSnapshot(this);
    const preview = {
      ok: true,
      dryRun: opts.dryRun === true,
      rolledBackTo: target.version,
      sourceVersion: state.version,
      hash: sha256(candidate),
      changedPaths: diffPaths(before, candidate),
      policy,
    };
    if (opts.dryRun === true) return preview;

    if ('runtimeOverrides' in this) this.runtimeOverrides = safeClone(target.runtime || {});
    else if ('_runtime' in this) this._runtime = safeClone(target.runtime || {});
    publishRuntimeCandidate(this, candidate, { source: 'rollback', actor: opts.actor || 'system', reason: opts.reason || `rollback-to-${target.version}` });
    const after = currentSnapshot(this);
    const result = { ...preview, dryRun: false, version: state.version, hash: sha256(after) };
    state.metrics.inc('rollback_total', { status: 'success' });
    recordAudit(this, 'config.rollback', { ...result, actor: opts.actor || 'system' });
    try { this.emit('config:rollback', result); } catch {}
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
    const optionsNow = normalizeEnterpriseOptions(this);
    let tenantId;
    if (typeof optionsNow.tenantResolver === 'function') {
      tenantId = optionsNow.tenantResolver(req, { service: this });
      if (tenantId && typeof tenantId.then === 'function') {
        throw Object.assign(new Error('Async tenant resolvers must be used with forRequestAsync(req)'), { code: 'CONFIG_TENANT_RESOLVER_ASYNC' });
      }
    } else if (optionsNow.production === true || this.options?.compatibility?.requireTrustedTenantResolver === true) {
      throw Object.assign(new Error('A trusted tenant resolver is required in production'), { code: 'CONFIG_TENANT_RESOLVER_REQUIRED' });
    } else {
      tenantId = req?.tenant?.id || req?.tenantId || req?.headers?.['x-tenant-id'] || req?.headers?.['x-rawnode-tenant'];
    }
    if (tenantId && typeof tenantId === 'object') tenantId = tenantId.id || tenantId.tenantId;
    return this.forTenant(tenantId || 'default');
  };

  service.forRequestAsync = async function forRequestAsync(req) {
    const optionsNow = normalizeEnterpriseOptions(this);
    let tenantId;
    if (typeof optionsNow.tenantResolver === 'function') tenantId = await optionsNow.tenantResolver(req, { service: this });
    else if (optionsNow.production === true || this.options?.compatibility?.requireTrustedTenantResolver === true) {
      throw Object.assign(new Error('A trusted tenant resolver is required in production'), { code: 'CONFIG_TENANT_RESOLVER_REQUIRED' });
    } else tenantId = req?.tenant?.id || req?.tenantId || req?.headers?.['x-tenant-id'] || req?.headers?.['x-rawnode-tenant'];
    if (tenantId && typeof tenantId === 'object') tenantId = tenantId.id || tenantId.tenantId;
    return this.forTenant(tenantId || 'default');
  };

  service.secretRef = function secretRef(provider, key, meta = {}) {
    if (this.secretManager?.ref) return this.secretManager.ref(provider, key, meta);
    if (this._enterpriseRuntime?.kernel?.secrets?.ref) return this._enterpriseRuntime.kernel.secrets.ref(provider, key, meta);
    return Object.freeze({ __rawnodeSecretRef: true, provider: String(provider || 'env'), key: String(key || ''), ...safeClone(meta) });
  };

  service.resolveSecretRef = function resolveSecretRef(ref, resolverOrContext = {}) {
    if (!ref || ref.__rawnodeSecretRef !== true) return ref;
    recordAudit(this, 'config.secret.resolve', { provider: ref.provider, key: ref.key });
    if (typeof resolverOrContext === 'function') return resolverOrContext(ref);
    if (this.secretManager?.resolve) return this.secretManager.resolve(ref, resolverOrContext);
    if (this._enterpriseRuntime?.kernel?.secrets?.resolve) return this._enterpriseRuntime.kernel.secrets.resolve(ref, resolverOrContext);
    if (ref.provider === 'env') return process.env[ref.key];
    throw Object.assign(new Error(`No secret resolver registered for provider: ${ref.provider}`), { code: 'CONFIG_SECRET_PROVIDER_MISSING' });
  };

  recordAudit(service, 'config.enterprise.installed', { version: state.version });
  return service;
}

export default installEnterpriseControlPlane;


