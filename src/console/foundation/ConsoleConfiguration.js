'use strict';

import path from 'node:path';
import { resolveConsoleCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { ConsoleError } from '../errors/ConsoleError.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const DUPLICATE_POLICIES = new Set(['ignore', 'replace', 'priority', 'error']);
const OUTPUT_FORMATS = new Set(['auto', 'ansi', 'plain', 'json', 'jsonl', 'prometheus']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function plain(value) { return isPlainObject(value) ? value : {}; }
function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}
function integer(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}
function list(value, fallback = []) {
  if (value == null || value === '') return [...fallback];
  const source = Array.isArray(value) ? value.flat(Infinity) : String(value).split(',');
  return Array.from(new Set(source.map((entry) => String(entry).trim()).filter(Boolean)));
}
function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const output = {};
    for (const [key, item] of Object.entries(value)) output[key] = clone(item);
    return output;
  }
  return value;
}
function deepMerge(base, ...overlays) {
  const output = clone(isPlainObject(base) ? base : {});
  for (const overlay of overlays) {
    if (!isPlainObject(overlay)) continue;
    for (const [key, value] of Object.entries(overlay)) {
      if (value === undefined) continue;
      output[key] = isPlainObject(value) && isPlainObject(output[key])
        ? deepMerge(output[key], value)
        : clone(value);
    }
  }
  return output;
}
function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}
function deepGet(value, key, fallback = undefined) {
  if (!key) return value;
  let cursor = value;
  for (const part of String(key).split('.').filter(Boolean)) {
    if (!cursor || typeof cursor !== 'object' || !(part in cursor)) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}
function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key, fallback);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return deepGet(config, key, fallback);
}
function absolute(root, value, fallback) {
  const selected = String(value || fallback || '').trim();
  return path.isAbsolute(selected) ? path.normalize(selected) : path.resolve(root, selected);
}
function validatePolicy(value, key) {
  const normalized = String(value || 'priority').toLowerCase();
  if (!DUPLICATE_POLICIES.has(normalized)) {
    throw new ConsoleError(`Invalid console ${key} [${normalized}].`, {
      code: 'CONSOLE_CONFIGURATION_INVALID',
      details: { key, value: normalized, supported: [...DUPLICATE_POLICIES] },
    });
  }
  return normalized;
}
function validateFormat(value) {
  const normalized = String(value || 'auto').toLowerCase();
  if (!OUTPUT_FORMATS.has(normalized)) {
    throw new ConsoleError(`Invalid console output format [${normalized}].`, {
      code: 'CONSOLE_CONFIGURATION_INVALID',
      details: { key: 'io.format', value: normalized, supported: [...OUTPUT_FORMATS] },
    });
  }
  return normalized;
}
function normalizeLegacyShape(input) {
  const source = deepMerge({}, input);
  const output = plain(source.output);
  const observability = plain(source.observability);
  const execution = plain(source.execution);
  const manifest = plain(source.manifest);
  const audit = plain(source.audit);

  source.io = deepMerge({
    format: output.format,
    color: output.colors,
    maxCapturedBytes: output.maxCaptureBytes,
    captureMachineOutput: output.captureMachineOutput,
  }, source.io);
  source.metrics = deepMerge({
    enabled: observability.metrics ?? observability.enabled,
    prefix: observability.prefix,
    historyLimit: observability.historyLimit,
    slowMs: observability.slowMs,
  }, source.metrics);
  source.flightRecorder = deepMerge({
    enabled: observability.enabled,
    limit: observability.historyLimit,
  }, source.flightRecorder);
  source.signals = deepMerge({ enabled: execution.signals }, source.signals);
  source.manifest = deepMerge({ requireIntegrity: manifest.strictIntegrity }, source.manifest);
  source.audit = deepMerge({ historyLimit: audit.memoryLimit }, source.audit);
  return source;
}

export const CONSOLE_DEFAULTS = deepFreeze({
  enabled: true,
  profile: 'compat',
  env: 'development',
  failFast: false,
  bootSummary: false,
  exposeAppHelpers: true,
  exactMatch: true,
  strict: false,
  discover: {
    enabled: true,
    recursive: true,
    once: true,
    failOnError: false,
    paths: ['src/console/commands', 'app/Console/Commands', 'app/Commands'],
    cooperativeBudgetMs: 6,
    maxPerSlice: 64,
  },
  commands: {
    providerCommands: true,
    tagCommands: true,
    tag: 'console.command',
    bindings: [],
    duplicatePolicy: null,
    aliasConflictPolicy: null,
    finalizeOnBoot: true,
    refreshOnDispatch: null,
    validateBindings: true,
  },
  execution: {
    defaultTimeoutMs: 0,
    shutdownGraceMs: 5_000,
    captureMachineOutput: true,
    guardProcessExit: true,
    suppressTransportAutoStart: true,
    suppressBackgroundAutoStart: true,
    suppressLifecycleOutput: true,
    installRuntimeStartGuard: true,
    maxMiddlewareDepth: 64,
    setProcessExitCode: true,
  },
  io: {
    format: 'auto',
    color: true,
    sanitize: false,
    maxCapturedItems: 2_000,
    maxCapturedBytes: 4 * 1024 * 1024,
    includeOutputInResult: true,
  },
  navigation: {
    enabled: true,
    interactive: true,
    disableInCI: true,
    recursive: true,
    nonInteractiveMode: 'summary',
    pageSize: 0,
    maxPageSize: 50,
    searchLimit: 20,
    maxInputBytes: 16 * 1024,
    maxTokens: 256,
    catalogDepth: 2,
    showCounts: true,
    showDescriptions: true,
    showRuntimeBadges: true,
    namespaceTag: 'console.namespace',
    namespaces: {},
  },
  audit: {
    enabled: false,
    path: 'storage/logs/console-audit.jsonl',
    historyLimit: 256,
    maxRecordBytes: 256 * 1024,
    failOpen: true,
  },
  metrics: { enabled: true, prefix: 'rawnode_console', historyLimit: 256, slowMs: 100 },
  flightRecorder: { enabled: true, limit: 512, maxBytes: 4 * 1024 * 1024 },
  health: { onBoot: false, requireCommands: false },
  signals: { enabled: true, gracefulSignals: ['SIGINT', 'SIGTERM'] },
  security: {
    redact: ['password', 'secret', 'token', 'api-key', 'apikey', 'authorization', 'private-key', 'connection'],
    productionConfirmation: true,
  },
  manifest: {
    enabled: false,
    load: false,
    path: 'bootstrap/cache/console-manifest.json',
    integrityPath: 'bootstrap/cache/console-manifest.sha256',
    requireIntegrity: false,
  },
  schedule: {
    enabled: true,
    tickMs: 1_000,
    concurrency: 4,
    historyLimit: 256,
    outputLimitBytes: 4 * 1024 * 1024,
    lockPrefix: 'rawnode:console:schedule:',
    leaderOnly: true,
  },
  extensions: { enabled: true, tag: 'console.extension', duplicatePolicy: 'error', freezeInProduction: true },
  recipes: { enabled: true, tag: 'console.recipe', maxDepth: 16, freezeInProduction: true },
  progress: {
    enabled: true,
    historyLimit: 512,
    maxBytes: 4 * 1024 * 1024,
    channel: 'rawnode:console:progress',
    bridgeBinding: 'events',
    bridgeEvents: true,
    bridgeRedis: false,
  },
  generation: {
    storage: 'storage/framework/console/generation',
    allowedRoots: ['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests'],
    fsync: true,
    followSymlinks: false,
    backup: true,
  },
  tenancy: { concurrency: 4, outputLimitBytes: 4 * 1024 * 1024 },
  i18n: { locale: 'en', fallback: 'en', catalogs: {} },
  controlPlane: {
    enabled: false,
    allow: [],
    deny: ['serve', 'raw:shell'],
    maxActive: 4,
    maxArgs: 1_000,
    maxBytes: 1024 * 1024,
    maxOutputBytes: 4 * 1024 * 1024,
    maxBuckets: 10_000,
    rateLimit: 30,
    rateWindowMs: 60_000,
    replayWindowMs: 5 * 60_000,
    maxReplayEntries: 10_000,
    requireNonce: false,
  },
  metadata: { appName: 'RawNode', appVersion: '1.0.0' },
});

export class ConsoleConfiguration {
  constructor(input = {}, options = {}) {
    const normalizedInput = normalizeLegacyShape(input);
    const root = path.resolve(options.root || process.cwd());
    const merged = deepMerge(CONSOLE_DEFAULTS, normalizedInput);
    const env = String(merged.env || process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
    const requestedProfile = String(merged.profile || process.env.CONSOLE_PROFILE || 'compat').trim().toLowerCase();
    const profile = resolveConsoleCompatibilityProfile(requestedProfile, plain(merged.compatibility));
    const explicit = {
      commands: plain(normalizedInput.commands),
      discover: plain(normalizedInput.discover),
      execution: plain(normalizedInput.execution),
      io: plain(normalizedInput.io),
      navigation: plain(normalizedInput.navigation),
      manifest: plain(normalizedInput.manifest),
      audit: plain(normalizedInput.audit),
      security: plain(normalizedInput.security),
    };
    const discoverPaths = list(merged.discover?.paths, CONSOLE_DEFAULTS.discover.paths);
    const duplicatePolicy = validatePolicy(explicit.commands.duplicatePolicy || profile.duplicatePolicy, 'duplicate policy');
    const aliasConflictPolicy = validatePolicy(explicit.commands.aliasConflictPolicy || profile.aliasConflictPolicy || duplicatePolicy, 'alias conflict policy');
    const redactInput = merged.security?.redact;
    const redactionKeys = redactInput === false
      ? []
      : redactInput === true
        ? [...CONSOLE_DEFAULTS.security.redact]
        : list(redactInput, CONSOLE_DEFAULTS.security.redact);

    const value = {
      ...merged,
      env,
      profile: profile.name,
      compatibility: profile,
      strict: bool(merged.strict, profile.name === 'strict'),
      enabled: bool(merged.enabled, true),
      failFast: bool(merged.failFast, env === 'production'),
      bootSummary: bool(merged.bootSummary, env !== 'production'),
      exposeAppHelpers: bool(merged.exposeAppHelpers, true),
      exactMatch: true,
      root,
      discover: {
        ...plain(merged.discover),
        enabled: explicit.discover.enabled == null
          ? (env !== 'production' || profile.discoverInProduction)
          : bool(explicit.discover.enabled, true),
        recursive: bool(merged.discover?.recursive, true),
        once: bool(merged.discover?.once, true),
        failOnError: explicit.discover.failOnError == null
          ? profile.failOnDiscoveryError
          : bool(explicit.discover.failOnError, false),
        paths: discoverPaths,
        absolutePaths: discoverPaths.map((entry) => absolute(root, entry)),
        cooperativeBudgetMs: integer(merged.discover?.cooperativeBudgetMs, 6, 1, 100),
        maxPerSlice: integer(merged.discover?.maxPerSlice, 64, 1, 10_000),
      },
      commands: {
        ...plain(merged.commands),
        providerCommands: bool(merged.commands?.providerCommands, true),
        tagCommands: bool(merged.commands?.tagCommands, true),
        tag: String(merged.commands?.tag || 'console.command').trim() || 'console.command',
        bindings: list(merged.commands?.bindings),
        duplicatePolicy,
        aliasConflictPolicy,
        finalizeOnBoot: bool(merged.commands?.finalizeOnBoot, true),
        refreshOnDispatch: explicit.commands.refreshOnDispatch == null
          ? profile.refreshTaggedCommandsOnDispatch
          : bool(explicit.commands.refreshOnDispatch, true),
        validateBindings: bool(merged.commands?.validateBindings, true),
      },
      execution: {
        ...plain(merged.execution),
        defaultTimeoutMs: integer(merged.execution?.defaultTimeoutMs, 0, 0, 86_400_000),
        shutdownGraceMs: integer(merged.execution?.shutdownGraceMs, 5_000, 0, 300_000),
        captureMachineOutput: explicit.execution.captureMachineOutput == null
          ? profile.captureMachineOutput
          : bool(explicit.execution.captureMachineOutput, true),
        guardProcessExit: explicit.execution.guardProcessExit == null
          ? profile.guardProcessExit
          : bool(explicit.execution.guardProcessExit, true),
        suppressTransportAutoStart: bool(
          merged.execution?.suppressTransportAutoStart,
          true,
        ),
        suppressBackgroundAutoStart: bool(
          merged.execution?.suppressBackgroundAutoStart,
          true,
        ),
        suppressLifecycleOutput: bool(merged.execution?.suppressLifecycleOutput, true),
        installRuntimeStartGuard: bool(merged.execution?.installRuntimeStartGuard, true),
        maxMiddlewareDepth: integer(merged.execution?.maxMiddlewareDepth, 64, 1, 1_024),
        setProcessExitCode: bool(merged.execution?.setProcessExitCode, true),
      },
      io: {
        ...plain(merged.io),
        format: validateFormat(merged.io?.format),
        color: bool(merged.io?.color, true),
        sanitize: explicit.io.sanitize == null
          ? profile.sanitizeTerminalOutput
          : bool(explicit.io.sanitize, false),
        maxCapturedItems: integer(merged.io?.maxCapturedItems, 2_000, 1, 1_000_000),
        maxCapturedBytes: integer(merged.io?.maxCapturedBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
        includeOutputInResult: bool(merged.io?.includeOutputInResult, true),
      },
      navigation: {
        ...plain(merged.navigation),
        enabled: bool(merged.navigation?.enabled, true),
        interactive: bool(merged.navigation?.interactive, true),
        disableInCI: bool(merged.navigation?.disableInCI, true),
        recursive: bool(merged.navigation?.recursive, true),
        nonInteractiveMode: ['summary', 'tree', 'all'].includes(String(merged.navigation?.nonInteractiveMode || '').toLowerCase())
          ? String(merged.navigation.nonInteractiveMode).toLowerCase()
          : 'summary',
        pageSize: integer(merged.navigation?.pageSize, 0, 0, 1_000),
        maxPageSize: integer(merged.navigation?.maxPageSize, 50, 5, 1_000),
        searchLimit: integer(merged.navigation?.searchLimit, 20, 1, 500),
        maxInputBytes: integer(merged.navigation?.maxInputBytes, 16 * 1024, 128, 1024 * 1024),
        maxTokens: integer(merged.navigation?.maxTokens, 256, 1, 10_000),
        catalogDepth: integer(merged.navigation?.catalogDepth, 2, 0, 32),
        showCounts: bool(merged.navigation?.showCounts, true),
        showDescriptions: bool(merged.navigation?.showDescriptions, true),
        showRuntimeBadges: bool(merged.navigation?.showRuntimeBadges, true),
        namespaceTag: String(merged.navigation?.namespaceTag || 'console.namespace').trim() || 'console.namespace',
        namespaces: plain(merged.navigation?.namespaces),
      },
      audit: {
        ...plain(merged.audit),
        enabled: explicit.audit.enabled == null ? profile.audit : bool(explicit.audit.enabled, false),
        path: absolute(root, merged.audit?.path, CONSOLE_DEFAULTS.audit.path),
        historyLimit: integer(merged.audit?.historyLimit, 256, 0, 1_000_000),
        maxRecordBytes: integer(merged.audit?.maxRecordBytes, 256 * 1024, 1_024, 64 * 1024 * 1024),
        failOpen: bool(merged.audit?.failOpen, true),
      },
      metrics: {
        ...plain(merged.metrics),
        enabled: bool(merged.metrics?.enabled, profile.metrics),
        prefix: String(merged.metrics?.prefix || 'rawnode_console'),
        historyLimit: integer(merged.metrics?.historyLimit, 256, 0, 1_000_000),
        slowMs: integer(merged.metrics?.slowMs, 100, 0, 86_400_000),
      },
      flightRecorder: {
        ...plain(merged.flightRecorder),
        enabled: bool(merged.flightRecorder?.enabled, profile.diagnostics),
        limit: integer(merged.flightRecorder?.limit, 512, 0, 1_000_000),
        maxBytes: integer(merged.flightRecorder?.maxBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
      },
      signals: {
        ...plain(merged.signals),
        enabled: bool(merged.signals?.enabled, true),
        gracefulSignals: list(merged.signals?.gracefulSignals, ['SIGINT', 'SIGTERM']),
      },
      security: {
        ...plain(merged.security),
        redact: redactionKeys,
        productionConfirmation: explicit.security.productionConfirmation == null
          ? profile.destructiveConfirmation
          : bool(explicit.security.productionConfirmation, true),
      },
      health: {
        ...plain(merged.health),
        onBoot: bool(merged.health?.onBoot, false),
        requireCommands: bool(merged.health?.requireCommands, false),
      },
      manifest: {
        ...plain(merged.manifest),
        enabled: bool(merged.manifest?.enabled, false),
        load: bool(merged.manifest?.load, false),
        path: absolute(root, merged.manifest?.path, CONSOLE_DEFAULTS.manifest.path),
        integrityPath: absolute(root, merged.manifest?.integrityPath, CONSOLE_DEFAULTS.manifest.integrityPath),
        requireIntegrity: explicit.manifest.requireIntegrity == null
          ? profile.requireManifestIntegrity
          : bool(explicit.manifest.requireIntegrity, false),
      },
      schedule: {
        ...plain(merged.schedule),
        enabled: bool(merged.schedule?.enabled, true),
        tickMs: integer(merged.schedule?.tickMs, 1_000, 250, 60_000),
        concurrency: integer(merged.schedule?.concurrency, 4, 1, 1_024),
        historyLimit: integer(merged.schedule?.historyLimit, 256, 0, 1_000_000),
        outputLimitBytes: integer(merged.schedule?.outputLimitBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
        lockPrefix: String(merged.schedule?.lockPrefix || 'rawnode:console:schedule:'),
        leaderOnly: bool(merged.schedule?.leaderOnly, true),
      },
      extensions: {
        ...plain(merged.extensions),
        enabled: bool(merged.extensions?.enabled, true),
        tag: String(merged.extensions?.tag || 'console.extension'),
        duplicatePolicy: validatePolicy(merged.extensions?.duplicatePolicy || 'error', 'extension duplicate policy'),
        freezeInProduction: bool(merged.extensions?.freezeInProduction, true),
      },
      recipes: {
        ...plain(merged.recipes),
        enabled: bool(merged.recipes?.enabled, true),
        tag: String(merged.recipes?.tag || 'console.recipe'),
        maxDepth: integer(merged.recipes?.maxDepth, 16, 1, 1_024),
        freezeInProduction: bool(merged.recipes?.freezeInProduction, true),
      },
      progress: {
        ...plain(merged.progress),
        enabled: bool(merged.progress?.enabled, true),
        historyLimit: integer(merged.progress?.historyLimit, 512, 0, 1_000_000),
        maxBytes: integer(merged.progress?.maxBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
        channel: String(merged.progress?.channel || 'rawnode:console:progress'),
        bridgeBinding: String(merged.progress?.bridgeBinding || 'events'),
        bridgeEvents: bool(merged.progress?.bridgeEvents, true),
        bridgeRedis: bool(merged.progress?.bridgeRedis, false),
      },
      generation: {
        ...plain(merged.generation),
        storage: absolute(root, merged.generation?.storage, CONSOLE_DEFAULTS.generation.storage),
        allowedRoots: list(merged.generation?.allowedRoots, CONSOLE_DEFAULTS.generation.allowedRoots),
        absoluteRoots: list(merged.generation?.allowedRoots, CONSOLE_DEFAULTS.generation.allowedRoots).map((entry) => absolute(root, entry)),
        fsync: bool(merged.generation?.fsync, true),
        followSymlinks: bool(merged.generation?.followSymlinks, false),
        backup: bool(merged.generation?.backup, true),
      },
      tenancy: {
        ...plain(merged.tenancy),
        concurrency: integer(merged.tenancy?.concurrency, 4, 1, 1_024),
        outputLimitBytes: integer(merged.tenancy?.outputLimitBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
      },
      i18n: {
        ...plain(merged.i18n),
        locale: String(merged.i18n?.locale || 'en'),
        fallback: String(merged.i18n?.fallback || 'en'),
        catalogs: plain(merged.i18n?.catalogs),
      },
      controlPlane: {
        ...plain(merged.controlPlane),
        enabled: bool(merged.controlPlane?.enabled, false),
        allow: list(merged.controlPlane?.allow),
        deny: list(merged.controlPlane?.deny, ['serve', 'raw:shell']),
        maxActive: integer(merged.controlPlane?.maxActive, 4, 1, 10_000),
        maxArgs: integer(merged.controlPlane?.maxArgs, 1_000, 1, 1_000_000),
        maxBytes: integer(merged.controlPlane?.maxBytes, 1024 * 1024, 1_024, 1024 ** 3),
        maxOutputBytes: integer(merged.controlPlane?.maxOutputBytes, 4 * 1024 * 1024, 1_024, 1024 ** 3),
        maxBuckets: integer(merged.controlPlane?.maxBuckets, 10_000, 16, 1_000_000),
        rateLimit: integer(merged.controlPlane?.rateLimit, 30, 1, 1_000_000),
        rateWindowMs: integer(merged.controlPlane?.rateWindowMs, 60_000, 1_000, 86_400_000),
        replayWindowMs: integer(merged.controlPlane?.replayWindowMs, 5 * 60_000, 0, 86_400_000),
        maxReplayEntries: integer(merged.controlPlane?.maxReplayEntries, 10_000, 1, 10_000_000),
        requireNonce: bool(merged.controlPlane?.requireNonce, false),
      },
      metadata: {
        ...plain(merged.metadata),
        appName: String(merged.metadata?.appName || 'RawNode'),
        appVersion: String(merged.metadata?.appVersion || '1.0.0'),
      },
    };

    this.value = deepFreeze(value);
    Object.freeze(this);
  }

  get(key, fallback = undefined) { return deepGet(this.value, key, fallback); }
  has(key) { return deepGet(this.value, key, Symbol.for('missing')) !== Symbol.for('missing'); }
  toJSON() { return structuredClone(this.value); }
  get profile() { return this.value.compatibility; }

  static fromApplication(app, overrides = {}) {
    const config = (() => { try { return app?.resolve?.('config') ?? app?.container?.resolve?.('config'); } catch { return null; } })();
    const source = configGet(config, 'console', {});
    const base = typeof source?.toJSON === 'function' ? source.toJSON() : source;
    return new ConsoleConfiguration(deepMerge(base, overrides), {
      root: app?.rootPath || (typeof app?.basePath === 'function' ? app.basePath() : app?.basePath) || process.cwd(),
    });
  }
}

export { deepMerge as mergeConsoleConfiguration };
export default ConsoleConfiguration;
