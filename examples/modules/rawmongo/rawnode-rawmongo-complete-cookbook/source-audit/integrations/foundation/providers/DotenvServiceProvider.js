'use strict';

// src/foundation/providers/DotenvServiceProvider.js

import fs from 'node:fs';
import path from 'node:path';
import { access, readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import dotenvDefault, * as DotenvModule from '#dotenv';
import { installEnvironmentStudio } from '#dotenv/studio/index.js';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

/* ----------------------------- tiny utilities ---------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const SECRET_KEY_RE = /(SECRET|TOKEN|PASSWORD|PASS|PRIVATE|CREDENTIAL|API[_-]?KEY|APP[_-]?KEY|JWT|AUTH|COOKIE|SESSION|SIGNING)/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clonePlain(input) {
  const out = Object.create(null);
  for (const [key, value] of Object.entries(input || {})) {
    out[key] = value == null ? value : String(value);
  }
  return out;
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  return s === '' ? undefined : s;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;

  const s = value.trim().toLowerCase();
  if (TRUE.has(s)) return true;
  if (FALSE.has(s)) return false;
  return fallback;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function toNumber(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  return value === undefined ? fallback : toNumber(value, fallback);
}

function parseDurationMs(value, fallback = undefined) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return value;

  const s = String(value).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);

  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/);
  if (!m) return fallback;

  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = m[2];
  const multiplier =
    unit === 'ms' ? 1 :
    unit === 's' ? 1_000 :
    unit === 'm' ? 60_000 :
    unit === 'h' ? 3_600_000 :
    86_400_000;

  return Math.floor(n * multiplier);
}

function parseBytes(value, fallback = undefined) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return value;

  const s = String(value).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);

  const m = s.match(/^(\d+(?:\.\d+)?)(b|kb|k|mb|m|gb|g)$/);
  if (!m) return fallback;

  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallback;

  const unit = m[2];
  const multiplier =
    unit === 'b' ? 1 :
    unit === 'kb' || unit === 'k' ? 1024 :
    unit === 'mb' || unit === 'm' ? 1024 ** 2 :
    1024 ** 3;

  return Math.floor(n * multiplier);
}

function safeResolve(app, key, fallback = null) {
  try {
    if (app?.container?.has && !app.container.has(key)) return fallback;
    return app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger');
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, message, meta = undefined) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    if (meta === undefined) fn.call(logger, message);
    else fn.call(logger, message, meta);
  } catch {
    if (meta === undefined) console.log(message);
    else console.log(message, meta);
  }
}

function appRoot(app) {
  return path.resolve(app?.rootPath || app?.basePath || process.cwd());
}

function resolveFile(root, value, fallbackName = '.env') {
  const raw = value == null || value === '' ? fallbackName : String(value);
  return path.isAbsolute(raw) ? raw : path.resolve(root, raw);
}

function safeConfigGet(app, key, fallback = undefined) {
  const config = safeResolve(app, 'config');
  if (!config || typeof config.get !== 'function') return fallback;
  try {
    const value = config.get(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function parseList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (value === undefined || value === null || value === '') return [...fallback];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function resolveOptionalFile(root, value, fallbackName) {
  if (value === false || value === null) return null;
  return resolveFile(root, value, fallbackName);
}

function pathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function parseBootstrapScalar(raw) {
  let value = String(raw || '').trim();
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
    value = value.slice(1, -1);
  } else {
    const comment = value.indexOf(' #');
    if (comment !== -1) value = value.slice(0, comment).trim();
  }
  return value;
}

async function readBootstrapEnvironment(baseFile) {
  try {
    const fileStat = await stat(baseFile);
    if (!fileStat.isFile() || fileStat.size > 1024 * 1024) return null;
    const raw = await readFile(baseFile, 'utf8');
    const found = Object.create(null);
    for (const line of raw.split(/\r\n|\n|\r/)) {
      const match = line.trim().match(/^(?:export\s+)?(DOTENV_ENV|APP_ENV|NODE_ENV)\s*=\s*(.*)$/);
      if (!match) continue;
      found[match[1]] = parseBootstrapScalar(match[2]);
    }
    return found.DOTENV_ENV || found.APP_ENV || found.NODE_ENV || null;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

async function loadBootstrapDotenvOptions(root, app) {
  const configured = app?.options?.dotenvConfigFile
    ?? app?.dotenvConfigFile
    ?? envString('DOTENV_BOOTSTRAP_CONFIG')
    ?? 'config/dotenv.js';

  if (configured === false || configured === 'false' || configured === 'off') {
    return { options: {}, path: null };
  }

  const configPath = resolveFile(root, configured, 'config/dotenv.js');
  if (!pathInside(root, configPath)) {
    const error = new Error(`Dotenv bootstrap config escapes the application root: ${configPath}`);
    error.code = 'DOTENV_BOOTSTRAP_CONFIG_OUTSIDE_ROOT';
    throw error;
  }

  try {
    await access(configPath, fs.constants.R_OK);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return { options: {}, path: configPath };
    throw error;
  }

  const fileStat = await stat(configPath);
  const url = pathToFileURL(configPath);
  url.searchParams.set('rawnodeDotenvBootstrap', String(fileStat.mtimeMs));
  const imported = await import(url.href);
  const value = imported?.default ?? imported?.dotenv ?? imported;
  if (!isPlainObject(value)) {
    const error = new TypeError(`Dotenv bootstrap config must export an object: ${configPath}`);
    error.code = 'DOTENV_BOOTSTRAP_CONFIG_INVALID';
    throw error;
  }
  return { options: value, path: configPath };
}

function readAppDotenvOptions(app, bootstrapOptions = {}) {
  // Lowest to highest authority. Explicit application options win.
  const candidates = [
    bootstrapOptions,
    safeConfigGet(app, 'dotenv', undefined),
    safeConfigGet(app, 'app.dotenv', undefined),
    app?.config?.dotenv,
    app?.dotenvOptions,
    app?.options?.dotenv,
  ];

  const out = {};
  for (const candidate of candidates) {
    if (isPlainObject(candidate)) Object.assign(out, candidate);
  }
  return out;
}

async function loadSchema(schemaInput, root) {
  if (!schemaInput) return { schema: null, schemaPath: null };

  if (isPlainObject(schemaInput)) return { schema: schemaInput, schemaPath: null };

  const schemaPath = resolveFile(root, schemaInput, 'env.schema.json');
  const raw = await readFile(schemaPath, 'utf8');
  return { schema: JSON.parse(raw), schemaPath };
}

function classifyKeyFallback(key) {
  return SECRET_KEY_RE.test(String(key || '')) ? 'secret' : 'internal';
}

function maskValue(value) {
  if (value === undefined || value === null) return value;
  const s = String(value);
  if (s.length <= 8) return '[redacted]';
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}

function maskConfigFallback(config) {
  const out = Object.create(null);
  for (const [key, value] of Object.entries(config || {})) {
    out[key] = classifyKeyFallback(key) === 'secret' ? maskValue(value) : value;
  }
  return out;
}

const DotenvClass = DotenvModule.Dotenv || dotenvDefault?.constructor;
const createConfigSnapshot = typeof DotenvModule.createConfigSnapshot === 'function'
  ? DotenvModule.createConfigSnapshot
  : null;
const classifyKey = typeof DotenvModule.classifyKey === 'function'
  ? DotenvModule.classifyKey
  : classifyKeyFallback;
const moduleMaskConfig = typeof DotenvModule.maskConfig === 'function'
  ? DotenvModule.maskConfig
  : maskConfigFallback;
const validateEnterprisePolicy = typeof DotenvModule.validateEnterprisePolicy === 'function'
  ? DotenvModule.validateEnterprisePolicy
  : async () => ({ ok: true, diagnostics: [] });

function redactConfig(config, settings = {}) {
  if (settings.maskSensitive === false) return clonePlain(config);

  try {
    return moduleMaskConfig(config, {
      schema: settings.schema || undefined,
      keys: settings.maskKeys || undefined,
      classification: settings.classification || undefined,
    });
  } catch {
    try {
      return moduleMaskConfig(config);
    } catch {
      return maskConfigFallback(config);
    }
  }
}

function redactDiagnosticList(diagnostics) {
  if (!Array.isArray(diagnostics)) return [];
  return diagnostics.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const out = { ...item };
    if ('value' in out) out.value = '[redacted]';
    if ('expected' in out && classifyKey(out.key) === 'secret') out.expected = '[redacted]';
    if ('actual' in out && classifyKey(out.key) === 'secret') out.actual = '[redacted]';
    return out;
  });
}

function redactError(error) {
  if (!error) return null;
  return {
    name: error.name || 'Error',
    code: error.code || undefined,
    message: error.message || String(error),
  };
}

function relativeToRoot(root, file) {
  if (!file) return null;
  const absolute = path.resolve(String(file));
  if (!pathInside(root, absolute)) return path.basename(absolute);
  return path.relative(root, absolute) || path.basename(absolute);
}

function summarizeLoadResult(result, settings) {
  const parsed = result?.parsed || {};
  const snapshot = result?.snapshot?.health?.() || null;
  const sourceFiles = Array.isArray(result?.sourceFiles) ? result.sourceFiles : [];
  const diagnostics = redactDiagnosticList(result?.diagnostics || result?.errors || []);

  const summary = {
    ok: !result?.error && !result?.rejected && !(Array.isArray(result?.errors) && result.errors.length > 0),
    size: Object.keys(parsed || {}).length,
    snapshot,
    sourceCount: sourceFiles.length,
    sources: sourceFiles.map((file) => relativeToRoot(settings.root, file)),
    overrideCount: Array.isArray(result?.overrides) ? result.overrides.length : 0,
    diagnostics,
    error: result?.error ? redactError(result.error) : null,
  };

  // Shipping a full 1,000+ key configuration map through every lifecycle event
  // is expensive and widens the secret-exposure surface. It is opt-in only.
  if (settings.emitConfigInEvents === true) {
    summary.config = redactConfig(parsed, settings);
  }

  return summary;
}

function cloneProcessEnv() {
  return { ...process.env };
}

function restoreProcessEnv(snapshot) {
  const before = snapshot || {};

  for (const key of Object.keys(process.env)) {
    if (!Object.prototype.hasOwnProperty.call(before, key)) delete process.env[key];
  }

  for (const [key, value] of Object.entries(before)) {
    process.env[key] = value;
  }
}

function normalizeSignal(value) {
  const raw = value == null ? '' : String(value).trim();
  if (!raw || FALSE.has(raw.toLowerCase())) return null;
  return raw.toUpperCase();
}

async function normalizeDotenvSettings(app) {
  const root = appRoot(app);
  const bootstrap = await loadBootstrapDotenvOptions(root, app);
  const opts = readAppDotenvOptions(app, bootstrap.options);

  const baseFile = resolveFile(
    root,
    opts.baseFile || opts.file || opts.path || envString('DOTENV_BASE_FILE') || envString('DOTENV_FILE') || envString('DOTENV_PATH'),
    '.env'
  );

  const fileEnvironment = await readBootstrapEnvironment(baseFile);
  const env = String(
    opts.env ||
    envString('DOTENV_ENV') ||
    envString('APP_ENV') ||
    envString('NODE_ENV') ||
    fileEnvironment ||
    'development'
  ).trim() || 'development';

  const production = parseBool(opts.production, env === 'production' || env === 'prod');
  const layered = envBool('DOTENV_LAYERED', parseBool(opts.layered, true));
  const fragments = envBool('DOTENV_FRAGMENTS', parseBool(opts.fragments, true));

  const fragmentDirectory = resolveOptionalFile(
    root,
    opts.fragmentDirectory ?? envString('DOTENV_FRAGMENT_DIRECTORY'),
    '.env.d'
  );
  const environmentDirectory = resolveOptionalFile(
    root,
    opts.environmentDirectory ?? envString('DOTENV_ENVIRONMENT_DIRECTORY'),
    '.env.environments'
  );

  let envFileInput = envString('DOTENV_ENV_FILE') ?? opts.envFile;
  if (envFileInput !== false && environmentDirectory) {
    const configuredPath = envFileInput ? resolveFile(root, envFileInput) : null;
    const dynamicConventional = opts.envFileDynamic !== false
      && configuredPath
      && path.dirname(configuredPath) === environmentDirectory
      && /^.+\.env$/i.test(path.basename(configuredPath));
    if (!configuredPath || dynamicConventional) envFileInput = path.join(environmentDirectory, `${env}.env`);
  }
  const envFile = envFileInput === false
    ? null
    : resolveOptionalFile(root, envFileInput, environmentDirectory ? path.join(environmentDirectory, `${env}.env`) : `.env.${env}`);

  const localFile = resolveOptionalFile(
    root,
    opts.localFile ?? envString('DOTENV_LOCAL_FILE'),
    '.env.local'
  );
  const envLocalFile = resolveOptionalFile(
    root,
    opts.envLocalFile ?? envString('DOTENV_ENV_LOCAL_FILE'),
    `.env.${env}.local`
  );

  const rawSecretFiles = opts.secretFiles
    ?? envString('DOTENV_SECRET_FILES')
    ?? opts.secretFile
    ?? envString('DOTENV_SECRET_FILE')
    ?? '.env.secrets.local';
  const secretFiles = rawSecretFiles === false
    ? []
    : parseList(rawSecretFiles).map((file) => resolveFile(root, file));
  const secretFile = secretFiles[0] || null;

  if (parseBool(opts.enforceRoot, true)) {
    for (const candidate of [baseFile, fragmentDirectory, environmentDirectory, envFile, localFile, envLocalFile, ...secretFiles]) {
      if (candidate && !pathInside(root, candidate)) {
        const error = new Error(`Dotenv source path escapes the application root: ${candidate}`);
        error.code = 'DOTENV_SOURCE_OUTSIDE_ROOT';
        throw error;
      }
    }
  }

  const schemaCandidate = opts.schema || opts.schemaPath || envString('DOTENV_SCHEMA');
  const { schema, schemaPath } = await loadSchema(schemaCandidate, root);
  const maskKeys = parseList(opts.maskKeys ?? envString('DOTENV_MASK_KEYS'));

  const decryptor = opts.decryptor || envString('DOTENV_DECRYPTOR') || null;
  const decryptionKey = opts.decryption?.key || envString('DOTENV_DECRYPTION_KEY') || null;
  const decryption = decryptionKey
    ? {
        ...(isPlainObject(opts.decryption) ? opts.decryption : {}),
        key: decryptionKey,
        algorithm: opts.decryption?.algorithm || envString('DOTENV_DECRYPTION_ALGORITHM') || undefined,
        iv: opts.decryption?.iv || envString('DOTENV_DECRYPTION_IV') || undefined,
      }
    : (isPlainObject(opts.decryption) ? opts.decryption : null);

  const cascade = envBool('DOTENV_CASCADE', parseBool(opts.cascade, true));
  const override = envBool('DOTENV_OVERRIDE', parseBool(opts.override, false));
  const eagerLoad = envBool('DOTENV_EAGER_LOAD', parseBool(opts.eagerLoad, true));
  const enforcePolicy = envBool('DOTENV_ENFORCE_POLICY', parseBool(opts.enforcePolicy, production));
  const failFast = envBool('DOTENV_FAIL_FAST', parseBool(opts.failFast, production));
  const watch = envBool('DOTENV_WATCH', parseBool(opts.watch, !production));
  const watchPersistent = envBool('DOTENV_WATCH_PERSISTENT', parseBool(opts.watchPersistent, true));
  const maskSensitive = envBool('DOTENV_MASK_SENSITIVE', parseBool(opts.maskSensitive, true));
  const rollbackOnFailure = envBool('DOTENV_ROLLBACK_ON_FAILURE', parseBool(opts.rollbackOnFailure, true));
  const policyIncludesProcessEnv = envBool('DOTENV_POLICY_INCLUDE_PROCESS_ENV', parseBool(opts.policyIncludesProcessEnv ?? opts.includeProcessEnvForPolicy, true));
  const processEnvPrecedence = envBool('DOTENV_PROCESS_ENV_PRECEDENCE', parseBool(opts.processEnvPrecedence, true));
  const enforceRoot = envBool('DOTENV_ENFORCE_ROOT', parseBool(opts.enforceRoot, true));
  const strictInterpolation = envBool('DOTENV_STRICT_INTERPOLATION', parseBool(opts.strictInterpolation, true));
  const preserveUnresolved = envBool('DOTENV_PRESERVE_UNRESOLVED', parseBool(opts.preserveUnresolved, false));
  const unsetRemoved = envBool('DOTENV_UNSET_REMOVED', parseBool(opts.unsetRemoved, true));
  const debug = envBool('DOTENV_DEBUG', parseBool(opts.debug, false));
  const emitConfigInEvents = envBool('DOTENV_EMIT_CONFIG_IN_EVENTS', parseBool(opts.emitConfigInEvents, false));
  const auditSecretAccess = envBool('DOTENV_AUDIT_SECRET_ACCESS', parseBool(opts.auditSecretAccess, false));

  const duplicatePolicy = String(envString('DOTENV_DUPLICATE_POLICY') || opts.duplicatePolicy || (production ? 'error' : 'warn')).toLowerCase();
  const sameFileDuplicatePolicy = String(envString('DOTENV_SAME_FILE_DUPLICATE_POLICY') || opts.sameFileDuplicatePolicy || 'error').toLowerCase();
  const sameLayerDuplicatePolicy = String(envString('DOTENV_SAME_LAYER_DUPLICATE_POLICY') || opts.sameLayerDuplicatePolicy || duplicatePolicy).toLowerCase();
  const missingFilePolicy = String(envString('DOTENV_MISSING_FILE_POLICY') || opts.missingFilePolicy || 'ignore').toLowerCase();

  const debounceMs = envInt('DOTENV_DEBOUNCE_MS', toNumber(opts.debounceMs ?? opts.watchDebounceMs, 100));
  const batchSize = envInt('DOTENV_BATCH_SIZE', toNumber(opts.batchSize, 64));
  const maxFragments = envInt('DOTENV_MAX_FRAGMENTS', toNumber(opts.maxFragments, 256));
  const maxInterpolationDepth = envInt('DOTENV_MAX_INTERPOLATION_DEPTH', toNumber(opts.maxInterpolationDepth, 64));
  const maxFileBytes = envString('DOTENV_MAX_FILE_BYTES') || opts.maxFileBytes || '16mb';
  const maxLineBytes = envString('DOTENV_MAX_LINE_BYTES') || opts.maxLineBytes || '1mb';
  const reloadSignal = normalizeSignal(
    opts.reloadSignal ?? envString('DOTENV_RELOAD_SIGNAL') ?? (production ? 'SIGHUP' : null)
  );
  const protectedKeys = parseList(opts.protectedKeys ?? envString('DOTENV_PROTECTED_KEYS'), ['APP_ENV', 'NODE_ENV', 'DOTENV_*']);

  const configuredFiles = [...new Set([
    baseFile,
    envFile,
    localFile,
    envLocalFile,
    ...secretFiles,
  ].filter(Boolean))];

  return Object.freeze({
    root,
    env,
    production,
    layered,
    fragments,
    baseFile,
    path: baseFile,
    fragmentDirectory,
    environmentDirectory,
    envFile,
    localFile,
    envLocalFile,
    secretFile,
    secretFiles: Object.freeze(secretFiles),
    files: Object.freeze(configuredFiles),
    bootstrapConfigPath: bootstrap.path,
    schema,
    schemaPath,
    cascade,
    override,
    eagerLoad,
    enforcePolicy,
    failFast,
    watch,
    watchPersistent,
    debounceMs,
    reloadSignal,
    maskSensitive,
    maskKeys: Object.freeze(maskKeys),
    rollbackOnFailure,
    policyIncludesProcessEnv,
    processEnvPrecedence,
    enforceRoot,
    strictInterpolation,
    preserveUnresolved,
    unsetRemoved,
    duplicatePolicy,
    sameFileDuplicatePolicy,
    sameLayerDuplicatePolicy,
    missingFilePolicy,
    protectedKeys: Object.freeze(protectedKeys),
    debug,
    emitConfigInEvents,
    auditSecretAccess,
    batchSize,
    maxFragments,
    maxInterpolationDepth,
    maxFileBytes,
    maxLineBytes,
    encoding: opts.encoding || envString('DOTENV_ENCODING') || 'utf8',
    decryptor,
    decryptOptions: isPlainObject(opts.decryptOptions) ? opts.decryptOptions : {},
    decryption,
    warnUnknown: envBool('DOTENV_WARN_UNKNOWN', parseBool(opts.warnUnknown, false)),
    policy: isPlainObject(opts.policy) ? opts.policy : {},
    source: layered ? 'layered-files' : 'file',
  });
}

function publicSettings(settings) {
  return Object.freeze({
    root: settings.root,
    env: settings.env,
    production: settings.production,
    layered: settings.layered,
    fragments: settings.fragments,
    baseFile: settings.baseFile,
    fragmentDirectory: settings.fragmentDirectory,
    environmentDirectory: settings.environmentDirectory,
    envFile: settings.envFile,
    localFile: settings.localFile,
    envLocalFile: settings.envLocalFile,
    secretFiles: settings.secretFiles.map((file) => path.basename(file)),
    files: [...settings.files],
    bootstrapConfigPath: settings.bootstrapConfigPath,
    schemaPath: settings.schemaPath,
    cascade: settings.cascade,
    override: settings.override,
    eagerLoad: settings.eagerLoad,
    enforcePolicy: settings.enforcePolicy,
    failFast: settings.failFast,
    watch: settings.watch,
    watchPersistent: settings.watchPersistent,
    debounceMs: settings.debounceMs,
    reloadSignal: settings.reloadSignal,
    maskSensitive: settings.maskSensitive,
    processEnvPrecedence: settings.processEnvPrecedence,
    duplicatePolicy: settings.duplicatePolicy,
    sameFileDuplicatePolicy: settings.sameFileDuplicatePolicy,
    sameLayerDuplicatePolicy: settings.sameLayerDuplicatePolicy,
    missingFilePolicy: settings.missingFilePolicy,
    strictInterpolation: settings.strictInterpolation,
    unsetRemoved: settings.unsetRemoved,
    enforceRoot: settings.enforceRoot,
    batchSize: settings.batchSize,
    maxFragments: settings.maxFragments,
    maxFileBytes: settings.maxFileBytes,
    maxLineBytes: settings.maxLineBytes,
    emitConfigInEvents: settings.emitConfigInEvents,
    auditSecretAccess: settings.auditSecretAccess,
    decryptor: settings.decryptor || null,
    encrypted: !!(settings.decryptor || settings.decryption || process.env.DOTENV_KEY || settings.secretFiles.some((file) => file.endsWith('.enc'))),
  });
}

/* ------------------------------ manager ---------------------------------- */

export class RawNodeDotenvManager {
  constructor(app, loader, settings, logger = console) {
    this.app = app;
    this.loader = loader;
    this.settings = settings;
    this.logger = logger || console;

    this._booted = false;
    this._loadPromise = null;
    this._watcher = null;
    this._watchers = [];
    this._watchReloadTimer = null;
    this._signalHandler = null;
    this._signalName = null;
    this._fallbackSnapshot = null;
    this._fallbackVersion = 0;
    this._lastResult = null;
    this._lastError = null;
    this._lastStatus = 'idle';
    this._lastLoadedAt = null;
    this._lastDiagnostics = [];
    this._sourcePlan = null;
    this._sourceFiles = [...settings.files];
    this._lastOverrides = [];
  }

  get status() {
    return this._lastStatus;
  }

  get loaded() {
    return this._lastStatus === 'loaded' || this._lastStatus === 'reloaded';
  }

  async ready() {
    return this.load('ready', { throwOnError: this.settings.failFast });
  }

  async load(reason = 'manual', options = {}) {
    if (this._loadPromise) return this._loadPromise;

    this._loadPromise = this._performLoad(reason, options)
      .finally(() => {
        this._loadPromise = null;
      });

    return this._loadPromise;
  }

  async reload(options = {}) {
    return this.load(options.reason || 'manual-reload', {
      ...options,
      reload: true,
      throwOnError: options.throwOnError ?? false,
    });
  }

  async _performLoad(reason, options = {}) {
    const beforeEnv = this.settings.rollbackOnFailure ? cloneProcessEnv() : null;
    const loadOptions = this._buildLoadOptions(reason, options);

    this._lastStatus = reason === 'initial' ? 'loading' : 'reloading';
    this._dispatch('internal:dotenv:loading', {
      reason,
      env: this.settings.env,
      files: this.sourceFiles(),
      layered: this.settings.layered,
      cascade: this.settings.cascade,
    });

    try {
      const result = await this._executeLoader(loadOptions);
      const parsed = clonePlain(result?.parsed || this.loader.currentConfig || {});

      if (result?.error) throw result.error;
      if (Array.isArray(result?.errors) && result.errors.length > 0) {
        const err = new Error(`Dotenv validation failed: ${result.errors.map((e) => e?.message || e).join(', ')}`);
        err.code = 'DOTENV_VALIDATION_FAILED';
        err.errors = result.errors;
        throw err;
      }

      const policy = await this._validatePolicy(parsed, result?.sourceFiles);
      if (policy && policy.ok === false) {
        const err = new Error('Dotenv enterprise policy rejected the environment snapshot.');
        err.code = 'DOTENV_POLICY_REJECTED';
        err.diagnostics = policy.diagnostics || [];
        throw err;
      }

      this._lastDiagnostics = redactDiagnosticList([
        ...(Array.isArray(result?.diagnostics) ? result.diagnostics : []),
        ...(Array.isArray(policy?.diagnostics) ? policy.diagnostics : []),
      ]);

      if (result?.plan) this._sourcePlan = result.plan;
      if (Array.isArray(result?.sourceFiles)) this._sourceFiles = [...result.sourceFiles];
      else if (this._sourcePlan?.sourceFiles) this._sourceFiles = [...this._sourcePlan.sourceFiles];
      this._lastOverrides = Array.isArray(result?.overrides) ? [...result.overrides] : [];

      this._ensureSnapshot(parsed, this._lastDiagnostics);
      this._lastResult = { ...result, parsed };
      this._lastError = null;
      this._lastLoadedAt = new Date().toISOString();
      this._lastStatus = reason === 'initial' || reason === 'ready' ? 'loaded' : 'reloaded';

      const payload = {
        reason,
        env: this.settings.env,
        health: this.health(),
        result: summarizeLoadResult({ ...result, parsed, diagnostics: this._lastDiagnostics }, this.settings),
      };

      this._dispatch(reason === 'initial' ? 'internal:dotenv:loaded' : 'internal:dotenv:reloaded', payload);
      return { ...result, parsed, diagnostics: this._lastDiagnostics };
    } catch (error) {
      if (beforeEnv) restoreProcessEnv(beforeEnv);

      this._lastError = error;
      this._lastStatus = error?.code === 'DOTENV_POLICY_REJECTED' ? 'rejected' : 'failed';

      const payload = {
        reason,
        env: this.settings.env,
        error: redactError(error),
        diagnostics: redactDiagnosticList(error?.diagnostics || error?.errors || []),
        lastGood: this.lastGoodSnapshot()?.health?.() || null,
      };

      this._dispatch('internal:dotenv:reload-rejected', payload);
      log(this.logger, this.settings.failFast ? 'error' : 'warn', '[DotenvServiceProvider] Environment load rejected.', payload);

      if (options.throwOnError === true || (reason === 'initial' && this.settings.failFast)) throw error;
      return { error, diagnostics: payload.diagnostics };
    }
  }

  async _executeLoader(options) {
    if (this.settings.layered && typeof this.loader.configLayeredStream === 'function') {
      return this.loader.configLayeredStream(options);
    }

    if (this.settings.cascade && typeof this.loader.cascadeConfigStream === 'function') {
      return this.loader.cascadeConfigStream(options);
    }

    if (typeof this.loader.configStream === 'function') {
      return this.loader.configStream(options);
    }

    if (typeof this.loader.config === 'function') {
      return this.loader.config(options);
    }

    throw new Error('The configured dotenv loader does not expose configLayeredStream(), cascadeConfigStream(), configStream(), or config().');
  }

  _buildLoadOptions(reason, options = {}) {
    return {
      root: this.settings.root,
      layered: this.settings.layered,
      fragments: this.settings.fragments,
      path: this.settings.path,
      baseFile: this.settings.baseFile,
      fragmentDirectory: this.settings.fragmentDirectory,
      environmentDirectory: this.settings.environmentDirectory,
      env: this.settings.env,
      envFile: this.settings.envFile,
      localFile: this.settings.localFile,
      envLocalFile: this.settings.envLocalFile,
      secretFile: this.settings.secretFile,
      secretFiles: [...this.settings.secretFiles],
      processEnvPrecedence: this.settings.processEnvPrecedence,
      duplicatePolicy: this.settings.duplicatePolicy,
      sameFileDuplicatePolicy: this.settings.sameFileDuplicatePolicy,
      sameLayerDuplicatePolicy: this.settings.sameLayerDuplicatePolicy,
      missingFilePolicy: this.settings.missingFilePolicy,
      protectedKeys: [...this.settings.protectedKeys],
      strictInterpolation: this.settings.strictInterpolation,
      preserveUnresolved: this.settings.preserveUnresolved,
      unsetRemoved: this.settings.unsetRemoved,
      enforceRoot: this.settings.enforceRoot,
      maxFragments: this.settings.maxFragments,
      maxInterpolationDepth: this.settings.maxInterpolationDepth,
      override: options.override ?? this.settings.override,
      schema: this.settings.schema || undefined,
      // Validation happens inside the loader before the immutable snapshot is
      // committed. The manager performs a second defensive check after load.
      enforcePolicy: this.settings.enforcePolicy,
      policyIncludesProcessEnv: this.settings.policyIncludesProcessEnv,
      production: this.settings.production,
      policy: this.settings.policy,
      warnUnknown: this.settings.warnUnknown,
      debug: this.settings.debug,
      encoding: this.settings.encoding,
      maskSensitive: this.settings.maskSensitive,
      maskKeys: [...this.settings.maskKeys],
      debounceMs: this.settings.debounceMs,
      persistent: this.settings.watchPersistent,
      batchSize: this.settings.batchSize,
      maxFileBytes: this.settings.maxFileBytes,
      maxLineBytes: this.settings.maxLineBytes,
      decryptor: this.settings.decryptor || undefined,
      decryptOptions: this.settings.decryptOptions,
      decryption: this.settings.decryption || undefined,
      reason,
      reloadReason: reason,
    };
  }

  async _validatePolicy(parsed, sourceFiles = undefined) {
    if (!this.settings.enforcePolicy) return { ok: true, diagnostics: [] };

    const policyMap = this.settings.policyIncludesProcessEnv
      ? { ...cloneProcessEnv(), ...parsed }
      : parsed;

    return validateEnterprisePolicy(policyMap, {
      env: this.settings.env,
      production: this.settings.production,
      schema: this.settings.schema || undefined,
      files: Array.isArray(sourceFiles) ? sourceFiles : this.sourceFiles(),
      warnUnknown: this.settings.warnUnknown,
      ...this.settings.policy,
    });
  }

  _ensureSnapshot(parsed, diagnostics = []) {
    if (typeof this.loader.snapshot === 'function' && this.loader.snapshot()) return;
    if (!createConfigSnapshot) return;

    const previous = this._fallbackSnapshot;
    this._fallbackSnapshot = createConfigSnapshot(parsed, {
      version: ++this._fallbackVersion,
      env: this.settings.env,
      schema: this.settings.schema || undefined,
      diagnostics,
      sourceGraph: this._sourcePlan?.sources || [],
      provenance: this._lastResult?.provenance || {},
      overrides: this._lastOverrides,
      previousChecksum: previous?.checksum || null,
    });
  }

  _watchTargets() {
    if (Array.isArray(this._sourcePlan?.watchTargets) && this._sourcePlan.watchTargets.length > 0) {
      return this._sourcePlan.watchTargets.map((target) => ({
        ...target,
        names: Array.isArray(target.names) ? [...target.names] : null,
      }));
    }

    const byDirectory = new Map();
    for (const file of this.sourceFiles()) {
      const directory = path.dirname(file);
      if (!byDirectory.has(directory)) byDirectory.set(directory, new Set());
      byDirectory.get(directory).add(path.basename(file));
    }
    return [...byDirectory.entries()].map(([directory, names]) => ({
      kind: 'directory',
      path: directory,
      names: [...names],
      pattern: null,
    }));
  }

  _acceptWatchEvent(target, filename) {
    if (!filename) return true;
    const name = String(filename);
    if (Array.isArray(target.names) && target.names.length > 0 && target.names.includes(name)) return true;
    if (target.pattern) {
      try { return new RegExp(target.pattern, 'i').test(name); } catch { return false; }
    }
    return !target.names;
  }

  async _installWatchers() {
    for (const watcher of this._watchers || []) {
      try { watcher.close(); } catch {}
    }
    this._watchers = [];
    this._watcher = null;

    const watchers = [];
    const targets = this._watchTargets();

    for (const target of targets) {
      try {
        const watcher = fs.watch(
          target.path,
          { persistent: this.settings.watchPersistent !== false },
          (eventType, filename) => {
            if (!this._acceptWatchEvent(target, filename)) return;
            clearTimeout(this._watchReloadTimer);
            this._watchReloadTimer = setTimeout(async () => {
              const previousFingerprint = this._sourcePlan?.fingerprint || null;
              const reason = `file:${eventType || 'change'}:${filename ? String(filename) : path.basename(target.path)}`;
              const result = await this.reload({ reason });
              if (!result?.error && this._sourcePlan?.fingerprint !== previousFingerprint) {
                await this._installWatchers();
              }
            }, this.settings.debounceMs);
            this._watchReloadTimer.unref?.();
          }
        );
        watcher.on?.('error', (error) => {
          this._dispatch('internal:dotenv:watch-error', { target, error: redactError(error) });
        });
        watchers.push(watcher);
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
          this._dispatch('internal:dotenv:watch-skipped', { target, reason: 'missing-directory' });
          continue;
        }
        for (const watcher of watchers) {
          try { watcher.close(); } catch {}
        }
        throw error;
      }
    }

    this._watchers = watchers;
    const handle = {
      close: () => {
        for (const watcher of watchers) {
          try { watcher.close(); } catch {}
        }
      },
    };
    this._watcher = handle;

    this._dispatch('internal:dotenv:watching', {
      env: this.settings.env,
      files: this.sourceFiles(),
      targets: targets.map((target) => ({ path: target.path, names: target.names, pattern: target.pattern })),
      debounceMs: this.settings.debounceMs,
      watchers: watchers.length,
    });

    return handle;
  }

  async watch() {
    if (this._watcher) return this._watcher;
    if (!this.settings.watch) return null;

    try {
      return await this._installWatchers();
    } catch (error) {
      for (const watcher of this._watchers || []) {
        try { watcher.close(); } catch {}
      }
      this._watchers = [];
      this._watcher = null;
      this._lastError = error;
      this._dispatch('internal:dotenv:watch-failed', { error: redactError(error) });
      if (this.settings.failFast) throw error;
      log(this.logger, 'warn', '[DotenvServiceProvider] Could not start dotenv watchers.', redactError(error));
      return null;
    }
  }

  listenToSignal(signal = this.settings.reloadSignal) {
    const name = normalizeSignal(signal);
    if (!name || this._signalHandler) return;

    this._signalName = name;
    this._signalHandler = async () => {
      await this.reload({ reason: `signal:${name}` });
    };

    process.on(name, this._signalHandler);
    this._dispatch('internal:dotenv:signal-listening', { signal: name });
  }

  closeWatch() {
    clearTimeout(this._watchReloadTimer);
    this._watchReloadTimer = null;

    if (this._watcher && typeof this._watcher.close === 'function') {
      try { this._watcher.close(); } catch {}
    }

    for (const watcher of this._watchers || []) {
      try { watcher.close(); } catch {}
    }

    this._watchers = [];
    this._watcher = null;

    if (this.loader && typeof this.loader.closeWatch === 'function') {
      try { this.loader.closeWatch(); } catch {}
    }
  }

  async close() {
    this.closeWatch();

    if (this._signalName && this._signalHandler) {
      try { process.off(this._signalName, this._signalHandler); } catch {}
      try { process.removeListener(this._signalName, this._signalHandler); } catch {}
    }

    this._signalName = null;
    this._signalHandler = null;
    this._dispatch('internal:dotenv:closed', { env: this.settings.env });
  }

  snapshot() {
    if (typeof this.loader.snapshot === 'function') return this.loader.snapshot();
    return this._fallbackSnapshot;
  }

  lastGoodSnapshot() {
    if (typeof this.loader.lastGoodSnapshot === 'function') return this.loader.lastGoodSnapshot();
    return this._fallbackSnapshot;
  }

  get(key, fallback = undefined) {
    if (!key) return fallback;
    const snap = this.snapshot();
    if (snap && typeof snap.get === 'function') return snap.get(key, fallback);
    if (Object.prototype.hasOwnProperty.call(process.env, key)) return process.env[key];
    return fallback;
  }

  has(key) {
    if (!key) return false;
    const snap = this.snapshot();
    if (snap?.values) return Object.prototype.hasOwnProperty.call(snap.values, key);
    if (typeof this.loader.has === 'function') return this.loader.has(key);
    return Object.prototype.hasOwnProperty.call(process.env, key);
  }

  string(key, fallback = undefined) {
    const value = this.get(key, fallback);
    return value === undefined || value === null ? fallback : String(value);
  }

  int(key, fallback = undefined) {
    const snap = this.snapshot();
    if (snap && typeof snap.getInt === 'function') return snap.getInt(key, fallback);
    const n = Number.parseInt(this.get(key), 10);
    return Number.isFinite(n) ? n : fallback;
  }

  number(key, fallback = undefined) {
    const snap = this.snapshot();
    if (snap && typeof snap.getNumber === 'function') return snap.getNumber(key, fallback);
    const n = Number(this.get(key));
    return Number.isFinite(n) ? n : fallback;
  }

  bool(key, fallback = undefined) {
    const snap = this.snapshot();
    if (snap && typeof snap.getBool === 'function') return snap.getBool(key, fallback);
    const value = this.get(key);
    if (value === undefined || value === null || value === '') return fallback;
    return parseBool(String(value), fallback);
  }

  duration(key, fallback = undefined) {
    const snap = this.snapshot();
    if (snap && typeof snap.getDuration === 'function') return snap.getDuration(key, fallback);
    return parseDurationMs(this.get(key), fallback);
  }

  bytes(key, fallback = undefined) {
    const snap = this.snapshot();
    if (snap && typeof snap.getBytes === 'function') return snap.getBytes(key, fallback);
    return parseBytes(this.get(key), fallback);
  }

  secret(key, fallback = undefined) {
    const value = this.string(key, fallback);
    if (this.settings.auditSecretAccess === true && key) {
      this._dispatch('internal:dotenv:secret-accessed', {
        key: String(key),
        classification: this.classify(key),
        found: value !== fallback && value !== undefined,
      });
    }
    return value;
  }

  classify(key) {
    return classifyKey(key, { schema: this.settings.schema || undefined });
  }

  toObject(options = {}) {
    const snap = this.snapshot();
    if (snap && typeof snap.toObject === 'function') return snap.toObject({ redacted: options.redacted === true });

    const raw = typeof this.loader.toObject === 'function'
      ? this.loader.toObject()
      : clonePlain(this.loader.currentConfig || process.env);

    return options.redacted === true ? redactConfig(raw, this.settings) : clonePlain(raw);
  }

  async metrics() {
    if (typeof this.loader.getMetricsJSON === 'function') return this.loader.getMetricsJSON();
    if (typeof this.loader.getMetrics === 'function') return this.loader.getMetrics();
    return {};
  }

  sourceFiles() {
    return [...new Set((this._sourceFiles || this.settings.files || []).filter(Boolean).map((file) => path.resolve(file)))];
  }

  sourcePlan({ full = false } = {}) {
    const plan = this._sourcePlan || (typeof this.loader.sourcePlan === 'function' ? this.loader.sourcePlan() : null);
    if (!plan) return null;
    if (full) return plan;

    return Object.freeze({
      version: plan.version,
      env: plan.env || this.settings.env,
      fingerprint: plan.fingerprint || null,
      sourceCount: plan.sources?.length || this.sourceFiles().length,
      missingCount: plan.missing?.length || 0,
      sources: Object.freeze((plan.sources || []).map((source) => Object.freeze({
        id: source.id,
        role: source.role,
        priority: source.priority,
        relativePath: source.relativePath || relativeToRoot(this.settings.root, source.path),
        encrypted: source.encrypted === true,
      }))),
    });
  }

  sources() {
    const plan = this.sourcePlan();
    if (plan?.sources) return [...plan.sources];
    return this.sourceFiles().map((file) => ({
      id: null,
      role: 'file',
      priority: null,
      relativePath: relativeToRoot(this.settings.root, file),
      encrypted: String(file).endsWith('.enc'),
    }));
  }

  explain(key) {
    if (!key) return null;
    const snap = this.snapshot();
    if (snap && typeof snap.explain === 'function') return snap.explain(key);
    if (typeof this.loader.explain === 'function') return this.loader.explain(key);
    return null;
  }

  health() {
    const loaderHealth = typeof this.loader.health === 'function' ? this.loader.health() : null;
    const snap = this.snapshot();

    return {
      ok: this._lastStatus !== 'failed' && this._lastStatus !== 'rejected' && (loaderHealth?.ok ?? true),
      provider: 'dotenv',
      status: this._lastStatus,
      env: this.settings.env,
      production: this.settings.production,
      loaded: this.loaded,
      loadedAt: this._lastLoadedAt,
      sources: this.sources(),
      sourcePlan: this.sourcePlan(),
      watcher: !!this._watcher,
      watchers: this._watchers?.length || 0,
      signal: this._signalName,
      snapshot: snap && typeof snap.health === 'function'
        ? snap.health()
        : (loaderHealth?.snapshot || null),
      diagnostics: this._lastDiagnostics,
      lastError: redactError(this._lastError),
    };
  }

  settingsView() {
    return publicSettings(this.settings);
  }

  _dispatch(event, payload = {}) {
    const events = safeResolve(this.app, 'events');
    try {
      if (events && typeof events.dispatch === 'function') return events.dispatch(event, payload);
      if (events && typeof events.emit === 'function') return events.emit(event, payload);
    } catch (error) {
      log(this.logger, 'warn', '[DotenvServiceProvider] Event dispatch failed.', redactError(error));
    }
    return undefined;
  }
}

/* --------------------------- service provider ---------------------------- */

export class RawNodeDotenvServiceProvider {
  static dependencies = ['app'];
  static priority = -100;

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._loader = null;
    this._manager = null;
  }

  async register() {
    const logger = resolveLogger(this.app);
    const settings = await normalizeDotenvSettings(this.app);
    this._settings = settings;

    const loader = this._createLoader(settings, logger);
    const manager = new RawNodeDotenvManager(this.app, loader, settings, logger);

    this._loader = loader;
    this._manager = manager;

    this._wireLoaderEvents(loader, manager);
    this._registerBindings(loader, manager, settings);

    if (settings.eagerLoad) {
      await manager.load('initial', { throwOnError: settings.failFast });
    }

    // Environment Studio is installed after the initial transactional load so
    // its own .env.d policy is available. Installation binds lazy services and
    // provider-owned commands only; it performs no scan, watcher, network, or
    // background work during provider registration.
    installEnvironmentStudio(this.app, {
      provider: this,
      loader,
      manager,
      settings,
    });
  }

  async boot(context = {}) {
    if (!this._manager) return;

    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    this._manager.logger = resolveLogger(this.app);

    if (!this._manager.loaded && this._settings?.eagerLoad !== false) {
      await this._manager.ready();
    }

    if (startBackground && this._settings?.watch) await this._manager.watch();
    if (startBackground && this._settings?.reloadSignal) this._manager.listenToSignal(this._settings.reloadSignal);

    const health = this._manager.health();
    const level = health.ok ? 'info' : 'warn';
    // log(this._manager.logger, level, '[DotenvServiceProvider] Environment foundation ready.', {
    //   env: health.env,
    //   status: health.status,
    //   snapshot: health.snapshot,
    //   encrypted: this._manager.settingsView().encrypted,
    //   watch: startBackground && this._settings?.watch === true,
    //   sourceCount: health.sourcePlan?.sourceCount || health.sources?.length || 0,
    //   sourceFingerprint: health.sourcePlan?.fingerprint || null,
    // });

    this._manager._dispatch('internal:dotenv:ready', health);
  }

  async teardown() {
    const logger = resolveLogger(this.app);
    try {
      if (this._manager) await this._manager.close();
    } catch (error) {
      log(logger, 'warn', '[DotenvServiceProvider] Dotenv teardown failed.', redactError(error));
    }
  }

  _createLoader(settings, logger) {
    const options = {
      logger,
      debug: settings.debug,
      env: settings.env,
      policy: settings.policy,
      enableMetrics: true,
      maskSensitive: settings.maskSensitive,
      maskKeys: [...settings.maskKeys],
      batchSize: settings.batchSize,
      watchDebounceMs: settings.debounceMs,
    };

    if (DotenvClass && DotenvClass !== Object && DotenvClass.prototype) {
      try {
        return new DotenvClass(options);
      } catch (error) {
        log(logger, 'warn', '[DotenvServiceProvider] Could not instantiate Dotenv class; falling back to shared singleton.', redactError(error));
      }
    }

    if (dotenvDefault && typeof dotenvDefault === 'object') {
      Object.assign(dotenvDefault, options);
      return dotenvDefault;
    }

    throw new Error('Unable to create RawNode dotenv loader from #dotenv.');
  }

  _registerBindings(loader, manager, settings) {
    const app = this.app;

    app.singleton('dotenv', () => loader);
    app.singleton('dotenv.manager', () => manager);
    app.singleton('dotenv.settings', () => manager.settingsView());
    app.singleton('dotenv.health', () => ({ current: () => manager.health() }));
    app.singleton('dotenv.metrics', () => ({ current: () => manager.metrics() }));
    app.singleton('dotenv.snapshot', () => ({ current: () => manager.snapshot(), lastGood: () => manager.lastGoodSnapshot() }));
    app.singleton('dotenv.sources', () => ({ current: () => manager.sources(), plan: (options) => manager.sourcePlan(options) }));
    app.singleton('dotenv.explain', () => ({ get: (key) => manager.explain(key) }));
    app.singleton('env', () => manager);
    app.singleton('config.env', () => manager);
    app.singleton('config.snapshot', () => ({ current: () => manager.snapshot(), health: () => manager.health() }));

    if (typeof app.dotenv !== 'function') app.dotenv = () => app.resolve('dotenv.manager');
    if (typeof app.env !== 'function') app.env = (key, fallback) => app.resolve('dotenv.manager').get(key, fallback);
    if (typeof app.secret !== 'function') app.secret = (key, fallback) => app.resolve('dotenv.manager').secret(key, fallback);
    if (typeof app.configSnapshot !== 'function') app.configSnapshot = () => app.resolve('dotenv.manager').snapshot();
    if (typeof app.envSources !== 'function') app.envSources = () => app.resolve('dotenv.manager').sources();
    if (typeof app.envExplain !== 'function') app.envExplain = (key) => app.resolve('dotenv.manager').explain(key);

    if (settings.debug) {
      // log(resolveLogger(app), 'info', '[DotenvServiceProvider] Bindings registered.', {
      //   bindings: [
      //     'dotenv',
      //     'dotenv.manager',
      //     'dotenv.settings',
      //     'dotenv.health',
      //     'dotenv.metrics',
      //     'dotenv.snapshot',
      //     'dotenv.sources',
      //     'dotenv.explain',
      //     'env',
      //     'config.env',
      //     'config.snapshot',
      //   ],
      // });
    }
  }

  _wireLoaderEvents(loader, manager) {
    if (!loader || typeof loader.on !== 'function') return;

    loader.on('loaded', (config) => {
      manager._dispatch('internal:dotenv:loader-loaded', {
        env: manager.settings.env,
        size: Object.keys(config || {}).length,
      });
    });

    loader.on('cascadeLoaded', (config) => {
      manager._dispatch('internal:dotenv:loader-cascade-loaded', {
        env: manager.settings.env,
        size: Object.keys(config || {}).length,
      });
    });

    loader.on('layeredLoaded', (config) => {
      manager._dispatch('internal:dotenv:loader-layered-loaded', {
        env: manager.settings.env,
        size: Object.keys(config || {}).length,
        sourcePlan: manager.sourcePlan(),
      });
    });

    loader.on('reloaded', (config) => {
      manager._lastStatus = 'reloaded';
      manager._lastLoadedAt = new Date().toISOString();
      manager._dispatch('internal:dotenv:loader-reloaded', {
        env: manager.settings.env,
        size: Object.keys(config || {}).length,
        health: manager.health(),
      });
    });

    loader.on('reloadRejected', (payload) => {
      manager._lastStatus = 'rejected';
      manager._dispatch('internal:dotenv:loader-reload-rejected', {
        env: manager.settings.env,
        payload: isPlainObject(payload) ? { ...payload, config: undefined } : payload,
      });
    });

    loader.on('error', (error) => {
      manager._lastError = error;
      manager._dispatch('internal:dotenv:error', {
        env: manager.settings.env,
        error: redactError(error),
      });
    });
  }
}

/**
 * Backward-compatible provider name used by existing RawNode apps.
 */
export class DotenvServiceProvider extends RawNodeDotenvServiceProvider {}

export default DotenvServiceProvider;
