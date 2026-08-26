'use strict';

// src/foundation/providers/ConfigServiceProvider.js
// RawNode enterprise configuration provider.
//
// Compatibility guarantees:
// - `config` remains available before every downstream provider registers.
// - app._configReal continues hydrating Application's existing config proxy.
// - app.resolve('config') returns the callable RawNode config facade.
// - globalThis.config(key, fallback) keeps the historical direct-get behavior.
// - config/ and app/config/ remain the default source directories, in that order.
// - missing config directories remain a no-op in compatibility mode.
// - development watches configuration by default; production does not.
//
// Additive enterprise capabilities:
// - single-flight register/boot/reload/teardown lifecycle
// - deterministic and root-confined config source discovery
// - compatibility, strict, and production profile wiring
// - verified compiled-snapshot boot mode with optional HMAC enforcement
// - schema, secret-provider, plugin, hook, and trusted-tenant integration
// - health, readiness, liveness, diagnostics, metrics, and Prometheus bindings
// - redacted environment auditing and production-policy enforcement modes
// - distributed signed-patch rollout integration through an injected transport
// - request-scoped config views, console commands, event forwarding, and cleanup

import crypto from 'node:crypto';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { readFile, realpath, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import { ServiceProvider } from './ServiceProvider.js';
import * as RawConfig from '#config';
import { installConfigStudio } from '../../config/studio/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const DEFAULT_CONFIG_DIRS = Object.freeze(['config', 'app/config']);
const DEFAULT_REDACT_PATHS = Object.freeze([
  'secrets',
  '*.password',
  '*.secret',
  '*.token',
  '*.apiKey',
  '*.privateKey',
  '*.passphrase',
  '*.credentials',
]);
const SENSITIVE_KEY = /(?:password|passwd|pwd|secret|token|authorization|api[-_]?key|private[-_]?key|passphrase|credential|cookie|hmac|signature|certificate|\bkey\b)/i;
const SAFE_BINDING = /^[A-Za-z0-9_.:-]+$/;
const SUPPORTED_SNAPSHOT_EXTENSIONS = new Set(['.json', '.js', '.mjs', '.cjs']);
const SUPPORTED_SNAPSHOT_MANIFESTS = new Set(['rawnode-config-snapshot-manifest/v1']);
const SUPPORTED_CONFIG_PROFILES = new Set(['compat', 'v1', 'strict', 'production']);
const SUPPORTED_EXTERNAL_DIR_POLICIES = new Set(['warn', 'error']);
const CREDENTIAL_URI = /([a-z][a-z0-9+.-]*:\/\/)([^\s/:@]+):([^\s/@]+)@/gi;
const AUTHORIZATION_VALUE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const PRIVATE_KEY_BLOCK = /-----BEGIN(?: [A-Z0-9]+)? PRIVATE KEY-----[\s\S]*?-----END(?: [A-Z0-9]+)? PRIVATE KEY-----/g;
const SENSITIVE_PATH = /(?:^|\.)(?:password|passwd|pwd|secret|token|authorization|api[-_]?key|private[-_]?key|passphrase|credential|credentials|cookie|hmac|signature|certificate|connectionstring|dsn)(?:\.|$)/i;

export const CONFIG_PROVIDER_STATES = Object.freeze({
  IDLE: 'idle',
  REGISTERING: 'registering',
  REGISTERED: 'registered',
  BOOTING: 'booting',
  READY: 'ready',
  DEGRADED: 'degraded',
  FAILED: 'failed',
  RELOADING: 'reloading',
  CLOSING: 'closing',
  CLOSED: 'closed',
});

const REQUIRED_CONFIG_METHODS = Object.freeze([
  'boot',
  'get',
  'has',
  'snapshot',
  'toJSON',
  'close',
]);

const GLOBAL_HELPER_METHODS = Object.freeze([
  'get', 'require', 'required', 'has', 'keys', 'entries', 'select', 'pick',
  'getString', 'getNumber', 'getInteger', 'getBoolean', 'getArray',
  'getObject', 'getEnum', 'getDuration', 'getBytes', 'getURL',
  'snapshot', 'toJSON', 'explain', 'errors', 'warnings', 'validate',
  'reload', 'freeze', 'unfreeze', 'set', 'merge', 'unset', 'delete',
  'transaction', 'enterpriseTransaction', 'persist', 'subscribe',
  'subscribeEnterprise', 'namespace', 'view', 'withContext',
  'version', 'generation', 'hash', 'health', 'history', 'audit',
  'metrics', 'metricsText', 'policyCheck', 'signPatchEnvelope',
  'verifyPatchEnvelope', 'applyPatchEnvelope', 'rollback',
  'withRequestConfig', 'getEffective', 'forTenant', 'forRequest',
  'forRequestAsync', 'secretRef', 'resolveSecretRef', 'resolveSecret',
  'resolveSecrets', 'invalidateSecrets', 'secretStatus', 'defineSchema',
  'registerSchema', 'removeSchema', 'migrateSchema', 'schemaInfo',
  'generateTypes', 'publicSurface', 'lifecycle', 'lastKnownGood',
  'diagnostics', 'recoverLastKnownGood',
]);

export class ConfigProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'ConfigProviderError';
    this.code = options.code || 'CONFIG_PROVIDER_ERROR';
    this.phase = options.phase || 'provider';
    this.recoverable = options.recoverable === true;
    this.details = options.details === undefined ? undefined : redact(options.details);
  }

  toJSON() {
    return Object.freeze({
      name: this.name,
      code: this.code,
      phase: this.phase,
      message: this.message,
      recoverable: this.recoverable,
      details: this.details,
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Primitive utilities                                                        */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepMerge(base, ...overrides) {
  const output = isPlainObject(base) ? { ...base } : {};
  for (const override of overrides) {
    if (!isPlainObject(override)) continue;
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) continue;
      output[key] = isPlainObject(value) && isPlainObject(output[key])
        ? deepMerge(output[key], value)
        : Array.isArray(value)
          ? value.slice()
          : value;
    }
  }
  return output;
}

function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (!isPlainObject(value)) return value;
  const output = {};
  for (const [key, child] of Object.entries(value)) {
    if (child === undefined) continue;
    output[key] = compact(child);
  }
  return output;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function normalizeString(value, fallback = undefined) {
  if (value == null) return fallback;
  let output = String(value).trim();
  if (!output) return fallback;
  if (
    output.length >= 2
    && ((output.startsWith('"') && output.endsWith('"'))
      || (output.startsWith("'") && output.endsWith("'")))
  ) output = output.slice(1, -1).trim();
  return output || fallback;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = normalizeString(value);
  if (normalized === undefined) return fallback;
  const lower = normalized.toLowerCase();
  if (TRUE.has(lower)) return true;
  if (FALSE.has(lower)) return false;
  return fallback;
}

function optionalBool(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return parseBool(value, undefined);
}

function parseInteger(value, fallback, options = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const integer = Math.trunc(number);
  if (options.min !== undefined && integer < options.min) return fallback;
  if (options.max !== undefined && integer > options.max) return fallback;
  return integer;
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => normalizeString(item)).filter(Boolean);
  const normalized = normalizeString(value);
  if (normalized === undefined) return fallback.slice ? fallback.slice() : fallback;
  return normalized.split(',').map((item) => item.trim()).filter(Boolean);
}

function normalizeBinding(value, fallback) {
  const binding = normalizeString(value, fallback);
  if (!binding || !SAFE_BINDING.test(binding)) {
    throw new ConfigProviderError(`Invalid service binding name: ${String(value)}`, {
      code: 'CONFIG_PROVIDER_BINDING_INVALID',
      phase: 'configuration',
    });
  }
  return binding;
}

function env(name, fallback = undefined) {
  return normalizeString(process.env[name], fallback);
}

function envBool(name, fallback = undefined) {
  const value = env(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback = undefined, options = {}) {
  const value = env(name);
  return value === undefined ? fallback : parseInteger(value, fallback, options);
}

function envList(name, fallback = undefined) {
  const value = env(name);
  return value === undefined ? fallback : parseList(value, []);
}

function safeHas(app, key) {
  try {
    const container = app?.container || app;
    return !!(
      app?.bound?.(key)
      || app?.has?.(key)
      || container?.bound?.(key)
      || container?.has?.(key)
    );
  } catch {
    return false;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {
    // Optional and deferred services may not be available yet.
  }
  return fallback;
}

function bindValue(app, key, value, options = {}) {
  if (options.replace !== true && safeHas(app, key)) return false;
  const container = app?.container || app;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof container?.instance === 'function') container.instance(key, value);
  else if (typeof app?.singleton === 'function') app.singleton(key, () => value);
  else if (typeof container?.singleton === 'function') container.singleton(key, () => value);
  else throw new ConfigProviderError(`Application container cannot bind [${key}].`, {
    code: 'CONFIG_PROVIDER_CONTAINER_BIND_UNSUPPORTED',
    phase: 'register',
  });
  tagBinding(app, key, ...(options.tags || []));
  return true;
}

function bindSingleton(app, key, factory, options = {}) {
  if (options.replace !== true && safeHas(app, key)) return false;
  const container = app?.container || app;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof container?.singleton === 'function') container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory);
  else if (typeof container?.bind === 'function') container.bind(key, factory);
  else throw new ConfigProviderError(`Application container cannot bind [${key}].`, {
    code: 'CONFIG_PROVIDER_CONTAINER_BIND_UNSUPPORTED',
    phase: 'register',
  });
  tagBinding(app, key, ...(options.tags || []));
  return true;
}

function tagBinding(app, key, ...tags) {
  const target = app?.container || app;
  for (const tag of tags.flat().filter(Boolean)) {
    try {
      if (typeof app?.tag === 'function') app.tag(key, tag);
      else target?.tag?.(key, tag);
    } catch {
      // Tags are an integration convenience, never a boot dependency.
    }
  }
}

function resolveLogger(app) {
  return safeResolve(app, 'logger', app?.logger || console) || console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  return typeof events.dispatch === 'function' || typeof events.emit === 'function'
    ? events
    : null;
}

function dispatch(events, name, payload = {}) {
  if (!events) return false;
  try {
    const safe = redact(payload);
    if (typeof events.dispatch === 'function') events.dispatch(name, safe);
    else events.emit(name, safe);
    return true;
  } catch {
    return false;
  }
}

function log(logger, level, message, context = undefined) {
  const method = logger?.[level] || logger?.log || console.log;
  try {
    if (context === undefined) method.call(logger, message);
    else method.call(logger, message, redact(context));
  } catch {
    if (context === undefined) console.log(message);
    else console.log(message, redact(context));
  }
}

function sanitizeString(value) {
  return String(value)
    .replace(PRIVATE_KEY_BLOCK, '[redacted-private-key]')
    .replace(CREDENTIAL_URI, '$1[redacted]@')
    .replace(AUTHORIZATION_VALUE, '$1 [redacted]');
}

function isSensitiveConfigPath(value) {
  const normalized = normalizeString(value, '');
  return !!normalized && SENSITIVE_PATH.test(normalized.replace(/\[(?:"([^"]+)"|'([^']+)'|([^\]]+))\]/g, '.$1$2$3'));
}

function redactConfigValue(value, configPath = '') {
  if (isSensitiveConfigPath(configPath)) return '[redacted]';
  return redact(value);
}

function redact(value, depth = 0, seen = new WeakSet()) {
  if (depth > 12) return '[truncated]';
  if (typeof value === 'string') return sanitizeString(value);
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return String(value);
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);

  if (value instanceof Error) return safeError(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '[invalid-date]' : value.toISOString();
  if (value instanceof URL) return sanitizeString(value.toString());
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Map) return Object.fromEntries(
    Array.from(value.entries()).slice(0, 256).map(([key, child]) => [String(key), redact(child, depth + 1, seen)]),
  );
  if (value instanceof Set) return Array.from(value.values()).slice(0, 256).map((child) => redact(child, depth + 1, seen));
  if (Array.isArray(value)) return value.slice(0, 256).map((item) => redact(item, depth + 1, seen));

  const output = {};
  let count = 0;
  for (const [key, child] of Object.entries(value)) {
    if (++count > 1024) {
      output.__truncated = true;
      break;
    }
    output[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(child, depth + 1, seen);
  }
  return output;
}

function prometheusLabel(value) {
  return sanitizeString(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function prometheusPrefix(value) {
  let output = String(value || 'rawnode_config_provider').replace(/[^A-Za-z0-9_:]/g, '_');
  if (!/^[A-Za-z_:]/.test(output)) output = `_${output}`;
  return output || 'rawnode_config_provider';
}

function blockingEnvironmentWarnings(audit, settings = {}) {
  const ignored = new Set(parseList(
    settings.ignoreWarningCodes || ['CONFIG_PROVIDER_ENV_FILE_MISSING'],
    ['CONFIG_PROVIDER_ENV_FILE_MISSING'],
  ));
  return (audit?.diagnostics || []).filter((entry) => (
    String(entry?.level || '').toLowerCase() === 'warning'
    && !ignored.has(String(entry?.code || ''))
  ));
}

function safeError(error, options = {}) {
  if (!error) return null;
  const payload = typeof error.toJSON === 'function'
    ? error.toJSON()
    : {
        name: error.name || 'Error',
        message: error.message || String(error),
        code: error.code || null,
        phase: error.phase || error.stage || null,
        recoverable: error.recoverable === true,
        details: error.details,
      };
  if (options.includeStack === true && error.stack) payload.stack = error.stack;
  return redact(payload);
}

function stableStringify(value) {
  const seen = new WeakSet();
  const normalize = (input) => {
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) {
      throw new ConfigProviderError('Compiled snapshot contains a cycle.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_CYCLE',
        phase: 'snapshot',
      });
    }
    seen.add(input);
    if (Array.isArray(input)) return input.map(normalize);
    const output = {};
    for (const key of Object.keys(input).sort()) output[key] = normalize(input[key]);
    return output;
  };
  return JSON.stringify(normalize(value));
}

function timingSafeStringEqual(left, right) {
  const a = Buffer.from(String(left ?? ''));
  const b = Buffer.from(String(right ?? ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function publicPath(cwd, absolute) {
  return isPathInside(cwd, absolute)
    ? path.relative(cwd, absolute).split(path.sep).join('/') || '.'
    : absolute;
}

async function canonicalPotentialPath(target) {
  try {
    return await realpath(target);
  } catch {
    const parent = await realpath(path.dirname(target)).catch(() => path.dirname(target));
    return path.join(parent, path.basename(target));
  }
}

function withTimeout(work, timeoutMs, label) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);
  let timer;
  return Promise.race([
    Promise.resolve(work),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new ConfigProviderError(`${label} exceeded ${timeout}ms.`, {
        code: 'CONFIG_PROVIDER_TIMEOUT',
        phase: 'timeout',
        recoverable: true,
        details: { label, timeoutMs: timeout },
      })), timeout);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
}

function jsonOutput(io, value, options = {}) {
  const payload = options.redact === false ? value : redact(value);
  const text = `${JSON.stringify(payload, null, 2)}\n`;
  if (typeof io?.write === 'function') io.write(text);
  else if (typeof io?.stdout?.write === 'function') io.stdout.write(text);
  else if (typeof io?.log === 'function') io.log(text.trimEnd());
  else process.stdout.write(text);
  return value;
}

function configLoaded(config) {
  return config?._service?.loaded === true
    || config?.core?.loaded === true
    || config?.loaded === true
    || config?.lifecycle?.()?.state === 'ready'
    || config?.health?.()?.loaded === true;
}

function configVersion(config) {
  try { return typeof config?.version === 'function' ? config.version() : null; }
  catch { return null; }
}

function configHash(config) {
  try { return typeof config?.hash === 'function' ? config.hash() : null; }
  catch { return null; }
}

/* -------------------------------------------------------------------------- */
/* Provider settings                                                          */
/* -------------------------------------------------------------------------- */

async function discoverConfigDirectories(cwd, candidates, options = {}) {
  const diagnostics = [];
  const discovered = [];
  const seen = new Set();
  const rootReal = await realpath(cwd).catch(() => cwd);

  for (const raw of candidates) {
    const configured = normalizeString(raw);
    if (!configured) continue;
    const absolute = path.resolve(cwd, configured);
    if (seen.has(absolute)) continue;
    seen.add(absolute);

    try {
      const info = await stat(absolute);
      if (!info.isDirectory()) {
        diagnostics.push({
          level: 'warning',
          code: 'CONFIG_PROVIDER_SOURCE_NOT_DIRECTORY',
          path: publicPath(cwd, absolute),
        });
        continue;
      }

      const actual = await realpath(absolute).catch(() => absolute);
      if (!isPathInside(rootReal, actual) && options.allowExternal !== true) {
        const diagnostic = {
          level: options.externalPolicy === 'error' ? 'error' : 'warning',
          code: 'CONFIG_PROVIDER_SOURCE_OUTSIDE_ROOT',
          path: publicPath(cwd, absolute),
        };
        diagnostics.push(diagnostic);
        if (diagnostic.level === 'error') {
          throw new ConfigProviderError('Config source directory resolves outside the application root.', {
            code: diagnostic.code,
            phase: 'configuration',
            details: diagnostic,
          });
        }
      }

      discovered.push(path.isAbsolute(configured) ? absolute : configured);
    } catch (error) {
      if (error instanceof ConfigProviderError) throw error;
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        diagnostics.push({
          level: 'info',
          code: 'CONFIG_PROVIDER_SOURCE_MISSING',
          path: publicPath(cwd, absolute),
        });
        continue;
      }
      throw new ConfigProviderError(`Unable to inspect config source directory: ${configured}`, {
        code: 'CONFIG_PROVIDER_SOURCE_STAT_FAILED',
        phase: 'configuration',
        cause: error,
        details: { path: publicPath(cwd, absolute) },
      });
    }
  }

  if (!discovered.length) {
    if (options.requireExisting === true) {
      throw new ConfigProviderError('No configuration source directory exists.', {
        code: 'CONFIG_PROVIDER_SOURCE_REQUIRED',
        phase: 'configuration',
        details: { candidates },
      });
    }
    // Preserve the historical strict:false no-op behavior.
    discovered.push(candidates[0] || 'config');
  }

  return { dirs: discovered, diagnostics };
}

async function normalizeProviderSettings(app, supplied = {}) {
  const applicationOptions = deepMerge(
    app?.options?.configProvider,
    app?.options?.config?.provider,
    supplied,
  );
  const cwd = path.resolve(firstDefined(applicationOptions.cwd, app?.rootPath, process.cwd()));
  const environment = normalizeString(firstDefined(
    applicationOptions.env,
    applicationOptions.environment,
    app?.environment,
    process.env.APP_ENV,
    process.env.NODE_ENV,
    'development',
  ), 'development');
  const production = environment === 'production';
  const profile = normalizeString(firstDefined(
    applicationOptions.profile,
    process.env.RAWNODE_CONFIG_PROFILE,
    'compat',
  ), 'compat').toLowerCase();
  if (!SUPPORTED_CONFIG_PROFILES.has(profile)) {
    throw new ConfigProviderError(`Unsupported RawNode Config profile: ${profile}`, {
      code: 'CONFIG_PROVIDER_PROFILE_INVALID',
      phase: 'configuration',
      details: { supported: Array.from(SUPPORTED_CONFIG_PROFILES) },
    });
  }
  const directoryCandidates = parseList(firstDefined(
    applicationOptions.dirs,
    process.env.RAWNODE_CONFIG_DIRS,
    DEFAULT_CONFIG_DIRS,
  ), DEFAULT_CONFIG_DIRS);
  const allowExternalDirs = parseBool(firstDefined(
    applicationOptions.allowExternalDirs,
    process.env.RAWNODE_CONFIG_ALLOW_EXTERNAL_DIRS,
    false,
  ), false);
  const requireExistingDirs = parseBool(firstDefined(
    applicationOptions.requireExistingDirs,
    process.env.RAWNODE_CONFIG_REQUIRE_CONFIG_DIR,
    false,
  ), false);
  const externalPolicy = normalizeString(firstDefined(
    applicationOptions.externalDirPolicy,
    process.env.RAWNODE_CONFIG_EXTERNAL_DIR_POLICY,
    profile === 'production' ? 'error' : 'warn',
  ), 'warn').toLowerCase();
  if (!SUPPORTED_EXTERNAL_DIR_POLICIES.has(externalPolicy)) {
    throw new ConfigProviderError(`Unsupported external config directory policy: ${externalPolicy}`, {
      code: 'CONFIG_PROVIDER_EXTERNAL_DIR_POLICY_INVALID',
      phase: 'configuration',
      details: { supported: Array.from(SUPPORTED_EXTERNAL_DIR_POLICIES) },
    });
  }
  const discovery = await discoverConfigDirectories(cwd, directoryCandidates, {
    allowExternal: allowExternalDirs,
    requireExisting: requireExistingDirs,
    externalPolicy,
  });

  const explicitAllowJS = optionalBool(firstDefined(
    applicationOptions.allowJSConfig,
    process.env.RAWNODE_CONFIG_ALLOW_JS,
  ));
  const explicitWatchPersistent = optionalBool(firstDefined(
    applicationOptions.watchPersistent,
    process.env.RAWNODE_CONFIG_WATCH_PERSISTENT,
  ));
  const policyMode = normalizeString(firstDefined(
    applicationOptions.policyMode,
    process.env.RAWNODE_CONFIG_PROVIDER_POLICY_MODE,
    profile === 'production' ? 'enforce' : 'warn',
  ), 'warn').toLowerCase();
  if (!['off', 'warn', 'enforce'].includes(policyMode)) {
    throw new ConfigProviderError(`Unsupported config policy mode: ${policyMode}`, {
      code: 'CONFIG_PROVIDER_POLICY_MODE_INVALID',
      phase: 'configuration',
    });
  }

  const snapshotPath = normalizeString(firstDefined(
    applicationOptions.snapshot?.path,
    applicationOptions.snapshotPath,
    process.env.RAWNODE_CONFIG_SNAPSHOT_PATH,
  ));
  const snapshotMode = normalizeString(firstDefined(
    applicationOptions.snapshot?.mode,
    applicationOptions.bootMode,
    process.env.RAWNODE_CONFIG_BOOT_MODE,
    snapshotPath ? 'snapshot-preferred' : 'files',
  ), 'files').toLowerCase();
  if (!['files', 'snapshot-preferred', 'snapshot-required'].includes(snapshotMode)) {
    throw new ConfigProviderError(`Unsupported config boot mode: ${snapshotMode}`, {
      code: 'CONFIG_PROVIDER_BOOT_MODE_INVALID',
      phase: 'configuration',
    });
  }

  const lastKnownGoodEnabled = parseBool(firstDefined(
    applicationOptions.lastKnownGood?.enabled,
    applicationOptions.lastKnownGood === true ? true : undefined,
    process.env.RAWNODE_CONFIG_LKG_ENABLED,
    false,
  ), false);
  const lkgRequireSignature = parseBool(firstDefined(
    applicationOptions.lastKnownGood?.requireSignature,
    process.env.RAWNODE_CONFIG_LKG_REQUIRE_SIGNATURE,
    production,
  ), production);
  const snapshotRequireSignature = parseBool(firstDefined(
    applicationOptions.snapshot?.requireSignature,
    process.env.RAWNODE_CONFIG_SNAPSHOT_REQUIRE_SIGNATURE,
    production,
  ), production);
  const snapshotAllowExecutable = parseBool(firstDefined(
    applicationOptions.snapshot?.allowExecutable,
    process.env.RAWNODE_CONFIG_SNAPSHOT_ALLOW_EXECUTABLE,
    !production && !snapshotRequireSignature,
  ), !production && !snapshotRequireSignature);

  const settings = {
    enabled: parseBool(firstDefined(
      applicationOptions.enabled,
      process.env.RAWNODE_CONFIG_PROVIDER_ENABLED,
      true,
    ), true),
    cwd,
    environment,
    production,
    application: normalizeString(firstDefined(
      applicationOptions.application,
      process.env.RAWNODE_APP_NAME,
      process.env.APP_NAME,
      'rawnode',
    ), 'rawnode'),
    profile,
    dirs: discovery.dirs,
    discoveryDiagnostics: discovery.diagnostics,

    boot: {
      failFast: parseBool(firstDefined(
        applicationOptions.failFast,
        process.env.RAWNODE_CONFIG_PROVIDER_FAIL_FAST,
        true,
      ), true),
      healthCheck: parseBool(firstDefined(
        applicationOptions.healthCheckOnBoot,
        process.env.RAWNODE_CONFIG_PROVIDER_HEALTH_CHECK_ON_BOOT,
        true,
      ), true),
      summary: parseBool(firstDefined(
        applicationOptions.bootSummary,
        process.env.RAWNODE_CONFIG_PROVIDER_BOOT_SUMMARY,
        true,
      ), true),
      freeze: parseBool(firstDefined(
        applicationOptions.freezeOnBoot,
        process.env.RAWNODE_CONFIG_FREEZE_ON_BOOT,
        profile === 'production',
      ), profile === 'production'),
      timeoutMs: parseInteger(firstDefined(
        applicationOptions.bootTimeoutMs,
        process.env.RAWNODE_CONFIG_PROVIDER_BOOT_TIMEOUT_MS,
        30_000,
      ), 30_000, { min: 100 }),
      policyMode,
    },

    core: {
      strict: optionalBool(firstDefined(
        applicationOptions.strict,
        process.env.RAWNODE_CONFIG_STRICT,
      )),
      watch: parseBool(firstDefined(
        applicationOptions.watch,
        process.env.RAWNODE_CONFIG_WATCH,
        !production,
      ), !production),
      watchPersistent: explicitWatchPersistent,
      envOverlay: parseBool(firstDefined(
        applicationOptions.envOverlay,
        process.env.RAWNODE_CONFIG_ENV_OVERLAY,
        true,
      ), true),
      envOverlayPrefix: firstDefined(
        applicationOptions.envOverlayPrefix,
        process.env.RAWNODE_CONFIG_ENV_PREFIX,
        '',
      ),
      envOverlayDelim: normalizeString(firstDefined(
        applicationOptions.envOverlayDelim,
        process.env.RAWNODE_CONFIG_ENV_DELIMITER,
        '__',
      ), '__'),
      envFiles: parseList(firstDefined(
        applicationOptions.envFiles,
        process.env.RAWNODE_CONFIG_ENV_FILES,
        [],
      ), []),
      envOverride: parseBool(firstDefined(
        applicationOptions.envOverride,
        process.env.RAWNODE_CONFIG_ENV_OVERRIDE,
        false,
      ), false),
      unknownKeys: normalizeString(firstDefined(
        applicationOptions.unknownKeys,
        process.env.RAWNODE_CONFIG_UNKNOWN_KEYS,
      )),
      allowSet: parseBool(firstDefined(
        applicationOptions.allowSet,
        process.env.RAWNODE_CONFIG_RUNTIME_MUTATION,
        false,
      ), false),
      allowJSConfig: explicitAllowJS,
      enableEval: parseBool(firstDefined(
        applicationOptions.enableEval,
        process.env.RAWNODE_CONFIG_ENABLE_EVAL,
        false,
      ), false),
      filenameNamespace: parseBool(firstDefined(
        applicationOptions.filenameNamespace,
        process.env.RAWNODE_CONFIG_FILENAME_NAMESPACE,
        true,
      ), true),
      resolveSecretsOnBoot: parseBool(firstDefined(
        applicationOptions.resolveSecretsOnBoot,
        process.env.RAWNODE_CONFIG_RESOLVE_SECRETS_ON_BOOT,
        false,
      ), false),
      validationWorkers: parseInteger(firstDefined(
        applicationOptions.validationWorkers,
        process.env.RAWNODE_CONFIG_VALIDATION_WORKERS,
        1,
      ), 1, { min: 1, max: 64 }),
      validationMaxQueued: parseInteger(firstDefined(
        applicationOptions.validationMaxQueued,
        process.env.RAWNODE_CONFIG_VALIDATION_MAX_QUEUED,
        128,
      ), 128, { min: 1 }),
      validationTimeoutMs: parseInteger(firstDefined(
        applicationOptions.validationTimeoutMs,
        process.env.RAWNODE_CONFIG_VALIDATION_TIMEOUT_MS,
        30_000,
      ), 30_000, { min: 1 }),
      workerValidation: optionalBool(firstDefined(
        applicationOptions.workerValidation,
        process.env.RAWNODE_CONFIG_WORKER_VALIDATION,
      )),
      workerValidationThresholdBytes: parseInteger(firstDefined(
        applicationOptions.workerValidationThresholdBytes,
        process.env.RAWNODE_CONFIG_WORKER_THRESHOLD_BYTES,
        512 * 1024,
      ), 512 * 1024, { min: 1024 }),
      maxValidationErrors: parseInteger(firstDefined(
        applicationOptions.maxValidationErrors,
        process.env.RAWNODE_CONFIG_MAX_VALIDATION_ERRORS,
        250,
      ), 250, { min: 1 }),
      maxConfigDepth: parseInteger(firstDefined(
        applicationOptions.maxConfigDepth,
        process.env.RAWNODE_CONFIG_MAX_DEPTH,
        128,
      ), 128, { min: 1 }),
      maxConfigKeys: parseInteger(firstDefined(
        applicationOptions.maxConfigKeys,
        process.env.RAWNODE_CONFIG_MAX_KEYS,
        100_000,
      ), 100_000, { min: 1 }),
      maxConfigBytes: parseInteger(firstDefined(
        applicationOptions.maxConfigBytes,
        process.env.RAWNODE_CONFIG_MAX_BYTES,
        32 * 1024 * 1024,
      ), 32 * 1024 * 1024, { min: 1024 }),
      maxFileBytes: parseInteger(firstDefined(
        applicationOptions.maxFileBytes,
        process.env.RAWNODE_CONFIG_MAX_FILE_BYTES,
        8 * 1024 * 1024,
      ), 8 * 1024 * 1024, { min: 1024 }),
      debounceMs: parseInteger(firstDefined(
        applicationOptions.debounceMs,
        process.env.RAWNODE_CONFIG_DEBOUNCE_MS,
        100,
      ), 100, { min: 0 }),
      hookTimeoutMs: parseInteger(firstDefined(
        applicationOptions.hookTimeoutMs,
        process.env.RAWNODE_CONFIG_HOOK_TIMEOUT_MS,
        30_000,
      ), 30_000, { min: 1 }),
      redactPaths: Array.from(new Set([
        ...DEFAULT_REDACT_PATHS,
        ...parseList(applicationOptions.redactPaths || process.env.RAWNODE_CONFIG_REDACT_PATHS || [], []),
      ])),
      redactDiffOnReload: parseBool(firstDefined(
        applicationOptions.redactDiffOnReload,
        process.env.RAWNODE_CONFIG_REDACT_DIFF,
        production,
      ), production),
      logPerformance: parseBool(firstDefined(
        applicationOptions.logPerformance,
        process.env.RAWNODE_CONFIG_LOG_PERFORMANCE,
        false,
      ), false),
      tenantResolver: typeof applicationOptions.tenantResolver === 'function'
        ? applicationOptions.tenantResolver
        : null,
      schemas: applicationOptions.schemas || null,
      plugins: Array.isArray(applicationOptions.plugins) ? applicationOptions.plugins.slice() : [],
      secretProviders: applicationOptions.secretProviders || null,
      transforms: Array.isArray(applicationOptions.transforms) ? applicationOptions.transforms.slice() : [],
      hooks: Array.isArray(applicationOptions.hooks) ? applicationOptions.hooks.slice() : [],
    },

    enterprise: deepMerge(applicationOptions.enterprise, {
      env: environment,
      production,
      application: normalizeString(firstDefined(
        applicationOptions.application,
        process.env.RAWNODE_APP_NAME,
        process.env.APP_NAME,
        'rawnode',
      ), 'rawnode'),
      historyLimit: parseInteger(firstDefined(
        applicationOptions.enterprise?.historyLimit,
        process.env.RAWNODE_CONFIG_HISTORY_LIMIT,
        64,
      ), 64, { min: 0 }),
      historyMaxBytes: parseInteger(firstDefined(
        applicationOptions.enterprise?.historyMaxBytes,
        process.env.RAWNODE_CONFIG_HISTORY_MAX_BYTES,
        64 * 1024 * 1024,
      ), 64 * 1024 * 1024, { min: 1024 }),
      auditLimit: parseInteger(firstDefined(
        applicationOptions.enterprise?.auditLimit,
        process.env.RAWNODE_CONFIG_AUDIT_LIMIT,
        2048,
      ), 2048, { min: 0 }),
      auditMaxBytes: parseInteger(firstDefined(
        applicationOptions.enterprise?.auditMaxBytes,
        process.env.RAWNODE_CONFIG_AUDIT_MAX_BYTES,
        16 * 1024 * 1024,
      ), 16 * 1024 * 1024, { min: 1024 }),
      mutation: {
        allow: parseList(firstDefined(
          applicationOptions.enterprise?.mutation?.allow,
          process.env.RAWNODE_CONFIG_MUTATION_ALLOW,
          [],
        ), []),
        deny: parseList(firstDefined(
          applicationOptions.enterprise?.mutation?.deny,
          process.env.RAWNODE_CONFIG_MUTATION_DENY,
          [],
        ), []),
      },
      patch: {
        requireSignature: parseBool(firstDefined(
          applicationOptions.enterprise?.patch?.requireSignature,
          process.env.RAWNODE_CONFIG_PATCH_REQUIRE_SIGNATURE,
          production,
        ), production),
        requireNonce: parseBool(firstDefined(
          applicationOptions.enterprise?.patch?.requireNonce,
          process.env.RAWNODE_CONFIG_PATCH_REQUIRE_NONCE,
          true,
        ), true),
        requireBaseHash: parseBool(firstDefined(
          applicationOptions.enterprise?.patch?.requireBaseHash,
          process.env.RAWNODE_CONFIG_PATCH_REQUIRE_BASE_HASH,
          production,
        ), production),
        requireSequence: parseBool(firstDefined(
          applicationOptions.enterprise?.patch?.requireSequence,
          process.env.RAWNODE_CONFIG_PATCH_REQUIRE_SEQUENCE,
          false,
        ), false),
        hmacKey: firstDefined(
          applicationOptions.enterprise?.patch?.hmacKey,
          process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY,
          '',
        ),
        publicKey: firstDefined(
          applicationOptions.enterprise?.patch?.publicKey,
          process.env.RAWNODE_CONFIG_PATCH_PUBLIC_KEY,
          '',
        ),
        application: normalizeString(firstDefined(
          applicationOptions.application,
          process.env.RAWNODE_APP_NAME,
          process.env.APP_NAME,
          'rawnode',
        ), 'rawnode'),
      },
      tenantResolver: typeof applicationOptions.tenantResolver === 'function'
        ? applicationOptions.tenantResolver
        : undefined,
    }),

    lastKnownGood: {
      enabled: lastKnownGoodEnabled,
      path: path.resolve(cwd, normalizeString(firstDefined(
        applicationOptions.lastKnownGood?.path,
        process.env.RAWNODE_CONFIG_LKG_PATH,
        'storage/framework/config/last-known-good.json',
      ))),
      hmacKey: firstDefined(
        applicationOptions.lastKnownGood?.hmacKey,
        process.env.RAWNODE_CONFIG_LKG_HMAC_KEY,
        '',
      ),
      requireSignature: lkgRequireSignature,
      fsync: parseBool(firstDefined(
        applicationOptions.lastKnownGood?.fsync,
        process.env.RAWNODE_CONFIG_LKG_FSYNC,
        true,
      ), true),
    },

    snapshot: {
      mode: snapshotMode,
      path: snapshotPath ? path.resolve(cwd, snapshotPath) : null,
      manifestPath: normalizeString(firstDefined(
        applicationOptions.snapshot?.manifestPath,
        process.env.RAWNODE_CONFIG_SNAPSHOT_MANIFEST,
      )),
      signaturePath: normalizeString(firstDefined(
        applicationOptions.snapshot?.signaturePath,
        process.env.RAWNODE_CONFIG_SNAPSHOT_SIGNATURE,
      )),
      verifyManifest: parseBool(firstDefined(
        applicationOptions.snapshot?.verifyManifest,
        process.env.RAWNODE_CONFIG_SNAPSHOT_VERIFY_MANIFEST,
        production,
      ), production),
      requireSignature: snapshotRequireSignature,
      allowExecutable: snapshotAllowExecutable,
      hmacKey: firstDefined(
        applicationOptions.snapshot?.hmacKey,
        process.env.RAWNODE_CONFIG_SNAPSHOT_HMAC_KEY,
        process.env.RAWNODE_CONFIG_PATCH_HMAC_KEY,
        '',
      ),
      allowRedacted: parseBool(firstDefined(
        applicationOptions.snapshot?.allowRedacted,
        process.env.RAWNODE_CONFIG_SNAPSHOT_ALLOW_REDACTED,
        false,
      ), false),
      allowExternal: parseBool(firstDefined(
        applicationOptions.snapshot?.allowExternal,
        process.env.RAWNODE_CONFIG_SNAPSHOT_ALLOW_EXTERNAL,
        false,
      ), false),
    },

    readiness: {
      enabled: parseBool(firstDefined(
        applicationOptions.readiness?.enabled,
        process.env.RAWNODE_CONFIG_PROVIDER_READINESS,
        true,
      ), true),
      critical: parseBool(firstDefined(
        applicationOptions.readiness?.critical,
        process.env.RAWNODE_CONFIG_PROVIDER_READINESS_CRITICAL,
        true,
      ), true),
      timeoutMs: parseInteger(firstDefined(
        applicationOptions.readiness?.timeoutMs,
        process.env.RAWNODE_CONFIG_PROVIDER_HEALTH_TIMEOUT_MS,
        2_000,
      ), 2_000, { min: 1 }),
    },

    commands: {
      enabled: parseBool(firstDefined(
        applicationOptions.commands?.enabled,
        process.env.RAWNODE_CONFIG_PROVIDER_COMMANDS,
        true,
      ), true),
      allowReveal: parseBool(firstDefined(
        applicationOptions.commands?.allowReveal,
        process.env.RAWNODE_CONFIG_COMMAND_ALLOW_REVEAL,
        !production,
      ), !production),
    },

    global: {
      enabled: parseBool(firstDefined(
        applicationOptions.global?.enabled,
        process.env.RAWNODE_CONFIG_GLOBAL_HELPER,
        true,
      ), true),
      replace: parseBool(firstDefined(
        applicationOptions.global?.replace,
        process.env.RAWNODE_CONFIG_GLOBAL_REPLACE,
        true,
      ), true),
    },

    envAudit: {
      enabled: parseBool(firstDefined(
        applicationOptions.envAudit?.enabled,
        process.env.RAWNODE_CONFIG_ENV_AUDIT_ON_BOOT,
        production,
      ), production),
      path: path.resolve(cwd, normalizeString(firstDefined(
        applicationOptions.envAudit?.path,
        process.env.RAWNODE_CONFIG_ENV_AUDIT_PATH,
        '.env',
      ))),
      failOnError: parseBool(firstDefined(
        applicationOptions.envAudit?.failOnError,
        process.env.RAWNODE_CONFIG_ENV_AUDIT_FAIL_ON_ERROR,
        profile === 'production',
      ), profile === 'production'),
      failOnWarnings: parseBool(firstDefined(
        applicationOptions.envAudit?.failOnWarnings,
        process.env.RAWNODE_CONFIG_ENV_AUDIT_FAIL_ON_WARNING,
        profile === 'production' || production,
      ), profile === 'production' || production),
      duplicatePolicy: normalizeString(firstDefined(
        applicationOptions.envAudit?.duplicatePolicy,
        process.env.RAWNODE_CONFIG_ENV_DUPLICATE_POLICY,
        production ? 'reject' : 'warn',
      ), 'warn'),
      ignoreWarningCodes: parseList(firstDefined(
        applicationOptions.envAudit?.ignoreWarningCodes,
        process.env.RAWNODE_CONFIG_ENV_AUDIT_IGNORE_WARNINGS,
        ['CONFIG_PROVIDER_ENV_FILE_MISSING'],
      ), ['CONFIG_PROVIDER_ENV_FILE_MISSING']),
    },

    distributed: {
      enabled: parseBool(firstDefined(
        applicationOptions.distributed?.enabled,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_ENABLED,
        false,
      ), false),
      required: parseBool(firstDefined(
        applicationOptions.distributed?.required,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_REQUIRED,
        false,
      ), false),
      transportBinding: normalizeBinding(firstDefined(
        applicationOptions.distributed?.transportBinding,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_TRANSPORT,
        'redis',
      ), 'redis'),
      channel: normalizeString(firstDefined(
        applicationOptions.distributed?.channel,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_CHANNEL,
        'rawnode:config:rollout',
      ), 'rawnode:config:rollout'),
      nodeId: normalizeString(firstDefined(
        applicationOptions.distributed?.nodeId,
        process.env.NODE_ID,
      )),
      policy: normalizeString(firstDefined(
        applicationOptions.distributed?.policy,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_POLICY,
        'all',
      ), 'all'),
      quorum: parseInteger(firstDefined(
        applicationOptions.distributed?.quorum,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_QUORUM,
        1,
      ), 1, { min: 1 }),
      timeoutMs: parseInteger(firstDefined(
        applicationOptions.distributed?.timeoutMs,
        process.env.RAWNODE_CONFIG_DISTRIBUTED_TIMEOUT_MS,
        15_000,
      ), 15_000, { min: 100 }),
    },

    requestContext: {
      attachToRequest: parseBool(firstDefined(
        applicationOptions.requestContext?.attachToRequest,
        process.env.RAWNODE_CONFIG_ATTACH_TO_REQUEST,
        true,
      ), true),
      trustRequestOverrides: parseBool(firstDefined(
        applicationOptions.requestContext?.trustRequestOverrides,
        process.env.RAWNODE_CONFIG_TRUST_REQUEST_OVERRIDES,
        false,
      ), false),
    },

    observability: {
      logReloads: parseBool(firstDefined(
        applicationOptions.observability?.logReloads,
        process.env.RAWNODE_CONFIG_LOG_RELOADS,
        true,
      ), true),
      includeStackInDevelopment: parseBool(firstDefined(
        applicationOptions.observability?.includeStackInDevelopment,
        process.env.RAWNODE_CONFIG_INCLUDE_STACK_IN_DEVELOPMENT,
        false,
      ), false),
      metricsPrefix: normalizeString(firstDefined(
        applicationOptions.observability?.metricsPrefix,
        process.env.RAWNODE_CONFIG_METRICS_PREFIX,
        'rawnode_config_provider',
      ), 'rawnode_config_provider'),
    },
  };

  return settings;
}

function buildConfigOptions(settings, app = null) {
  return compact({
    cwd: settings.cwd,
    dirs: settings.dirs,
    env: settings.environment,
    profile: settings.profile,
    strict: settings.core.strict,
    watch: settings.core.watch && allowsBackgroundAutoStart(app),
    watchPersistent: settings.core.watchPersistent,
    envOverlay: settings.core.envOverlay,
    envOverlayPrefix: settings.core.envOverlayPrefix,
    envOverlayDelim: settings.core.envOverlayDelim,
    envFiles: settings.core.envFiles,
    envOverride: settings.core.envOverride,
    unknownKeys: settings.core.unknownKeys,
    allowSet: settings.core.allowSet,
    allowJSConfig: settings.core.allowJSConfig,
    enableEval: settings.core.enableEval,
    filenameNamespace: settings.core.filenameNamespace,
    resolveSecretsOnBoot: settings.core.resolveSecretsOnBoot,
    validationWorkers: settings.core.validationWorkers,
    validationMaxQueued: settings.core.validationMaxQueued,
    validationTimeoutMs: settings.core.validationTimeoutMs,
    workerValidation: settings.core.workerValidation,
    workerValidationThresholdBytes: settings.core.workerValidationThresholdBytes,
    maxValidationErrors: settings.core.maxValidationErrors,
    maxConfigDepth: settings.core.maxConfigDepth,
    maxConfigKeys: settings.core.maxConfigKeys,
    maxConfigBytes: settings.core.maxConfigBytes,
    maxFileBytes: settings.core.maxFileBytes,
    debounceMs: settings.core.debounceMs,
    hookTimeoutMs: settings.core.hookTimeoutMs,
    redactPaths: settings.core.redactPaths,
    redactDiffOnReload: settings.core.redactDiffOnReload,
    logPerformance: settings.core.logPerformance,
    tenantResolver: settings.core.tenantResolver,
    transforms: settings.core.transforms,
    hooks: settings.core.hooks,
    lastKnownGood: settings.lastKnownGood,
    enterprise: settings.enterprise,
  });
}

function describeExtensionCollection(value) {
  if (!value) return Object.freeze({ count: 0, names: Object.freeze([]) });
  let entries;
  if (value instanceof Map) entries = Array.from(value.keys());
  else if (Array.isArray(value)) {
    entries = value.map((entry, index) => (
      normalizeString(entry?.name || entry?.id || entry?.constructor?.name, `extension-${index + 1}`)
    ));
  } else if (isPlainObject(value)) entries = Object.keys(value);
  else entries = [normalizeString(value?.name || value?.constructor?.name, 'extension')];
  const names = Array.from(new Set(entries.map((entry) => normalizeString(entry)).filter(Boolean))).sort();
  return Object.freeze({ count: names.length, names: Object.freeze(names) });
}

function publicSettings(settings) {
  const core = {
    ...settings.core,
    schemas: describeExtensionCollection(settings.core.schemas),
    plugins: describeExtensionCollection(settings.core.plugins),
    secretProviders: describeExtensionCollection(settings.core.secretProviders),
    transforms: describeExtensionCollection(settings.core.transforms),
    hooks: describeExtensionCollection(settings.core.hooks),
    tenantResolver: typeof settings.core.tenantResolver === 'function',
  };
  return deepFreeze(redact({
    enabled: settings.enabled,
    cwd: settings.cwd,
    environment: settings.environment,
    production: settings.production,
    application: settings.application,
    profile: settings.profile,
    dirs: settings.dirs,
    discoveryDiagnostics: settings.discoveryDiagnostics,
    boot: settings.boot,
    core,
    enterprise: settings.enterprise,
    lastKnownGood: settings.lastKnownGood,
    snapshot: settings.snapshot,
    readiness: settings.readiness,
    commands: settings.commands,
    global: settings.global,
    envAudit: settings.envAudit,
    distributed: settings.distributed,
    requestContext: settings.requestContext,
    observability: settings.observability,
  }));
}

/* -------------------------------------------------------------------------- */
/* Snapshot boot                                                              */
/* -------------------------------------------------------------------------- */

async function assertSnapshotPathAllowed(settings) {
  const snapshotPath = settings?.snapshot?.path;
  if (!snapshotPath) {
    throw new ConfigProviderError('Snapshot boot mode requires RAWNODE_CONFIG_SNAPSHOT_PATH.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_PATH_REQUIRED',
      phase: 'snapshot',
    });
  }
  const rootReal = await realpath(settings.cwd).catch(() => settings.cwd);
  const snapshotReal = await canonicalPotentialPath(snapshotPath);
  if (!isPathInside(rootReal, snapshotReal) && settings.snapshot.allowExternal !== true) {
    throw new ConfigProviderError('Compiled snapshot resolves outside the application root.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_OUTSIDE_ROOT',
      phase: 'snapshot',
      details: { path: snapshotPath },
    });
  }
  return Object.freeze({ rootReal, snapshotReal });
}

async function importSnapshot(snapshotPath) {
  const extension = path.extname(snapshotPath).toLowerCase();
  if (!SUPPORTED_SNAPSHOT_EXTENSIONS.has(extension)) {
    throw new ConfigProviderError(`Unsupported compiled snapshot extension: ${extension || '(none)'}`, {
      code: 'CONFIG_PROVIDER_SNAPSHOT_EXTENSION_UNSUPPORTED',
      phase: 'snapshot',
    });
  }

  let snapshot;
  if (extension === '.json') {
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch (error) {
      throw new ConfigProviderError('Compiled JSON snapshot could not be parsed.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_PARSE_FAILED',
        phase: 'snapshot',
        cause: error,
        details: { path: snapshotPath },
      });
    }
  } else {
    try {
      const metadata = await stat(snapshotPath);
      const url = pathToFileURL(snapshotPath);
      url.searchParams.set('rawnode_config_revision', String(metadata.mtimeMs));
      const module = await import(url.href);
      snapshot = module.default ?? module.snapshot ?? module.config;
    } catch (error) {
      throw new ConfigProviderError('Compiled module snapshot could not be imported.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_IMPORT_FAILED',
        phase: 'snapshot',
        cause: error,
        details: { path: snapshotPath },
      });
    }
  }

  if (!isPlainObject(snapshot)) {
    throw new ConfigProviderError('Compiled snapshot must export a plain object.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_INVALID',
      phase: 'snapshot',
      details: { path: snapshotPath, type: Array.isArray(snapshot) ? 'array' : typeof snapshot },
    });
  }
  return snapshot;
}

async function verifySnapshot(snapshot, settings) {
  const snapshotPath = settings.snapshot.path;
  const { rootReal } = await assertSnapshotPathAllowed(settings);

  const canonical = stableStringify(snapshot);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex');
  const manifestPath = path.resolve(
    settings.snapshot.manifestPath || `${snapshotPath}.manifest.json`,
  );
  if (!isPathInside(rootReal, await canonicalPotentialPath(manifestPath))
    && settings.snapshot.allowExternal !== true) {
    throw new ConfigProviderError('Compiled snapshot manifest resolves outside the application root.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_MANIFEST_OUTSIDE_ROOT',
      phase: 'snapshot',
      details: { path: manifestPath },
    });
  }
  let manifest = null;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT' || settings.snapshot.verifyManifest === true) {
      throw new ConfigProviderError('Compiled snapshot manifest is unavailable or invalid.', {
        code: error?.code === 'ENOENT'
          ? 'CONFIG_PROVIDER_SNAPSHOT_MANIFEST_MISSING'
          : 'CONFIG_PROVIDER_SNAPSHOT_MANIFEST_INVALID',
        phase: 'snapshot',
        cause: error,
        details: { path: manifestPath },
      });
    }
  }

  if (manifest) {
    if (manifest.schema && !SUPPORTED_SNAPSHOT_MANIFESTS.has(String(manifest.schema))) {
      throw new ConfigProviderError('Compiled snapshot manifest uses an unsupported schema.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_MANIFEST_SCHEMA_UNSUPPORTED',
        phase: 'snapshot',
        details: { schema: manifest.schema },
      });
    }
    if (manifest.hashAlg && String(manifest.hashAlg).toLowerCase() !== 'sha256') {
      throw new ConfigProviderError('Compiled snapshot manifest uses an unsupported hash algorithm.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_HASH_ALGORITHM_UNSUPPORTED',
        phase: 'snapshot',
        details: { hashAlg: manifest.hashAlg },
      });
    }
    if (settings.snapshot.verifyManifest === true && !manifest.hash) {
      throw new ConfigProviderError('Compiled snapshot manifest does not contain a snapshot hash.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_MANIFEST_HASH_MISSING',
        phase: 'snapshot',
        details: { path: manifestPath },
      });
    }
    if (manifest.hash && !timingSafeStringEqual(manifest.hash, hash)) {
      throw new ConfigProviderError('Compiled snapshot hash does not match its manifest.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_HASH_MISMATCH',
        phase: 'snapshot',
        details: { path: snapshotPath },
      });
    }
    if (manifest.env && String(manifest.env) !== settings.environment) {
      throw new ConfigProviderError('Compiled snapshot environment does not match the application environment.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_ENV_MISMATCH',
        phase: 'snapshot',
        details: { expected: settings.environment, actual: manifest.env },
      });
    }
    if (manifest.redacted === true && settings.snapshot.allowRedacted !== true) {
      throw new ConfigProviderError('A redacted snapshot cannot be used as the runtime configuration.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_REDACTED',
        phase: 'snapshot',
      });
    }
  }

  const signaturePath = path.resolve(
    settings.snapshot.signaturePath || `${snapshotPath}.sig`,
  );
  if (!isPathInside(rootReal, await canonicalPotentialPath(signaturePath))
    && settings.snapshot.allowExternal !== true) {
    throw new ConfigProviderError('Compiled snapshot signature resolves outside the application root.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_SIGNATURE_OUTSIDE_ROOT',
      phase: 'snapshot',
      details: { path: signaturePath },
    });
  }
  let signature = '';
  try {
    signature = (await readFile(signaturePath, 'utf8')).trim();
  } catch (error) {
    if (error?.code !== 'ENOENT' || settings.snapshot.requireSignature === true) {
      throw new ConfigProviderError('Compiled snapshot signature is unavailable.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_SIGNATURE_MISSING',
        phase: 'snapshot',
        cause: error,
        details: { path: signaturePath },
      });
    }
  }

  if (signature) {
    if (!settings.snapshot.hmacKey) {
      throw new ConfigProviderError('Snapshot signature exists but no verification key is configured.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_HMAC_KEY_MISSING',
        phase: 'snapshot',
      });
    }
    const expected = `hmac-sha256=${crypto.createHmac('sha256', settings.snapshot.hmacKey).update(canonical).digest('hex')}`;
    if (!timingSafeStringEqual(signature, expected)) {
      throw new ConfigProviderError('Compiled snapshot signature is invalid.', {
        code: 'CONFIG_PROVIDER_SNAPSHOT_SIGNATURE_INVALID',
        phase: 'snapshot',
      });
    }
  } else if (settings.snapshot.requireSignature === true) {
    throw new ConfigProviderError('Compiled snapshot signature is required by policy.', {
      code: 'CONFIG_PROVIDER_SNAPSHOT_UNSIGNED',
      phase: 'snapshot',
    });
  }

  return Object.freeze({
    path: snapshotPath,
    manifestPath: manifest ? manifestPath : null,
    signaturePath: signature ? signaturePath : null,
    hash,
    signed: !!signature,
    manifest: manifest ? redact(manifest) : null,
  });
}

/* -------------------------------------------------------------------------- */
/* Health, context, and commands                                               */
/* -------------------------------------------------------------------------- */

export class ConfigHealthCheck {
  constructor(provider) {
    this.name = 'config';
    this.provider = provider;
  }

  check(options = {}) { return this.provider.health(options); }
  readiness(options = {}) { return this.provider.readiness(options); }
  liveness(options = {}) { return this.provider.liveness(options); }
  snapshot() { return this.provider.snapshot(); }
}

export class ConfigContextMiddleware {
  constructor(config, options = {}) {
    this.config = config;
    this.options = options;
  }

  async handle(req, _res, next) {
    if (this.options.attachToRequest !== false && req) {
      let view = null;
      if (typeof this.config.forRequestAsync === 'function') view = await this.config.forRequestAsync(req);
      else if (typeof this.config.forRequest === 'function') view = this.config.forRequest(req);
      else view = this.config;

      req.config = view;
      req.configValue = (key, fallback) => {
        if (typeof view?.get === 'function') return view.get(key, fallback);
        if (typeof view === 'function') return view(key)?.get?.('', fallback);
        return this.config.get(key, fallback);
      };
    }

    if (
      this.options.trustRequestOverrides === true
      && req?.configOverrides
      && typeof this.config.withRequestConfig === 'function'
    ) {
      return this.config.withRequestConfig(req.configOverrides, () => next());
    }

    return next();
  }
}

class BaseConfigCommand {
  constructor(provider) { this.provider = provider; }
  output(io, value, options = {}) { return jsonOutput(io, value, options); }
}

export class ConfigDoctorCommand extends BaseConfigCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'config:doctor {--production} {--env-audit}';
    this.description = 'Inspect RawNode Config sources, compatibility, policy, recovery, security, and runtime health.';
  }

  async handle(args = {}, io = console) {
    return this.output(io, await this.provider.doctor({
      production: args.production === true,
      envAudit: args.envAudit === true || args['env-audit'] === true,
    }));
  }
}

export class ConfigShowCommand extends BaseConfigCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'config:show {path?} {--explain} {--reveal}';
    this.description = 'Show a redacted configuration path or explain its winning source.';
  }

  async handle(args = {}, io = console) {
    const config = this.provider.config;
    const key = args.path || args.key || '';
    const reveal = args.reveal === true;
    if (reveal && !this.provider.settings.commands.allowReveal) {
      throw new ConfigProviderError('Raw configuration reveal is disabled by provider policy.', {
        code: 'CONFIG_PROVIDER_REVEAL_DISABLED',
        phase: 'console',
      });
    }
    if (args.explain === true && key) {
      const explanation = config.explain?.(key) || { path: key, value: '[explain unavailable]' };
      if (reveal) return this.output(io, explanation, { redact: false });
      const safe = redact(explanation);
      if (isSensitiveConfigPath(key) && isPlainObject(safe)) safe.value = '[redacted]';
      return this.output(io, safe);
    }
    const tree = reveal
      ? (key ? config.get(key) : config.snapshot())
      : (key ? redactConfigValue(config.get(key), key) : config.toJSON?.(true) || redact(config.snapshot()));
    return this.output(io, { path: key || null, value: tree }, { redact: !reveal });
  }
}

export class ConfigReloadCommand extends BaseConfigCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'config:reload {--policy}';
    this.description = 'Compile, validate, and atomically publish configuration changes.';
  }

  async handle(args = {}, io = console) {
    const result = await this.provider.reload({ policy: args.policy !== false });
    return this.output(io, result);
  }
}

export class ConfigPolicyCommand extends BaseConfigCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'config:policy';
    this.description = 'Evaluate the active configuration against RawNode production policy.';
  }

  async handle(_args = {}, io = console) {
    return this.output(io, this.provider.policy());
  }
}

export class ConfigMetricsCommand extends BaseConfigCommand {
  constructor(provider) {
    super(provider);
    this.signature = 'config:metrics {--prometheus}';
    this.description = 'Print RawNode Config provider and runtime metrics.';
  }

  async handle(args = {}, io = console) {
    if (args.prometheus === true) {
      const text = this.provider.prometheus();
      if (typeof io?.write === 'function') io.write(text);
      else if (typeof io?.stdout?.write === 'function') io.stdout.write(text);
      else process.stdout.write(text);
      return text;
    }
    return this.output(io, this.provider.metrics());
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class ConfigServiceProvider extends ServiceProvider {
  static dependencies = ['app'];
  static priority = 0;
  static providerId = 'rawnode.config.enterprise';

  constructor(app, options = {}) {
    super(app);
    this.options = options || {};
    this.settings = null;
    this.config = null;
    this.state = CONFIG_PROVIDER_STATES.IDLE;
    this.lastError = null;
    this.lastHealth = null;
    this.envAudit = null;
    this.snapshotMetadata = null;
    this.coordinator = null;

    this._registerPromise = null;
    this._bootPromise = null;
    this._reloadPromise = null;
    this._teardownPromise = null;
    this._eventBindings = [];
    this._applicationHelpers = [];
    this._previousConfigReal = app?._configReal ?? null;
    this._previousConfigBinding = null;
    this._hadPreviousConfigBinding = false;
    this._previousGlobalConfig = undefined;
    this._globalHelper = null;
    this._readinessRegistry = null;
    this._readinessName = null;

    this._metrics = {
      createdAt: Date.now(),
      registerTotal: 0,
      registerFailures: 0,
      bootTotal: 0,
      bootFailures: 0,
      reloadTotal: 0,
      reloadFailures: 0,
      snapshotBoots: 0,
      fileBoots: 0,
      healthChecks: 0,
      policyFailures: 0,
      envAuditErrors: 0,
      registerDurationMs: 0,
      bootDurationMs: 0,
      reloadDurationMs: 0,
      closeDurationMs: 0,
      lastReloadAt: null,
      lastReloadChangedPaths: 0,
    };
  }

  register(context = {}) {
    if (
      this.state === CONFIG_PROVIDER_STATES.REGISTERED
      || this.state === CONFIG_PROVIDER_STATES.BOOTING
      || this.state === CONFIG_PROVIDER_STATES.READY
      || this.state === CONFIG_PROVIDER_STATES.DEGRADED
      || this.state === CONFIG_PROVIDER_STATES.RELOADING
    ) return Promise.resolve(this);
    if (this.state === CONFIG_PROVIDER_STATES.CLOSED || this.state === CONFIG_PROVIDER_STATES.CLOSING) {
      return Promise.reject(new ConfigProviderError('A closed ConfigServiceProvider cannot be registered again.', {
        code: 'CONFIG_PROVIDER_CLOSED',
        phase: 'register',
      }));
    }
    if (this._registerPromise) return this._registerPromise;
    const operation = this._register(context);
    this._registerPromise = operation;
    return operation.finally(() => {
      if (this._registerPromise === operation) this._registerPromise = null;
    });
  }

  async _register(context = {}) {
    const startedAt = performance.now();
    this.state = CONFIG_PROVIDER_STATES.REGISTERING;
    this._metrics.registerTotal += 1;

    try {
      this._assertConfigModuleContract();
      this.settings = await normalizeProviderSettings(this.app, this.options);

      this._previousConfigReal = this.app?._configReal ?? null;
      this._hadPreviousConfigBinding = safeHas(this.app, 'config');
      this._previousConfigBinding = this._hadPreviousConfigBinding
        ? safeResolve(this.app, 'config', null)
        : null;

      if (context.signal?.aborted) throw context.signal.reason || new ConfigProviderError('Config provider registration was aborted.', {
        code: 'CONFIG_PROVIDER_ABORTED',
        phase: 'register',
      });

      if (!this.settings.enabled) {
        this.state = CONFIG_PROVIDER_STATES.REGISTERED;
        this._bindDisabledProvider();
        return this;
      }

      // Audit the deployment environment before executing JavaScript config
      // files or exposing configuration to downstream provider registration.
      await this._runEnvironmentAudit();

      const config = RawConfig.createConfig({
        profile: this.settings.profile,
        env: this.settings.environment,
        tenantResolver: this.settings.core.tenantResolver,
        enterprise: this.settings.enterprise,
      });
      this._assertConfigInstanceContract(config);
      this.config = config;
      this._wireConfigEvents(config);
      await this._registerExtensions(config);

      const configOptions = buildConfigOptions(this.settings, this.app);
      if (this.settings.boot.policyMode !== 'off') {
        configOptions.hooks = [
          ...(configOptions.hooks || []),
          this._createCandidatePolicyHook(config),
        ];
      }
      if (this.settings.boot.policyMode === 'enforce') {
        configOptions.compatibilityOverrides = {
          ...(configOptions.compatibilityOverrides || {}),
          hookErrorPolicy: 'propagate',
          failClosedReload: true,
        };
      }
      await this._loadConfiguration(config, configOptions);

      if (this.settings.boot.freeze === true && typeof config.freeze === 'function') config.freeze();

      // Application.js deliberately binds a lightweight proxy before providers
      // register. Hydrating this field preserves every reference to that proxy.
      this.app._configReal = config;
      bindValue(this.app, 'config', config, { replace: true, tags: ['config', 'foundation', 'rawnode'] });

      this._bindRuntimeSurface(config);
      this._bindApplicationHelpers(config);
      this._installGlobalHelper(config);
      this._bindCommands();

      installConfigStudio(this.app, {
        provider: this,
        config,
      });

      config.markSource?.('foundation-provider', {
        status: 'ready',
        profile: this.settings.profile,
        environment: this.settings.environment,
        dirs: this.settings.dirs,
        bootMode: this.snapshotMetadata ? 'snapshot' : 'files',
      });

      this.state = CONFIG_PROVIDER_STATES.REGISTERED;
      dispatch(resolveEvents(this.app), 'config:provider:registered', {
        environment: this.settings.environment,
        profile: this.settings.profile,
        dirs: this.settings.dirs,
        version: configVersion(config),
        hash: configHash(config),
        bootMode: this.snapshotMetadata ? 'snapshot' : 'files',
      });

      return this;
    } catch (error) {
      this._metrics.registerFailures += 1;
      this.lastError = safeError(error, {
        includeStack: !this.settings?.production && this.settings?.observability?.includeStackInDevelopment,
      });
      this.state = CONFIG_PROVIDER_STATES.FAILED;
      const failedConfig = this.config;
      await failedConfig?.close?.().catch?.(() => {});
      this.config = null;
      if (this.app?._configReal === failedConfig) this.app._configReal = this._previousConfigReal;
      this._restorePreviousConfigBinding(failedConfig);
      dispatch(resolveEvents(this.app), 'config:provider:failed', { phase: 'register', error: this.lastError });
      throw error;
    } finally {
      this._metrics.registerDurationMs = performance.now() - startedAt;
    }
  }

  async _loadConfiguration(config, configOptions) {
    const mode = this.settings.snapshot.mode;
    if (mode !== 'files') {
      try {
        await assertSnapshotPathAllowed(this.settings);
        const extension = path.extname(this.settings.snapshot.path || '').toLowerCase();
        if (extension !== '.json' && this.settings.snapshot.allowExecutable !== true) {
          throw new ConfigProviderError(
            'Executable JavaScript snapshots are disabled because they cannot be authenticated before module evaluation. Use a signed JSON snapshot or explicitly opt in.',
            {
              code: 'CONFIG_PROVIDER_EXECUTABLE_SNAPSHOT_DISABLED',
              phase: 'snapshot',
              details: { extension: extension || '(none)' },
            },
          );
        }
        const snapshot = await importSnapshot(this.settings.snapshot.path);
        this.snapshotMetadata = await verifySnapshot(snapshot, this.settings);
        this._evaluateCandidatePolicy(config, snapshot, { reason: 'snapshot' });
        const loaded = config.loadSnapshot?.(snapshot, { ...configOptions, watch: false });
        if (loaded !== true && !configLoaded(config)) {
          throw new ConfigProviderError('RawNode Config rejected the compiled snapshot.', {
            code: 'CONFIG_PROVIDER_SNAPSHOT_LOAD_REJECTED',
            phase: 'snapshot',
          });
        }
        this._metrics.snapshotBoots += 1;
        return;
      } catch (error) {
        if (mode === 'snapshot-required') throw error;
        this.snapshotMetadata = null;
        this._recordDiagnostic('warning', 'CONFIG_PROVIDER_SNAPSHOT_FALLBACK', error.message, {
          code: error.code,
        });
        log(resolveLogger(this.app), 'warn', '[Config] Compiled snapshot rejected; falling back to source files.', safeError(error));
      }
    }

    await config.boot(configOptions);
    this._metrics.fileBoots += 1;
  }

  async _registerExtensions(config) {
    const schemas = this.settings.core.schemas;
    if (schemas && typeof config.defineSchema === 'function') {
      const entries = Array.isArray(schemas)
        ? schemas
        : Object.entries(schemas).map(([namespace, schema]) => ({ namespace, schema }));
      for (const definition of entries) {
        if (!definition) continue;
        const namespace = definition.namespace || definition.name || '';
        const schema = definition.schema || definition.spec || definition;
        const options = definition.options || {};
        if (namespace && schema) config.defineSchema(namespace, schema, options);
      }
    }

    const providers = this.settings.core.secretProviders;
    if (providers && typeof config.registerSecretProvider === 'function') {
      const entries = providers instanceof Map ? providers.entries() : Object.entries(providers);
      for (const [name, provider] of entries) {
        config.registerSecretProvider(name, provider, { replace: true });
      }
    }

    for (const plugin of this.settings.core.plugins) {
      const installer = config.usePlugin || config.use;
      if (typeof installer === 'function') await installer.call(config, plugin);
    }
  }

  _createCandidatePolicyHook(config) {
    return Object.freeze({
      name: 'rawnode-config-provider-policy',
      afterCompile: ({ snapshot, reason = 'compile' } = {}) => {
        this._evaluateCandidatePolicy(config, snapshot, { reason });
      },
    });
  }

  _evaluateCandidatePolicy(config, snapshot, options = {}) {
    if (this.settings?.boot?.policyMode === 'off' || typeof config?.policyCheck !== 'function') {
      return Object.freeze({ ok: true, errors: Object.freeze([]), skipped: true });
    }

    let result;
    try {
      result = config.policyCheck(snapshot, {
        env: this.settings.environment,
        production: this.settings.production,
        application: this.settings.application,
      });
    } catch (error) {
      result = { ok: false, errors: [safeError(error)] };
    }

    const policy = Object.freeze({
      ok: result?.ok !== false,
      errors: Object.freeze((result?.errors || []).map((entry) => redact(entry))),
    });
    if (policy.ok) return policy;

    this._metrics.policyFailures += 1;
    const details = {
      reason: options.reason || 'compile',
      errors: policy.errors,
    };
    dispatch(resolveEvents(this.app), 'config:provider:candidate-policy-failed', details);

    if (this.settings.boot.policyMode === 'enforce') {
      throw new ConfigProviderError('Configuration candidate violates enforced policy.', {
        code: 'CONFIG_PROVIDER_CANDIDATE_POLICY_REJECTED',
        phase: 'policy',
        details,
      });
    }

    this._recordDiagnostic(
      'warning',
      'CONFIG_PROVIDER_CANDIDATE_POLICY_WARNING',
      'Configuration candidate violates advisory policy.',
      details,
    );
    return policy;
  }

  boot(context = {}) {
    if (this.state === CONFIG_PROVIDER_STATES.READY || this.state === CONFIG_PROVIDER_STATES.DEGRADED) {
      return Promise.resolve(this);
    }
    if (this.state === CONFIG_PROVIDER_STATES.CLOSED || this.state === CONFIG_PROVIDER_STATES.CLOSING) {
      return Promise.reject(new ConfigProviderError('A closed ConfigServiceProvider cannot be booted.', {
        code: 'CONFIG_PROVIDER_CLOSED',
        phase: 'boot',
      }));
    }
    if (this._bootPromise) return this._bootPromise;
    const operation = this._boot(context);
    this._bootPromise = operation;
    return operation.finally(() => {
      if (this._bootPromise === operation) this._bootPromise = null;
    });
  }

  async _boot(context = {}) {
    const startedAt = performance.now();
    this._metrics.bootTotal += 1;
    this.state = CONFIG_PROVIDER_STATES.BOOTING;

    try {
      if (!this.settings?.enabled) {
        this.state = CONFIG_PROVIDER_STATES.READY;
        return this;
      }
      if (!this.config || !configLoaded(this.config)) {
        throw new ConfigProviderError('Config provider entered boot without a loaded config runtime.', {
          code: 'CONFIG_PROVIDER_NOT_LOADED',
          phase: 'boot',
        });
      }
      if (context.signal?.aborted) throw context.signal.reason || new ConfigProviderError('Config provider boot was aborted.', {
        code: 'CONFIG_PROVIDER_ABORTED',
        phase: 'boot',
      });

      const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

      await this._runEnvironmentAudit();
      this._registerReadiness();
      if (startBackground) await this._startDistributedCoordinator();

      const policy = this.policy();
      if (policy.ok === false) {
        const error = new ConfigProviderError('Active configuration does not satisfy provider policy.', {
          code: 'CONFIG_PROVIDER_POLICY_REJECTED',
          phase: 'policy',
          details: { errors: policy.errors },
          recoverable: this.settings.boot.policyMode !== 'enforce',
        });
        if (this.settings.boot.policyMode === 'enforce') throw error;
        if (this.settings.boot.policyMode === 'warn') {
          this._recordDiagnostic('warning', error.code, error.message, error.details);
          log(resolveLogger(this.app), 'warn', '[Config] Production policy reported configuration issues.', {
            errors: policy.errors,
          });
        }
      }

      if (this.settings.boot.healthCheck === true) {
        const health = await withTimeout(
          this.health({ policy: true }),
          this.settings.readiness.timeoutMs,
          'RawNode Config boot health check',
        );
        if (!health.ok && this.settings.boot.failFast) {
          throw new ConfigProviderError('RawNode Config boot health check failed.', {
            code: 'CONFIG_PROVIDER_HEALTH_CHECK_FAILED',
            phase: 'boot',
            details: health,
          });
        }
      }

      const health = await this.health({ policy: true });
      this.state = health.status === 'ok'
        ? CONFIG_PROVIDER_STATES.READY
        : CONFIG_PROVIDER_STATES.DEGRADED;
      this.lastHealth = health;

      if (this.settings.boot.summary) {
        // log(resolveLogger(this.app), health.ok ? 'info' : 'warn', '[Config] Provider boot completed.', {
        //   state: this.state,
        //   environment: this.settings.environment,
        //   profile: this.settings.profile,
        //   dirs: this.settings.dirs,
        //   watch: this.settings.core.watch && startBackground,
        //   strict: this.settings.core.strict,
        //   bootMode: this.snapshotMetadata ? 'snapshot' : 'files',
        //   version: configVersion(this.config),
        //   hash: configHash(this.config)?.slice(0, 16),
        //   policy: health.policy?.ok === false ? 'degraded' : 'ok',
        // });
      }

      dispatch(resolveEvents(this.app), health.ok ? 'config:provider:ready' : 'config:provider:degraded', {
        health,
        diagnostics: this.diagnostics(),
      });
      return this;
    } catch (error) {
      this._metrics.bootFailures += 1;
      this.lastError = safeError(error, {
        includeStack: !this.settings?.production && this.settings?.observability?.includeStackInDevelopment,
      });
      this.state = this.settings?.boot?.failFast
        ? CONFIG_PROVIDER_STATES.FAILED
        : CONFIG_PROVIDER_STATES.DEGRADED;
      dispatch(resolveEvents(this.app), 'config:provider:failed', { phase: 'boot', error: this.lastError });
      if (this.settings?.boot?.failFast) throw error;
      log(resolveLogger(this.app), 'error', '[Config] Provider boot degraded.', this.lastError);
      return this;
    } finally {
      this._metrics.bootDurationMs = performance.now() - startedAt;
    }
  }

  reload(options = {}) {
    if (this.state === CONFIG_PROVIDER_STATES.CLOSED || this.state === CONFIG_PROVIDER_STATES.CLOSING) {
      return Promise.reject(new ConfigProviderError('A closed ConfigServiceProvider cannot reload configuration.', {
        code: 'CONFIG_PROVIDER_CLOSED',
        phase: 'reload',
      }));
    }
    if (this._reloadPromise) return this._reloadPromise;
    const operation = this._reload(options);
    this._reloadPromise = operation;
    return operation.finally(() => {
      if (this._reloadPromise === operation) this._reloadPromise = null;
    });
  }

  async _reload(options = {}) {
    if (!this.config || typeof this.config.reload !== 'function') {
      throw new ConfigProviderError('Config runtime does not support reload().', {
        code: 'CONFIG_PROVIDER_RELOAD_UNAVAILABLE',
        phase: 'reload',
      });
    }
    const startedAt = performance.now();
    const previousState = this.state;
    this.state = CONFIG_PROVIDER_STATES.RELOADING;
    this._metrics.reloadTotal += 1;

    try {
      const diff = await this.config.reload();
      const policy = options.policy === false ? { ok: true, errors: [] } : this.policy();
      if (!policy.ok && this.settings.boot.policyMode === 'enforce') {
        throw new ConfigProviderError('Reloaded configuration violates production policy.', {
          code: 'CONFIG_PROVIDER_RELOAD_POLICY_REJECTED',
          phase: 'reload',
          details: { errors: policy.errors },
        });
      }
      const changedPaths = Object.keys(diff || {});
      this._metrics.lastReloadAt = new Date().toISOString();
      this._metrics.lastReloadChangedPaths = changedPaths.length;
      this.state = policy.ok ? CONFIG_PROVIDER_STATES.READY : CONFIG_PROVIDER_STATES.DEGRADED;
      return Object.freeze({
        ok: true,
        state: this.state,
        changedPaths: Object.freeze(changedPaths),
        diff: redact(diff || {}),
        version: configVersion(this.config),
        hash: configHash(this.config),
        policy,
      });
    } catch (error) {
      this._metrics.reloadFailures += 1;
      this.lastError = safeError(error);
      this.state = previousState === CONFIG_PROVIDER_STATES.READY
        ? CONFIG_PROVIDER_STATES.DEGRADED
        : previousState;
      dispatch(resolveEvents(this.app), 'config:provider:reload-failed', { error: this.lastError });
      throw error;
    } finally {
      this._metrics.reloadDurationMs = performance.now() - startedAt;
    }
  }

  policy(options = {}) {
    if (!this.config || typeof this.config.policyCheck !== 'function') {
      return Object.freeze({ ok: true, errors: Object.freeze([]), unavailable: true });
    }
    try {
      const result = this.config.policyCheck(undefined, {
        env: this.settings.environment,
        production: options.production ?? this.settings.production,
        application: this.settings.application,
        ...options,
      });
      return Object.freeze({
        ok: result?.ok !== false,
        errors: Object.freeze((result?.errors || []).map((item) => redact(item))),
      });
    } catch (error) {
      return Object.freeze({
        ok: false,
        errors: Object.freeze([safeError(error)]),
      });
    }
  }

  async health(options = {}) {
    this._metrics.healthChecks += 1;
    const runtimeHealth = this._runtimeHealth();
    const policy = options.policy === false ? { ok: true, errors: [] } : this.policy(options);
    const loaded = this.settings?.enabled === false || configLoaded(this.config);
    const closed = this.state === CONFIG_PROVIDER_STATES.CLOSED;
    const failed = this.state === CONFIG_PROVIDER_STATES.FAILED;
    const policyRequired = this.settings?.boot?.policyMode === 'enforce';
    const runtimeFailed = runtimeHealth?.ok === false
      || runtimeHealth?.status === 'failed'
      || runtimeHealth?.status === 'closed';
    const runtimeDegraded = runtimeHealth?.status === 'degraded';
    const envAuditDegraded = this.settings?.envAudit?.enabled === true && !!this.envAudit && (
      this.envAudit.ok === false
      || blockingEnvironmentWarnings(this.envAudit, this.settings.envAudit).length > 0
      || Number(this.envAudit?.counts?.errors || 0) > 0
    );
    const ok = !closed && !failed && loaded && !runtimeFailed && (!policyRequired || policy.ok);
    const advisoryDegraded = runtimeDegraded || envAuditDegraded || policy.ok === false;
    const status = closed
      ? 'closed'
      : failed
        ? 'failed'
        : ok && !advisoryDegraded
          ? 'ok'
          : 'degraded';

    const result = Object.freeze({
      ok,
      status,
      state: this.state,
      loaded,
      enabled: this.settings?.enabled !== false,
      environment: this.settings?.environment,
      profile: this.settings?.profile,
      version: configVersion(this.config),
      hash: configHash(this.config),
      policy,
      runtime: runtimeHealth,
      snapshot: this.snapshotMetadata,
      lastKnownGood: redact(this.config?.lastKnownGood?.() || null),
      lastError: this.lastError,
      envAudit: this.envAudit ? {
        ok: this.envAudit.ok,
        counts: this.envAudit.counts,
        duplicateCount: this.envAudit.duplicateCount,
        literalSecretCount: this.envAudit.literalSecretCount,
      } : null,
      diagnostics: this.diagnostics({ limit: 64 }),
      checkedAt: new Date().toISOString(),
    });
    this.lastHealth = result;
    return result;
  }

  async readiness(options = {}) {
    const health = await this.health(options);
    return Object.freeze({
      ...health,
      ok: health.ok && health.loaded,
      kind: 'readiness',
    });
  }

  async liveness(options = {}) {
    const runtime = this._runtimeHealth();
    const ok = this.state !== CONFIG_PROVIDER_STATES.CLOSED
      && this.state !== CONFIG_PROVIDER_STATES.FAILED
      && runtime?.status !== 'closed';
    return Object.freeze({
      ok,
      kind: 'liveness',
      status: ok ? 'ok' : 'failed',
      state: this.state,
      loaded: configLoaded(this.config),
      version: configVersion(this.config),
      hash: configHash(this.config),
      lastError: this.lastError,
      checkedAt: new Date().toISOString(),
      metadata: redact(options.metadata || null),
    });
  }

  _runtimeHealth() {
    try {
      if (typeof this.config?.health === 'function') return redact(this.config.health());
      if (typeof this.config?.enterprise?.health === 'function') return redact(this.config.enterprise.health());
    } catch (error) {
      return { status: 'degraded', error: safeError(error) };
    }
    return { status: configLoaded(this.config) ? 'ok' : 'degraded' };
  }

  diagnostics(options = {}) {
    const limit = Math.max(0, parseInteger(options.limit, 256, { min: 0 }));
    const providerDiagnostics = Array.isArray(this._diagnostics)
      ? (limit ? this._diagnostics.slice(-limit) : this._diagnostics.slice())
      : [];
    let runtimeDiagnostics = [];
    try {
      runtimeDiagnostics = typeof this.config?.diagnostics === 'function'
        ? this.config.diagnostics({ limit })
        : [];
    } catch {}
    return Object.freeze([
      ...providerDiagnostics.map((entry) => Object.freeze(redact(entry))),
      ...(Array.isArray(runtimeDiagnostics)
        ? runtimeDiagnostics.map((entry) => Object.freeze(redact(entry)))
        : []),
    ]);
  }

  snapshot() {
    return Object.freeze({
      provider: {
        state: this.state,
        settings: this.settings ? publicSettings(this.settings) : null,
        lastError: this.lastError,
        snapshot: this.snapshotMetadata,
      },
      runtime: this._runtimeHealth(),
      metrics: this.metrics(),
    });
  }

  metrics() {
    let runtime = null;
    try {
      runtime = typeof this.config?.metrics === 'function'
        ? this.config.metrics()
        : this.config?.enterprise?.metrics?.snapshot?.();
    } catch {}
    return Object.freeze({
      provider: Object.freeze({
        ...this._metrics,
        uptimeMs: Date.now() - this._metrics.createdAt,
      }),
      runtime: redact(runtime),
    });
  }

  prometheus(prefix = this.settings?.observability?.metricsPrefix || 'rawnode_config_provider') {
    const normalized = prometheusPrefix(prefix);
    const metrics = this._metrics;
    const state = prometheusLabel(this.state);
    const profile = prometheusLabel(this.settings?.profile || 'unknown');
    const environment = prometheusLabel(this.settings?.environment || 'unknown');
    const lines = [
      `# HELP ${normalized}_info RawNode Config provider identity and lifecycle state.`,
      `# TYPE ${normalized}_info gauge`,
      `${normalized}_info{state="${state}",profile="${profile}",environment="${environment}"} 1`,
      `# TYPE ${normalized}_register_total counter`,
      `${normalized}_register_total ${metrics.registerTotal}`,
      `# TYPE ${normalized}_register_failures_total counter`,
      `${normalized}_register_failures_total ${metrics.registerFailures}`,
      `# TYPE ${normalized}_boot_total counter`,
      `${normalized}_boot_total ${metrics.bootTotal}`,
      `# TYPE ${normalized}_boot_failures_total counter`,
      `${normalized}_boot_failures_total ${metrics.bootFailures}`,
      `# TYPE ${normalized}_reload_total counter`,
      `${normalized}_reload_total ${metrics.reloadTotal}`,
      `# TYPE ${normalized}_reload_failures_total counter`,
      `${normalized}_reload_failures_total ${metrics.reloadFailures}`,
      `# TYPE ${normalized}_health_checks_total counter`,
      `${normalized}_health_checks_total ${metrics.healthChecks}`,
      `# TYPE ${normalized}_policy_failures_total counter`,
      `${normalized}_policy_failures_total ${metrics.policyFailures}`,
      `# TYPE ${normalized}_env_audit_errors_total counter`,
      `${normalized}_env_audit_errors_total ${metrics.envAuditErrors}`,
      `# TYPE ${normalized}_snapshot_boots_total counter`,
      `${normalized}_snapshot_boots_total ${metrics.snapshotBoots}`,
      `# TYPE ${normalized}_file_boots_total counter`,
      `${normalized}_file_boots_total ${metrics.fileBoots}`,
      `# TYPE ${normalized}_register_duration_ms gauge`,
      `${normalized}_register_duration_ms ${Number(metrics.registerDurationMs || 0).toFixed(3)}`,
      `# TYPE ${normalized}_boot_duration_ms gauge`,
      `${normalized}_boot_duration_ms ${Number(metrics.bootDurationMs || 0).toFixed(3)}`,
      `# TYPE ${normalized}_reload_duration_ms gauge`,
      `${normalized}_reload_duration_ms ${Number(metrics.reloadDurationMs || 0).toFixed(3)}`,
      `# TYPE ${normalized}_close_duration_ms gauge`,
      `${normalized}_close_duration_ms ${Number(metrics.closeDurationMs || 0).toFixed(3)}`,
      `# TYPE ${normalized}_last_reload_changed_paths gauge`,
      `${normalized}_last_reload_changed_paths ${metrics.lastReloadChangedPaths}`,
    ];
    try {
      const runtimeText = this.config?.metricsText?.('rawnode_config');
      if (runtimeText) lines.push(String(runtimeText).trimEnd());
    } catch {}
    return `${lines.join('\n')}\n`;
  }

  async doctor(options = {}) {
    const diagnostics = [];
    const add = (level, code, message, details = undefined) => diagnostics.push({ level, code, message, details: redact(details) });
    const config = this.config;

    if (!configLoaded(config)) add('error', 'CONFIG_PROVIDER_NOT_LOADED', 'The configuration runtime is not loaded.');
    for (const method of REQUIRED_CONFIG_METHODS) {
      if (typeof config?.[method] !== 'function') add('error', 'CONFIG_PROVIDER_CONTRACT_MISSING', `Config method is missing: ${method}`);
    }
    if (this.settings?.production && this.settings.profile !== 'production') {
      add('warning', 'CONFIG_PROVIDER_PRODUCTION_PROFILE_COMPAT', 'Production is running a compatibility config profile. Migrate deliberately before enforcing production profile.');
    }
    if (this.settings?.production && this.settings.core.watch) add('error', 'CONFIG_PROVIDER_PRODUCTION_WATCH', 'Config file watching should be disabled in production.');
    if (this.settings?.core.envOverlay && !this.settings.core.envOverlayPrefix) {
      add('warning', 'CONFIG_PROVIDER_ENV_OVERLAY_UNSCOPED', 'Environment overlay is enabled without a prefix; every process environment key is eligible for overlay.');
    }
    if (this.settings?.production && this.settings.core.allowSet) add('error', 'CONFIG_PROVIDER_RUNTIME_MUTATION_ENABLED', 'Unrestricted runtime mutation is enabled in production.');
    if (this.settings?.lastKnownGood.enabled && this.settings.lastKnownGood.requireSignature && !this.settings.lastKnownGood.hmacKey) {
      add('error', 'CONFIG_PROVIDER_LKG_KEY_MISSING', 'Last-known-good signatures are required but no HMAC key is configured.');
    }
    if (this.settings?.enterprise.patch.requireSignature
      && !this.settings.enterprise.patch.hmacKey
      && !this.settings.enterprise.patch.publicKey) {
      add('error', 'CONFIG_PROVIDER_PATCH_KEY_MISSING', 'Signed config patches are required but no verification key is configured.');
    }
    if (this.settings?.snapshot.mode === 'snapshot-required' && !this.snapshotMetadata) {
      add('error', 'CONFIG_PROVIDER_SNAPSHOT_REQUIRED_NOT_LOADED', 'Snapshot-required mode did not load a verified snapshot.');
    }
    if (
      this.settings?.snapshot.path
      && path.extname(this.settings.snapshot.path).toLowerCase() !== '.json'
      && this.settings.snapshot.allowExecutable !== true
    ) {
      add(
        'error',
        'CONFIG_PROVIDER_EXECUTABLE_SNAPSHOT_DISABLED',
        'Executable snapshots are disabled; generate a signed JSON snapshot for production boot.',
      );
    }

    const envAudit = options.envAudit === true
      ? await this._auditEnvironment({ production: options.production ?? this.settings?.production })
      : this.envAudit;
    if (envAudit?.diagnostics) diagnostics.push(...envAudit.diagnostics.map((entry) => redact(entry)));

    const policy = this.policy({ production: options.production ?? this.settings?.production });
    for (const issue of policy.errors || []) add('error', issue.code || 'CONFIG_POLICY_ERROR', issue.message || 'Configuration policy error.', issue);
    diagnostics.push(...this.diagnostics({ limit: 256 }));

    const counts = {
      errors: diagnostics.filter((entry) => entry.level === 'error').length,
      warnings: diagnostics.filter((entry) => entry.level === 'warning').length,
      info: diagnostics.filter((entry) => entry.level === 'info').length,
    };
    return Object.freeze({
      ok: counts.errors === 0,
      state: this.state,
      counts: Object.freeze(counts),
      health: await this.health({ policy: true }),
      settings: this.settings ? publicSettings(this.settings) : null,
      diagnostics: Object.freeze(diagnostics.map((entry) => Object.freeze(redact(entry)))),
      publicSurface: typeof config?.publicSurface === 'function' ? config.publicSurface() : null,
    });
  }

  async _runEnvironmentAudit(options = {}) {
    if (!this.settings.envAudit.enabled) return null;
    if (this.envAudit && options.force !== true) return this.envAudit;
    const audit = await this._auditEnvironment({ production: this.settings.production });
    this.envAudit = audit;
    this._metrics.envAuditErrors += Number(audit?.counts?.errors || 0);
    const blockingWarnings = blockingEnvironmentWarnings(audit, this.settings.envAudit);
    const warningCount = blockingWarnings.length;
    const errorCount = Number(audit?.counts?.errors || 0);
    const rejected = audit?.ok === false
      || (this.settings.envAudit.failOnWarnings === true && warningCount > 0);
    if (rejected) {
      dispatch(resolveEvents(this.app), 'config:provider:env-audit-failed', {
        counts: audit.counts,
        diagnostics: audit.diagnostics,
      });
      if (this.settings.envAudit.failOnError || this.settings.envAudit.failOnWarnings) {
        throw new ConfigProviderError('Environment audit failed.', {
          code: 'CONFIG_PROVIDER_ENV_AUDIT_FAILED',
          phase: 'environment',
          details: {
            counts: audit.counts,
            diagnostics: audit.diagnostics,
            blockingWarnings,
            failOnError: this.settings.envAudit.failOnError,
            failOnWarnings: this.settings.envAudit.failOnWarnings,
            errorCount,
            warningCount,
          },
        });
      }
    }
    return audit;
  }

  async _auditEnvironment(options = {}) {
    if (typeof RawConfig.auditEnvFile !== 'function') {
      return Object.freeze({
        ok: true,
        unavailable: true,
        counts: Object.freeze({ errors: 0, warnings: 0, info: 0 }),
        diagnostics: Object.freeze([]),
      });
    }
    try {
      return await RawConfig.auditEnvFile(this.settings.envAudit.path, {
        production: options.production === true,
        duplicatePolicy: this.settings.envAudit.duplicatePolicy,
        assumeShared: false,
      });
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return Object.freeze({
          ok: true,
          missing: true,
          counts: Object.freeze({ errors: 0, warnings: 1, info: 0 }),
          diagnostics: Object.freeze([{
            level: 'warning',
            code: 'CONFIG_PROVIDER_ENV_FILE_MISSING',
            message: 'Environment file is not present; deployment-time injection may be in use.',
          }]),
        });
      }
      throw new ConfigProviderError('Environment audit could not read the configured file.', {
        code: 'CONFIG_PROVIDER_ENV_AUDIT_READ_FAILED',
        phase: 'environment',
        cause: error,
        details: { path: this.settings.envAudit.path },
      });
    }
  }

  async _startDistributedCoordinator() {
    if (!this.settings.distributed.enabled) return null;
    if (this.coordinator) return this.coordinator;
    const Coordinator = RawConfig.DistributedConfigCoordinator;
    if (typeof Coordinator !== 'function') {
      const error = new ConfigProviderError('RawNode Config distributed coordinator is not exported by the active config module.', {
        code: 'CONFIG_PROVIDER_COORDINATOR_UNAVAILABLE',
        phase: 'distributed',
      });
      if (this.settings.distributed.required) throw error;
      this._recordDiagnostic('warning', error.code, error.message);
      return null;
    }

    const transport = safeResolve(this.app, this.settings.distributed.transportBinding, null);
    if (!transport) {
      const error = new ConfigProviderError(`Distributed config transport binding is unavailable: ${this.settings.distributed.transportBinding}`, {
        code: 'CONFIG_PROVIDER_COORDINATOR_TRANSPORT_MISSING',
        phase: 'distributed',
      });
      if (this.settings.distributed.required) throw error;
      this._recordDiagnostic('warning', error.code, error.message);
      return null;
    }

    try {
      const coordinator = new Coordinator(this.config, transport, {
        channel: this.settings.distributed.channel,
        nodeId: this.settings.distributed.nodeId,
        policy: this.settings.distributed.policy,
        quorum: this.settings.distributed.quorum,
        timeoutMs: this.settings.distributed.timeoutMs,
      });
      coordinator.on?.('error', (error) => {
        this.lastError = safeError(error);
        dispatch(resolveEvents(this.app), 'config:provider:coordinator-error', { error: this.lastError });
      });
      await coordinator.start();
      this.coordinator = coordinator;
      bindValue(this.app, 'config.coordinator', coordinator, { replace: true, tags: ['config', 'cluster', 'rollout'] });
      bindSingleton(this.app, 'config.rollout', () => (envelope, options = {}) => coordinator.propose(envelope, options), { replace: true });
      return coordinator;
    } catch (error) {
      if (this.settings.distributed.required) throw error;
      this._recordDiagnostic('warning', 'CONFIG_PROVIDER_COORDINATOR_START_FAILED', error.message, safeError(error));
      return null;
    }
  }

  _bindRuntimeSurface(config) {
    const service = config._service || config.core || config;
    const runtime = config.enterprise || service.enterprise || null;
    const kernel = runtime?.kernel || null;
    const healthCheck = new ConfigHealthCheck(this);
    const middleware = new ConfigContextMiddleware(config, this.settings.requestContext);

    bindValue(this.app, 'config.provider', this, { replace: true, tags: ['config', 'provider'] });
    bindValue(this.app, 'config.service', service, { replace: true, tags: ['config', 'runtime'] });
    bindValue(this.app, 'config.manager', config, { replace: true, tags: ['config', 'runtime'] });
    if (runtime) bindValue(this.app, 'config.runtime', runtime, { replace: true, tags: ['config', 'enterprise'] });
    if (kernel) bindValue(this.app, 'config.kernel', kernel, { replace: true, tags: ['config', 'enterprise', 'kernel'] });
    if (runtime?.schemas || service.schemaRegistry) bindValue(this.app, 'config.schemas', runtime?.schemas || service.schemaRegistry, { replace: true });
    if (runtime?.secrets || service.secretManager) bindValue(this.app, 'config.secrets', runtime?.secrets || service.secretManager, { replace: true });
    bindValue(this.app, 'config.settings', publicSettings(this.settings), { replace: true });

    bindValue(this.app, 'config.health.check', healthCheck, {
      replace: true,
      tags: ['config', 'health.check', 'readiness.check', 'liveness.check'],
    });
    bindValue(this.app, 'health.config', healthCheck, { replace: false });
    bindSingleton(this.app, 'config.health', () => (options = {}) => this.health(options), { replace: true });
    bindSingleton(this.app, 'config.readiness', () => (options = {}) => this.readiness(options), { replace: true });
    bindSingleton(this.app, 'config.liveness', () => (options = {}) => this.liveness(options), { replace: true });
    bindSingleton(this.app, 'config.reload', () => (options = {}) => this.reload(options), { replace: true });
    bindSingleton(this.app, 'config.metrics', () => () => this.metrics(), { replace: true });
    bindSingleton(this.app, 'config.prometheus', () => (prefix) => this.prometheus(prefix), { replace: true });
    bindSingleton(this.app, 'config.diagnostics', () => (options = {}) => this.diagnostics(options), { replace: true });
    bindSingleton(this.app, 'config.doctor', () => (options = {}) => this.doctor(options), { replace: true });
    bindSingleton(this.app, 'config.snapshot', () => () => config.toJSON?.(true) || redact(config.snapshot()), { replace: true });
    bindSingleton(this.app, 'config.explain', () => (key) => config.explain?.(key), { replace: true });
    bindSingleton(this.app, 'config.transaction', () => (...args) => config.transaction?.(...args), { replace: true });
    bindSingleton(this.app, 'config.forTenant', () => (tenantId) => config.forTenant?.(tenantId), { replace: true });
    bindSingleton(this.app, 'config.forRequest', () => (request) => config.forRequest?.(request), { replace: true });

    bindValue(this.app, 'config.middleware.context', middleware, { replace: true, tags: ['config', 'middleware'] });
    bindValue(this.app, 'middleware.config.context', middleware, { replace: false });
    bindValue(this.app, 'middleware.config', middleware, { replace: false });

    if (typeof RawConfig.DistributedConfigCoordinator === 'function') {
      bindSingleton(this.app, 'config.coordinator.factory', () => (transport, options = {}) => (
        new RawConfig.DistributedConfigCoordinator(config, transport, options)
      ), { replace: true, tags: ['config', 'factory', 'cluster'] });
    }
  }

  _bindApplicationHelpers(config) {
    const app = this.app;
    this._installApplicationHelper('configNamespace', (namespace = '') => config.namespace?.(namespace) || config(namespace));
    this._installApplicationHelper('configSnapshot', (redacted = true) => redacted ? config.toJSON?.(true) : config.snapshot());
    this._installApplicationHelper('configHealth', (options = {}) => this.health(options));
    this._installApplicationHelper('configReload', (options = {}) => this.reload(options));
    this._installApplicationHelper('configForTenant', (tenantId) => config.forTenant?.(tenantId));
    this._installApplicationHelper('configForRequest', (request) => config.forRequest?.(request));
    this._installApplicationHelper('configTransaction', (...args) => config.transaction?.(...args));
    return app;
  }

  _installApplicationHelper(name, helper) {
    const app = this.app;
    if (!app || typeof app[name] === 'function') return false;
    const hadOwn = Object.prototype.hasOwnProperty.call(app, name);
    this._applicationHelpers.push({ name, hadOwn, previous: app[name] });
    Object.defineProperty(app, name, {
      configurable: true,
      enumerable: false,
      writable: true,
      value: helper,
    });
    return true;
  }

  _restoreApplicationHelpers() {
    const app = this.app;
    for (let index = this._applicationHelpers.length - 1; index >= 0; index -= 1) {
      const record = this._applicationHelpers[index];
      try {
        if (record.hadOwn) app[record.name] = record.previous;
        else delete app[record.name];
      } catch {
        // Application teardown must continue even when a host object is sealed.
      }
    }
    this._applicationHelpers.length = 0;
  }

  _restorePreviousConfigBinding(currentConfig) {
    if (!currentConfig) return false;
    let current = null;
    try { current = safeResolve(this.app, 'config', null); }
    catch { return false; }
    if (current !== currentConfig) return false;

    try {
      if (this._hadPreviousConfigBinding && this._previousConfigBinding) {
        bindValue(this.app, 'config', this._previousConfigBinding, { replace: true });
        return true;
      }
      const container = this.app?.container || this.app;
      if (typeof container?.forget === 'function') return container.forget('config') === true;
    } catch (error) {
      this._recordDiagnostic(
        'info',
        'CONFIG_PROVIDER_PREVIOUS_BINDING_NOT_RESTORED',
        'The previous config binding could not be restored.',
        safeError(error),
      );
    }
    return false;
  }

  _installGlobalHelper(config) {
    if (!this.settings.global.enabled) return;
    if (globalThis.config !== undefined && this.settings.global.replace !== true) return;

    this._previousGlobalConfig = globalThis.config;
    const helper = function configHelper(key, fallback) {
      return config.get(key, fallback);
    };
    for (const method of GLOBAL_HELPER_METHODS) {
      if (typeof config[method] !== 'function') continue;
      Object.defineProperty(helper, method, {
        value: config[method].bind(config),
        enumerable: false,
        configurable: true,
      });
    }
    Object.defineProperties(helper, {
      raw: { value: config, enumerable: false },
      facade: { value: config, enumerable: false },
      service: { value: config._service || config.core || config, enumerable: false },
      provider: { value: this, enumerable: false },
      [Symbol.toStringTag]: { value: 'RawNodeGlobalConfig', enumerable: false },
    });
    globalThis.config = helper;
    this._globalHelper = helper;
  }

  _bindCommands() {
    if (!this.settings.commands.enabled) return;
    const bindings = [
      ['command.config.doctor', () => new ConfigDoctorCommand(this)],
      ['command.config.show', () => new ConfigShowCommand(this)],
      ['command.config.reload', () => new ConfigReloadCommand(this)],
      ['command.config.policy', () => new ConfigPolicyCommand(this)],
      ['command.config.metrics', () => new ConfigMetricsCommand(this)],
    ];
    for (const [key, factory] of bindings) {
      bindSingleton(this.app, key, factory, { replace: true, tags: ['console.command', 'config.command'] });
    }
  }

  _registerReadiness() {
    if (!this.settings.readiness.enabled || this._readinessRegistry) return;
    const registry = safeResolve(this.app, 'app.readiness', null);
    if (!registry || typeof registry.register !== 'function') return;
    const name = 'config';
    registry.register(name, () => this.readiness(), {
      critical: this.settings.readiness.critical,
      timeoutMs: this.settings.readiness.timeoutMs,
      tags: ['readiness', 'liveness', 'config', 'foundation'],
    });
    this._readinessRegistry = registry;
    this._readinessName = name;
  }

  _wireConfigEvents(config) {
    const logger = resolveLogger(this.app);
    const bindings = {
      reloaded: (diff = {}) => {
        const changedPaths = Object.keys(diff || {});
        if (this.settings?.observability?.logReloads) {
          log(logger, 'info', '[Config] Reload committed.', {
            changedPaths: changedPaths.length,
            version: configVersion(config),
            hash: configHash(config)?.slice(0, 16),
          });
        }
        dispatch(resolveEvents(this.app), 'config:reloaded', { changedPaths, diff });
      },
      reloadRejected: (payload = {}) => {
        this.lastError = safeError(payload.error || payload);
        dispatch(resolveEvents(this.app), 'config:reload-rejected', {
          error: this.lastError,
          retainedVersion: payload.retainedVersion,
          retainedHash: payload.retainedHash,
        });
      },
      'enterprise:commit': (result = {}) => dispatch(resolveEvents(this.app), 'config:commit', result),
      'config:recovered': (metadata = {}) => dispatch(resolveEvents(this.app), 'config:recovered', metadata),
      'config:secret:resolved': (metadata = {}) => dispatch(resolveEvents(this.app), 'config:secret:resolved', metadata),
      'config:secret:rotated': (metadata = {}) => dispatch(resolveEvents(this.app), 'config:secret:rotated', metadata),
      closed: () => dispatch(resolveEvents(this.app), 'config:closed', {}),
      error: (error) => {
        this.lastError = safeError(error, {
          includeStack: !this.settings?.production && this.settings?.observability?.includeStackInDevelopment,
        });
        dispatch(resolveEvents(this.app), 'config:error', { error: this.lastError });
        log(logger, 'error', '[Config] Runtime error.', this.lastError);
      },
    };

    for (const [event, listener] of Object.entries(bindings)) {
      if (typeof config.on !== 'function') continue;
      config.on(event, listener);
      this._eventBindings.push({ event, listener });
    }
  }

  _removeConfigEvents() {
    if (!this.config) return;
    for (const { event, listener } of this._eventBindings.splice(0)) {
      try { this.config.off?.(event, listener); }
      catch { try { this.config.removeListener?.(event, listener); } catch {} }
    }
  }

  _recordDiagnostic(level, code, message, details = undefined) {
    if (!this._diagnostics) this._diagnostics = [];
    this._diagnostics.push(Object.freeze({
      level,
      code,
      message,
      details: redact(details),
      at: new Date().toISOString(),
    }));
    if (this._diagnostics.length > 512) this._diagnostics.shift();
  }

  _assertConfigModuleContract() {
    if (typeof RawConfig.createConfig !== 'function') {
      throw new ConfigProviderError('#config must export createConfig().', {
        code: 'CONFIG_PROVIDER_MODULE_CONTRACT_INVALID',
        phase: 'register',
      });
    }
  }

  _assertConfigInstanceContract(config) {
    const missing = REQUIRED_CONFIG_METHODS.filter((method) => typeof config?.[method] !== 'function');
    if (missing.length) {
      throw new ConfigProviderError('The created config facade does not satisfy the Foundation contract.', {
        code: 'CONFIG_PROVIDER_INSTANCE_CONTRACT_INVALID',
        phase: 'register',
        details: { missing },
      });
    }
  }

  _bindDisabledProvider() {
    const inert = Object.freeze({
      get: (_key, fallback) => fallback,
      has: () => false,
      snapshot: () => ({}),
      toJSON: () => ({}),
      health: () => ({ ok: true, status: 'disabled', loaded: false }),
      close: async () => inert,
    });
    this.config = inert;
    this.app._configReal = inert;
    bindValue(this.app, 'config', inert, { replace: true, tags: ['config', 'disabled'] });
    bindValue(this.app, 'config.provider', this, { replace: true });
  }

  teardown(context = {}) {
    if (this._teardownPromise) return this._teardownPromise;
    const operation = this._teardown(context);
    this._teardownPromise = operation;
    return operation.finally(() => {
      if (this._teardownPromise === operation) this._teardownPromise = null;
    });
  }

  async _teardown(_context = {}) {
    if (this.state === CONFIG_PROVIDER_STATES.CLOSED) return this;
    const startedAt = performance.now();
    this.state = CONFIG_PROVIDER_STATES.CLOSING;
    const errors = [];
    const closingConfig = this.config;

    try {
      if (this._readinessRegistry && this._readinessName) {
        try { this._readinessRegistry.unregister?.(this._readinessName); }
        catch (error) { errors.push(error); }
      }
      this._readinessRegistry = null;
      this._readinessName = null;

      try { await this.configStudio?.close?.(); }
      catch (error) { errors.push(error); }
      this.configStudio = null;

      try { await this.coordinator?.close?.(); }
      catch (error) { errors.push(error); }
      this.coordinator = null;

      this._removeConfigEvents();
      try {
        await withTimeout(
          this.config?.close?.(),
          parseInteger(firstDefined(
            this.options.closeTimeoutMs,
            process.env.RAWNODE_CONFIG_PROVIDER_CLOSE_TIMEOUT_MS,
            10_000,
          ), 10_000, { min: 100 }),
          'RawNode Config provider close',
        );
      } catch (error) {
        errors.push(error);
      }

      if (globalThis.config === this._globalHelper) {
        if (this._previousGlobalConfig === undefined) delete globalThis.config;
        else globalThis.config = this._previousGlobalConfig;
      }
      this._globalHelper = null;
      this._previousGlobalConfig = undefined;
      this._restoreApplicationHelpers();

      if (this.app?._configReal === closingConfig) this.app._configReal = this._previousConfigReal;
      this._restorePreviousConfigBinding(closingConfig);
      this.state = errors.length ? CONFIG_PROVIDER_STATES.DEGRADED : CONFIG_PROVIDER_STATES.CLOSED;
      dispatch(resolveEvents(this.app), 'config:provider:stopped', {
        errors: errors.map((error) => safeError(error)),
      });

      if (errors.length) {
        const aggregate = new AggregateError(errors, 'Config provider teardown completed with errors.');
        aggregate.code = 'CONFIG_PROVIDER_TEARDOWN_FAILED';
        throw aggregate;
      }
      return this;
    } finally {
      this._metrics.closeDurationMs = performance.now() - startedAt;
    }
  }

  close(options = {}) { return this.teardown(options); }
  async [Symbol.asyncDispose]() { await this.teardown(); }
}

export default ConfigServiceProvider;
