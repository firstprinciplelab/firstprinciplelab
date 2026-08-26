
'use strict';

// src/foundation/providers/DotenvServiceProvider.js

import fs from 'node:fs';
import path from 'node:path';
import { readFile, readdir, access } from 'node:fs/promises';

import dotenvDefault, * as DotenvModule from '#dotenv';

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
  return path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(root, raw);
}

function resolveEnvTemplate(root, value, env, fallbackName) {
  const raw = String(value == null || value === '' ? fallbackName : value).replaceAll('{env}', env);
  return resolveFile(root, raw, fallbackName);
}

async function pathExists(file) {
  try {
    await access(file, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readBootstrapEnvironment(file) {
  if (!(await pathExists(file))) return undefined;
  try {
    const source = await readFile(file, 'utf8');
    let selected;
    for (const rawLine of source.split(/\r\n|\n|\r/)) {
      let line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('export ')) line = line.slice(7).trim();
      const match = line.match(/^(APP_ENV|NODE_ENV)\s*=\s*(.*)$/);
      if (!match) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      } else {
        const comment = value.indexOf(' #');
        if (comment !== -1) value = value.slice(0, comment).trim();
      }
      if (value) selected = value;
      if (match[1] === 'APP_ENV' && value) return value;
    }
    return selected;
  } catch {
    return undefined;
  }
}

async function discoverFragmentFiles(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.env'))
      .map((entry) => path.join(directory, entry.name))
      .sort((left, right) => path.basename(left).localeCompare(path.basename(right)));
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
}

function normalizeLayer(root, entry, defaults = {}) {
  const source = typeof entry === 'string' ? { path: entry } : (isPlainObject(entry) ? entry : {});
  if (!source.path) throw new TypeError('Dotenv layer requires a path.');
  const file = resolveFile(root, source.path, source.path);
  return Object.freeze({
    path: file,
    label: source.label || defaults.label || path.basename(file),
    source: source.source || defaults.source || 'file',
    strategy: source.strategy || defaults.strategy || 'override',
    required: source.required === true || defaults.required === true,
  });
}

function uniqueLayers(layers) {
  const seen = new Set();
  const output = [];
  for (const layer of layers || []) {
    if (!layer?.path) continue;
    const key = path.resolve(layer.path);
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(layer);
  }
  return output;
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

function readAppDotenvOptions(app) {
  const candidates = [
    app?.options?.dotenv,
    app?.config?.dotenv,
    app?.dotenvOptions,
    safeConfigGet(app, 'dotenv', undefined),
    safeConfigGet(app, 'app.dotenv', undefined),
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

function summarizeLoadResult(result, settings) {
  const parsed = result?.parsed || {};
  const diagnostics = redactDiagnosticList(result?.diagnostics || result?.errors || []);

  return {
    ok: !result?.error && !(Array.isArray(result?.errors) && result.errors.length > 0),
    size: Object.keys(parsed || {}).length,
    parsed: redactConfig(parsed, settings),
    diagnostics,
    error: result?.error ? redactError(result.error) : null,
  };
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
  const opts = readAppDotenvOptions(app);

  const baseFile = resolveFile(
    root,
    opts.baseFile || opts.file || opts.path || envString('DOTENV_BASE_FILE') || envString('DOTENV_FILE') || envString('DOTENV_PATH'),
    '.env'
  );
  const bootstrapEnvironment = await readBootstrapEnvironment(baseFile);
  const env = String(
    opts.env ||
    envString('DOTENV_ENV') ||
    envString('APP_ENV') ||
    envString('NODE_ENV') ||
    bootstrapEnvironment ||
    'development'
  ).trim();

  const production = parseBool(opts.production, env === 'production' || env === 'prod');

  const fragmentDirectory = resolveFile(
    root,
    opts.fragmentDirectory || opts.fragmentDir || envString('DOTENV_FRAGMENT_DIR'),
    '.env.d',
  );
  const environmentDirectory = resolveFile(
    root,
    opts.environmentDirectory || opts.environmentDir || envString('DOTENV_ENVIRONMENT_DIR'),
    '.env.environments',
  );
  const secretFile = opts.secretFile === false
    ? null
    : resolveFile(root, opts.secretFile || envString('DOTENV_SECRETS_FILE'), '.env.secrets.local');
  const localFile = opts.localFile === false
    ? null
    : resolveFile(root, opts.localFile || envString('DOTENV_LOCAL_FILE'), '.env.local');
  const envLocalFile = opts.envLocalFile === false
    ? null
    : resolveEnvTemplate(root, opts.envLocalFile || envString('DOTENV_ENV_LOCAL_FILE'), env, `.env.${env}.local`);
  const legacyEnvFile = opts.legacyEnvFile === false
    ? null
    : resolveEnvTemplate(root, opts.legacyEnvFile || envString('DOTENV_LEGACY_ENV_FILE'), env, `.env.${env}`);
  const structuredEnvFile = opts.envFile === false
    ? null
    : resolveEnvTemplate(
        root,
        opts.envFile || envString('DOTENV_ENV_FILE'),
        env,
        path.join('.env.environments', `${env}.env`),
      );

  const fragmentsEnabled = envBool('DOTENV_FRAGMENTS', parseBool(opts.fragments ?? opts.fragmented, true));
  const discoveredFragments = fragmentsEnabled ? await discoverFragmentFiles(fragmentDirectory) : [];
  const explicitLayerInput = Array.isArray(opts.layers) && opts.layers.length
    ? opts.layers
    : (Array.isArray(opts.files) && opts.files.length ? opts.files : null);

  const conventionPresent = discoveredFragments.length > 0
    || await pathExists(environmentDirectory)
    || (secretFile ? await pathExists(secretFile) : false)
    || (localFile ? await pathExists(localFile) : false);
  const layered = envBool(
    'DOTENV_LAYERED',
    parseBool(opts.layered, !!explicitLayerInput || conventionPresent),
  );

  let layers;
  if (explicitLayerInput) {
    layers = explicitLayerInput.map((entry) => normalizeLayer(root, entry));
  } else if (layered) {
    layers = [normalizeLayer(root, { path: baseFile, label: 'bootstrap', required: opts.baseRequired === true })];
    if (secretFile) layers.push(normalizeLayer(root, { path: secretFile, label: 'local-secrets', source: 'secret-file' }));
    for (const file of discoveredFragments) {
      layers.push(normalizeLayer(root, { path: file, label: `fragment:${path.basename(file)}`, source: 'fragment' }));
    }
    if (opts.includeLegacyEnvFile === true && legacyEnvFile) {
      layers.push(normalizeLayer(root, { path: legacyEnvFile, label: `legacy-environment:${env}`, source: 'environment' }));
    }
    if (structuredEnvFile) {
      layers.push(normalizeLayer(root, { path: structuredEnvFile, label: `environment:${env}`, source: 'environment' }));
    }
    if (envLocalFile) layers.push(normalizeLayer(root, { path: envLocalFile, label: `environment-local:${env}`, source: 'local' }));
    if (localFile) layers.push(normalizeLayer(root, { path: localFile, label: 'local-overrides', source: 'local' }));
  } else {
    const envFile = opts.envFile === false
      ? null
      : resolveFile(root, opts.envFile || envString('DOTENV_ENV_FILE') || `.env.${env}`, `.env.${env}`);
    layers = [normalizeLayer(root, { path: baseFile, label: 'bootstrap' })];
    if (envFile) layers.push(normalizeLayer(root, { path: envFile, label: `environment:${env}`, source: 'environment' }));
  }

  layers = uniqueLayers(layers);
  const files = layers.map((layer) => layer.path);
  const envFile = layered ? structuredEnvFile : (layers[1]?.path || null);

  const schemaCandidate = opts.schema || opts.schemaPath || envString('DOTENV_SCHEMA');
  const { schema, schemaPath } = await loadSchema(schemaCandidate, root);

  const maskKeys = Array.isArray(opts.maskKeys)
    ? opts.maskKeys
    : String(envString('DOTENV_MASK_KEYS') || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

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
  const watch = envBool('DOTENV_WATCH', parseBool(opts.watch, false));
  const maskSensitive = envBool('DOTENV_MASK_SENSITIVE', parseBool(opts.maskSensitive, true));
  const rollbackOnFailure = envBool('DOTENV_ROLLBACK_ON_FAILURE', parseBool(opts.rollbackOnFailure, true));
  const policyIncludesProcessEnv = envBool('DOTENV_POLICY_INCLUDE_PROCESS_ENV', parseBool(opts.policyIncludesProcessEnv ?? opts.includeProcessEnvForPolicy, true));
  const processEnvPrecedence = envBool('DOTENV_PROCESS_ENV_PRECEDENCE', parseBool(opts.processEnvPrecedence, true));
  const enforceRoot = envBool('DOTENV_ENFORCE_ROOT', parseBool(opts.enforceRoot, true));
  const debug = envBool('DOTENV_DEBUG', parseBool(opts.debug, false));

  const duplicatePolicy = String(
    opts.duplicatePolicy || envString('DOTENV_DUPLICATE_POLICY') || (production ? 'error' : 'warn'),
  ).trim().toLowerCase();
  const missingFilePolicy = String(
    opts.missingFilePolicy || envString('DOTENV_MISSING_FILE_POLICY') || 'ignore',
  ).trim().toLowerCase();

  const debounceMs = envInt('DOTENV_DEBOUNCE_MS', toNumber(opts.debounceMs ?? opts.watchDebounceMs, 100));
  const batchSize = envInt('DOTENV_BATCH_SIZE', toNumber(opts.batchSize, 64));
  const maxFileBytes = envString('DOTENV_MAX_FILE_BYTES') || opts.maxFileBytes || undefined;
  const reloadSignal = normalizeSignal(opts.reloadSignal || envString('DOTENV_RELOAD_SIGNAL'));

  return Object.freeze({
    root,
    env,
    production,
    layered,
    fragmentsEnabled,
    fragmentDirectory,
    environmentDirectory,
    secretFile,
    localFile,
    envLocalFile,
    legacyEnvFile,
    baseFile,
    path: baseFile,
    envFile,
    layers: Object.freeze(layers),
    files: Object.freeze(files),
    schema,
    schemaPath,
    cascade,
    override,
    eagerLoad,
    enforcePolicy,
    failFast,
    watch,
    debounceMs,
    reloadSignal,
    maskSensitive,
    maskKeys: Object.freeze(maskKeys),
    rollbackOnFailure,
    policyIncludesProcessEnv,
    processEnvPrecedence,
    enforceRoot,
    duplicatePolicy,
    missingFilePolicy,
    debug,
    batchSize,
    maxFileBytes,
    encoding: opts.encoding || envString('DOTENV_ENCODING') || 'utf8',
    decryptor,
    decryptOptions: isPlainObject(opts.decryptOptions) ? opts.decryptOptions : {},
    decryption,
    warnUnknown: envBool('DOTENV_WARN_UNKNOWN', parseBool(opts.warnUnknown, false)),
    policy: isPlainObject(opts.policy) ? opts.policy : {},
    source: 'file',
  });
}

function publicSettings(settings) {
  return Object.freeze({
    root: settings.root,
    env: settings.env,
    production: settings.production,
    layered: settings.layered,
    fragmentsEnabled: settings.fragmentsEnabled,
    fragmentDirectory: settings.fragmentDirectory,
    environmentDirectory: settings.environmentDirectory,
    secretFile: settings.secretFile,
    localFile: settings.localFile,
    baseFile: settings.baseFile,
    envFile: settings.envFile,
    layers: settings.layers.map((layer) => ({ ...layer })),
    files: [...settings.files],
    duplicatePolicy: settings.duplicatePolicy,
    missingFilePolicy: settings.missingFilePolicy,
    processEnvPrecedence: settings.processEnvPrecedence,
    enforceRoot: settings.enforceRoot,
    schemaPath: settings.schemaPath,
    cascade: settings.cascade,
    override: settings.override,
    eagerLoad: settings.eagerLoad,
    enforcePolicy: settings.enforcePolicy,
    failFast: settings.failFast,
    watch: settings.watch,
    debounceMs: settings.debounceMs,
    reloadSignal: settings.reloadSignal,
    maskSensitive: settings.maskSensitive,
    batchSize: settings.batchSize,
    maxFileBytes: settings.maxFileBytes,
    decryptor: settings.decryptor || null,
    encrypted: !!(settings.decryptor || settings.decryption || process.env.DOTENV_KEY),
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
      files: [...this.settings.files],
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

      const policy = await this._validatePolicy(parsed);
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
    if (this.settings.layered && typeof this.loader.layeredConfigStream === 'function') {
      return this.loader.layeredConfigStream(options);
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

    throw new Error('The configured dotenv loader does not expose configStream(), cascadeConfigStream(), or config().');
  }

  _buildLoadOptions(reason, options = {}) {
    return {
      path: this.settings.path,
      baseFile: this.settings.baseFile,
      env: this.settings.env,
      envFile: this.settings.envFile,
      layers: this.settings.layered ? this.settings.layers.map((layer) => ({ ...layer })) : undefined,
      files: this.settings.layered ? [...this.settings.files] : undefined,
      rootPath: this.settings.root,
      enforceRoot: this.settings.enforceRoot,
      duplicatePolicy: this.settings.duplicatePolicy,
      missingFilePolicy: this.settings.missingFilePolicy,
      processEnvPrecedence: this.settings.processEnvPrecedence,
      override: options.override ?? this.settings.override,
      schema: this.settings.schema || undefined,
      // The provider validates the merged runtime environment itself.
      // This avoids false production failures when APP_KEY/JWT_SECRET are injected
      // by the process manager instead of coming from a .env file.
      enforcePolicy: false,
      production: this.settings.production,
      policy: this.settings.policy,
      warnUnknown: this.settings.warnUnknown,
      debug: this.settings.debug,
      encoding: this.settings.encoding,
      maskSensitive: this.settings.maskSensitive,
      maskKeys: [...this.settings.maskKeys],
      debounceMs: this.settings.debounceMs,
      batchSize: this.settings.batchSize,
      maxFileBytes: this.settings.maxFileBytes,
      decryptor: this.settings.decryptor || undefined,
      decryptOptions: this.settings.decryptOptions,
      decryption: this.settings.decryption || undefined,
      reason,
    };
  }

  async _validatePolicy(parsed) {
    if (!this.settings.enforcePolicy) return { ok: true, diagnostics: [] };

    const policyMap = this.settings.policyIncludesProcessEnv
      ? { ...cloneProcessEnv(), ...parsed }
      : parsed;

    return validateEnterprisePolicy(policyMap, {
      env: this.settings.env,
      production: this.settings.production,
      schema: this.settings.schema || undefined,
      files: this.settings.files,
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
      previousChecksum: previous?.checksum || null,
    });
  }

  watch() {
    if (this._watcher) return this._watcher;
    if (!this.settings.watch) return null;

    const watchers = [];
    const directories = new Map();

    for (const file of this.settings.files) {
      const directory = path.dirname(file);
      const basename = path.basename(file);
      if (!directories.has(directory)) directories.set(directory, new Set());
      directories.get(directory).add(basename);
    }

    try {
      for (const [directory, basenames] of directories) {
        const watcher = fs.watch(directory, (eventType, filename) => {
          const changed = filename ? String(filename) : null;
          if (changed && !basenames.has(changed)) return;

          clearTimeout(this._watchReloadTimer);
          this._watchReloadTimer = setTimeout(async () => {
            await this.reload({ reason: `file:${eventType || 'change'}:${changed || path.basename(directory)}` });
          }, this.settings.debounceMs);
        });
        watchers.push(watcher);
      }

      this._watchers = watchers;
      this._watcher = {
        close: () => {
          for (const watcher of watchers) {
            try { watcher.close(); } catch {}
          }
        },
      };

      this._dispatch('internal:dotenv:watching', {
        env: this.settings.env,
        files: [...this.settings.files],
        directories: Array.from(directories.keys()),
        debounceMs: this.settings.debounceMs,
        watchers: watchers.length,
      });

      return this._watcher;
    } catch (error) {
      for (const watcher of watchers) {
        try { watcher.close(); } catch {}
      }
      this._watchers = [];
      this._watcher = null;
      this._lastError = error;
      this._dispatch('internal:dotenv:watch-failed', { error: redactError(error) });
      if (this.settings.failFast) throw error;
      log(this.logger, 'warn', '[DotenvServiceProvider] Could not start dotenv watcher.', redactError(error));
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
    if (snap?.values && Object.prototype.hasOwnProperty.call(snap.values, key)) return snap.values[key];
    if (Object.prototype.hasOwnProperty.call(process.env, key)) return process.env[key];
    if (typeof this.loader.get === 'function') {
      const value = this.loader.get(key);
      return value === undefined ? fallback : value;
    }
    return fallback;
  }

  has(key) {
    if (!key) return false;
    const snap = this.snapshot();
    if (snap?.values && Object.prototype.hasOwnProperty.call(snap.values, key)) return true;
    if (Object.prototype.hasOwnProperty.call(process.env, key)) return true;
    if (typeof this.loader.has === 'function') return this.loader.has(key);
    return false;
  }

  string(key, fallback = undefined) {
    const value = this.get(key, fallback);
    return value === undefined || value === null ? fallback : String(value);
  }

  int(key, fallback = undefined) {
    const n = Number.parseInt(this.get(key), 10);
    return Number.isFinite(n) ? n : fallback;
  }

  number(key, fallback = undefined) {
    const n = Number(this.get(key));
    return Number.isFinite(n) ? n : fallback;
  }

  bool(key, fallback = undefined) {
    const value = this.get(key);
    if (value === undefined || value === null || value === '') return fallback;
    return parseBool(String(value), fallback);
  }

  duration(key, fallback = undefined) {
    return parseDurationMs(this.get(key), fallback);
  }

  bytes(key, fallback = undefined) {
    return parseBytes(this.get(key), fallback);
  }

  secret(key, fallback = undefined) {
    return this.string(key, fallback);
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
      layered: this.settings.layered,
      files: [...this.settings.files],
      layers: this.settings.layers.map((layer) => ({ label: layer.label, path: layer.path, source: layer.source, strategy: layer.strategy })),
      duplicatePolicy: this.settings.duplicatePolicy,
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
  }

  async boot() {
    if (!this._manager) return;

    this._manager.logger = resolveLogger(this.app);

    if (!this._manager.loaded && this._settings?.eagerLoad !== false) {
      await this._manager.ready();
    }

    if (this._settings?.watch) this._manager.watch();
    if (this._settings?.reloadSignal) this._manager.listenToSignal(this._settings.reloadSignal);

    const health = this._manager.health();
    const level = health.ok ? 'info' : 'warn';
    log(this._manager.logger, level, '[DotenvServiceProvider] Environment foundation ready.', {
      env: health.env,
      status: health.status,
      snapshot: health.snapshot,
      encrypted: this._manager.settingsView().encrypted,
      watch: this._settings?.watch === true,
    });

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
    app.singleton('env', () => manager);
    app.singleton('config.env', () => manager);
    app.singleton('config.snapshot', () => ({ current: () => manager.snapshot(), health: () => manager.health() }));

    if (typeof app.dotenv !== 'function') app.dotenv = () => app.resolve('dotenv.manager');
    if (typeof app.env !== 'function') app.env = (key, fallback) => app.resolve('dotenv.manager').get(key, fallback);
    if (typeof app.secret !== 'function') app.secret = (key, fallback) => app.resolve('dotenv.manager').secret(key, fallback);
    if (typeof app.configSnapshot !== 'function') app.configSnapshot = () => app.resolve('dotenv.manager').snapshot();

    if (settings.debug) {
      log(resolveLogger(app), 'info', '[DotenvServiceProvider] Bindings registered.', {
        bindings: [
          'dotenv',
          'dotenv.manager',
          'dotenv.settings',
          'dotenv.health',
          'dotenv.metrics',
          'dotenv.snapshot',
          'env',
          'config.env',
          'config.snapshot',
        ],
      });
    }
  }

  _wireLoaderEvents(loader, manager) {
    if (!loader || typeof loader.on !== 'function') return;

    loader.on('loaded', (config) => {
      manager._dispatch('internal:dotenv:loader-loaded', {
        env: manager.settings.env,
        config: redactConfig(config, manager.settings),
      });
    });

    loader.on('cascadeLoaded', (config) => {
      manager._dispatch('internal:dotenv:loader-cascade-loaded', {
        env: manager.settings.env,
        config: redactConfig(config, manager.settings),
      });
    });

    loader.on('layersLoaded', (config) => {
      manager._dispatch('internal:dotenv:loader-layers-loaded', {
        env: manager.settings.env,
        files: [...manager.settings.files],
        config: redactConfig(config, manager.settings),
      });
    });

    loader.on('reloaded', (config) => {
      manager._lastStatus = 'reloaded';
      manager._lastLoadedAt = new Date().toISOString();
      manager._dispatch('internal:dotenv:loader-reloaded', {
        env: manager.settings.env,
        config: redactConfig(config, manager.settings),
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