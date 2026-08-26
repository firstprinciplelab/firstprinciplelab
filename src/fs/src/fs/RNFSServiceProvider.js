'use strict';
// Canonical RNFS provider shared by standalone RNFS and RawNode Foundation.
import path from 'node:path';
import crypto from 'node:crypto';
import { createRNFS } from './RNFS.js';
import { setFilesystemFacadeApplication, clearFilesystemFacadeApplication } from './facades.js';
import { createStorageStudio, registerStorageStudioCommands } from './studio/index.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const SECRET_KEY = /secret|token|password|private.?key|access.?key|credential|account.?key|sas|signature/i;
const S3_LIKE = new Set([
  's3', 'aws', 'spaces', 'digitalocean', 'digital-ocean', 'digitalocean-spaces',
  'digital-ocean-spaces', 'do', 'r2', 'cloudflare', 'cloudflare-r2', 'wasabi',
  'b2', 'backblaze', 'backblaze-b2', 'linode', 'linode-objects',
  'linode-object-storage', 'vultr', 'vultr-objects', 'scaleway', 'scaleway-objects',
  'minio', 'ceph', 'radosgw', 'garage', 'seaweedfs', 'oracle', 'oci',
  'google-s3', 'gcs-s3', 's3-compatible', 's3compatible', 's3compat',
  'object', 'objectstorage',
]);
const GCS_LIKE = new Set(['gcs', 'google', 'gcp', 'google-cloud-storage', 'firebase']);
const AZURE_LIKE = new Set(['azure', 'abs', 'blob', 'azure-blob']);
const WEBDAV_LIKE = new Set(['webdav', 'dav']);
const HTTP_LIKE = new Set(['http', 'https', 'cdn']);


const RESERVED_FILESYSTEM_SECTIONS = new Set([
  'enabled',
  'default',
  'failFast',
  'strictConfig',
  'autoDisableIncompleteMounts',
  'bootTimeoutMs',
  'closeTimeoutMs',
  'audit',
  'limits',
  'encryption',
  'health',
  'metrics',
  'tenancy',
  'policies',
  'metadata',
  'links',
  'compatibility',
  'execution',
  'network',
  'reconciliation',
  'integrity',
  'credentials',
  'transfers',
  'multipart',
  'quotas',
]);

const INVOCATION_STORAGE = Symbol.for('rawnode.foundation.invocation.storage');
const APPLICATION_INVOCATION_CONTEXT = Symbol.for('rawnode.foundation.invocation.context');

function currentInvocationContext(app = null) {
  try {
    const active = globalThis[INVOCATION_STORAGE]?.getStore?.();
    if (active && typeof active === 'object') return active;
  } catch {}
  const fallback = app?.[APPLICATION_INVOCATION_CONTEXT];
  return fallback && typeof fallback === 'object' ? fallback : null;
}

function allowsBackgroundAutoStart(app = null) {
  const context = currentInvocationContext(app);
  if (!context || context.kind !== 'console') return true;
  return context.allowBackgroundAutoStart === true;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = clone(item);
    return out;
  }
  return value;
}

function deepMerge(base, ...sources) {
  const out = clone(isPlainObject(base) ? base : {});

  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else out[key] = clone(value);
    }
  }

  return out;
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const str = String(value).trim();
  return str === '' ? fallback : str;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function parseBytes(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;

  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)?\s*$/i.exec(String(value));
  if (!match) return fallback;

  const amount = Number(match[1]);
  const unit = String(match[2] || 'b').toLowerCase();
  const scale = unit === 'tb' || unit === 'tib' ? 1024 ** 4
    : unit === 'gb' || unit === 'gib' ? 1024 ** 3
      : unit === 'mb' || unit === 'mib' ? 1024 ** 2
        : unit === 'kb' || unit === 'kib' ? 1024
          : 1;

  return Number.isFinite(amount) ? Math.max(0, Math.trunc(amount * scale)) : fallback;
}

function safeHas(app, key) {
  try { return !!app?.container?.has?.(key); } catch { return false; }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'config' || key === 'app') {
      const value = app?.resolve?.(key);
      return value === undefined || value === null ? fallback : value;
    }
  } catch {}
  return fallback;
}

function safeConfigGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key, fallback);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function loggerCall(logger, method, ...args) {
  try {
    const fn = logger?.[method] || logger?.log;
    if (typeof fn === 'function') fn.apply(logger, args);
  } catch {}
}

function normalizeDriver(driver) {
  return String(driver || 'local').trim().toLowerCase();
}

function normalizeMountName(name) {
  return String(name || '').trim();
}

function normalizeObjectPath(value) {
  let out = String(value || '').replace(/\\/g, '/');
  out = out.replace(/^\/+/, '').replace(/\/+/g, '/');
  return out;
}

function legacyTenantSegment(tenantId) {
  return String(tenantId).replace(/[^a-zA-Z0-9_.-]/g, '_');
}

function collisionSafeTenantSegment(tenantId) {
  const raw = String(tenantId);
  const slug = legacyTenantSegment(raw).replace(/^[_\.]+|[_\.]+$/g, '').slice(0, 64) || 'tenant';
  const digest = crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 16);
  return `${slug}--${digest}`;
}

function tenantSegment(tenantId, strategy = 'legacy') {
  return String(strategy).toLowerCase() === 'hashed'
    ? collisionSafeTenantSegment(tenantId)
    : legacyTenantSegment(tenantId);
}

function uriForMount(mountName, mountCfg, objectPath = '') {
  const driver = normalizeDriver(mountCfg?.driver || mountCfg?.type);
  const scheme = mountCfg?.scheme || defaultSchemeForDriver(driver);
  return `${scheme}://${mountName}/${normalizeObjectPath(objectPath)}`;
}

function defaultSchemeForDriver(driver) {
  if (driver === 'local' || driver === 'file') return 'local';
  if (GCS_LIKE.has(driver)) return 'gcs';
  if (AZURE_LIKE.has(driver)) return 'azure';
  if (WEBDAV_LIKE.has(driver)) return 'webdav';
  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return 'memory';
  if (HTTP_LIKE.has(driver)) return driver === 'https' ? 'https' : 'http';
  return 's3';
}

function isProd() {
  const env = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  return env === 'production' || env === 'prod';
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!isPlainObject(value)) return value;

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item);
  }
  return out;
}

function credentialValue(cfg, key) {
  return cfg?.[key] ?? cfg?.credentials?.[key];
}

function hasCredentialPair(cfg) {
  return !!(credentialValue(cfg, 'accessKeyId') && credentialValue(cfg, 'secretAccessKey'));
}

function missingRequiredFields(name, cfg, defaultDisk) {
  const driver = normalizeDriver(cfg.driver || cfg.type);
  const missing = [];

  if (driver === 'local' || driver === 'file') {
    if (!cfg.root) missing.push('root');
    return missing;
  }

  if (driver === 'memory' || driver === 'mem' || driver === 'testing') return missing;

  if (S3_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if ((driver === 'r2' || driver === 'cloudflare' || driver === 'cloudflare-r2') && !cfg.accountId && !cfg.endpoint) {
      missing.push('accountId|endpoint');
    }
    if (!hasCredentialPair(cfg)) missing.push('accessKeyId+secretAccessKey');
    return missing;
  }

  if (GCS_LIKE.has(driver)) {
    if (!cfg.bucket) missing.push('bucket');
    if (!cfg.clientEmail && !cfg.credentials?.clientEmail) missing.push('clientEmail');
    if (!cfg.privateKey && !cfg.credentials?.privateKey) missing.push('privateKey');
    return missing;
  }

  if (AZURE_LIKE.has(driver)) {
    if (!cfg.account) missing.push('account');
    if (!cfg.container) missing.push('container');
    if (!cfg.accountKey && !cfg.credentials?.accountKey) missing.push('accountKey');
    return missing;
  }

  if (WEBDAV_LIKE.has(driver) || HTTP_LIKE.has(driver)) {
    if (!cfg.baseUrl && !cfg.url && !cfg.endpoint) missing.push('baseUrl|url|endpoint');
    return missing;
  }

  if (name === defaultDisk && !cfg.driver) missing.push('driver');
  return missing;
}

function normalizePrivateKey(value) {
  if (typeof value !== 'string') return value;
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  return app?.container?.singleton?.(key, factory);
}

function bindInstance(app, key, value) {
  if (safeHas(app, key)) return false;
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else bindSingleton(app, key, () => value);
  return true;
}

function tagBinding(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags);
  } catch {}
}

function assertExplicitTransportStart(app, operation = 'storage:studio.listen') {
  const context = currentInvocationContext(app);
  if (context?.kind === 'console' && context.allowTransportStart !== true) {
    const error = new Error(`Console command [${context.command || 'console'}] does not own network transport startup for ${operation}.`);
    error.name = 'RuntimeStartDeniedError';
    error.code = 'RUNTIME_START_DENIED';
    error.status = 403;
    throw error;
  }
  return true;
}

function defineAppHelper(app, key, value) {
  if (!app || typeof app[key] === 'function') return;
  try {
    Object.defineProperty(app, key, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
  } catch {}
}

function applyContainerAlias(app, alias, target) {
  try {
    const container = app?.container || app;
    if (typeof container?.alias === 'function') {
      container.alias(alias, target);
      return true;
    }
  } catch {}
  return false;
}

class TimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TimeoutError';
    this.code = 'RNFS_PROVIDER_TIMEOUT';
  }
}

export class RawNodeStorageManager {
  constructor(provider) {
    this.provider = provider;
    this._disks = new Map();
  }

  engine() { return this.provider.fs(); }
  config() { return this.provider.config(); }
  defaultDisk() { return this.config().default; }
  mountUri(name, objectPath = '') { return this.provider.mountUri(name, objectPath); }

  disk(name = this.defaultDisk()) {
    const diskName = normalizeMountName(name || this.defaultDisk());
    if (!this._disks.has(diskName)) this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName));
    return this._disks.get(diskName);
  }

  forTenant(tenantId, options = {}) {
    return new RawNodeTenantStorageManager(this.provider, String(tenantId || '').trim(), options);
  }

  read(uri, opts, ctx) { return this.engine().read(uri, opts, ctx); }
  get(uri, opts, ctx) { return this.read(uri, opts, ctx); }
  write(uri, input, opts, ctx) { return this.engine().write(uri, input, opts, ctx); }
  put(uri, input, opts, ctx) { return this.write(uri, input, opts, ctx); }
  append(uri, input, opts, ctx) { return this.engine().append(uri, input, opts, ctx); }
  copy(src, dst, opts, ctx) { return this.engine().copy(src, dst, opts, ctx); }
  move(src, dst, opts, ctx) { return this.engine().move(src, dst, opts, ctx); }
  remove(uri, opts, ctx) { return this.engine().remove(uri, opts, ctx); }
  delete(uri, opts, ctx) { return this.remove(uri, opts, ctx); }
  mkdir(uri, opts, ctx) { return this.engine().mkdir(uri, opts, ctx); }
  exists(uri, opts, ctx) { return this.engine().exists(uri, opts, ctx); }
  stat(uri, opts, ctx) { return this.engine().stat(uri, opts, ctx); }
  list(uri, opts, ctx) { return this.engine().list(uri, opts, ctx); }
  presign(uri, opts, ctx) { return this.engine().presign(uri, opts, ctx); }
  temporaryUrl(uri, opts = {}, ctx) { return this.presign(uri, { method: 'GET', ...opts }, ctx); }
  setMetadata(uri, patch, opts, ctx) { return this.engine().setMetadata(uri, patch, opts, ctx); }
  getMetadata(uri, opts, ctx) { return this.engine().getMetadata(uri, opts, ctx); }
  search(filter, opts, ctx) { return this.engine().search(filter, opts, ctx); }
  searchPage(filter, opts, ctx) { return this.engine().search(filter, { ...(opts || {}), page: true }, ctx); }
  verify(uri, opts, ctx) { return this.engine().verify(uri, opts, ctx); }
  getBuffer(uri, opts, ctx) { return this.engine().getBuffer(uri, opts, ctx); }
  getText(uri, opts, ctx) { return this.engine().getText(uri, opts, ctx); }
  capabilities(name) { return this.engine().capabilities(name); }
  execution(options) { return this.engine().executionSnapshot(options); }
  reconciliation(options) { return this.engine().reconciliationStatus(options); }
  metrics() { return this.provider.metrics(); }
  health(opts) { return this.provider.health(opts); }
}

export class RawNodeStorageDisk {
  constructor(provider, name, prefix = '') {
    this.provider = provider;
    this.name = name;
    this.prefix = normalizeObjectPath(prefix);
  }

  uri(objectPath = '') {
    const pathPart = normalizeObjectPath([this.prefix, objectPath].filter(Boolean).join('/'));
    return this.provider.mountUri(this.name, pathPart);
  }

  read(path, opts, ctx) { return this.provider.fs().read(this.uri(path), opts, ctx); }
  get(path, opts, ctx) { return this.read(path, opts, ctx); }
  write(path, input, opts, ctx) { return this.provider.fs().write(this.uri(path), input, opts, ctx); }
  put(path, input, opts, ctx) { return this.write(path, input, opts, ctx); }
  append(path, input, opts, ctx) { return this.provider.fs().append(this.uri(path), input, opts, ctx); }
  remove(path, opts, ctx) { return this.provider.fs().remove(this.uri(path), opts, ctx); }
  delete(path, opts, ctx) { return this.remove(path, opts, ctx); }
  mkdir(path = '', opts, ctx) { return this.provider.fs().mkdir(this.uri(path), opts, ctx); }
  exists(path, opts, ctx) { return this.provider.fs().exists(this.uri(path), opts, ctx); }
  stat(path, opts, ctx) { return this.provider.fs().stat(this.uri(path), opts, ctx); }
  list(path = '', opts, ctx) { return this.provider.fs().list(this.uri(path), opts, ctx); }
  presign(path, opts, ctx) { return this.provider.fs().presign(this.uri(path), opts, ctx); }
  temporaryUrl(path, opts = {}, ctx) { return this.presign(path, { method: 'GET', ...opts }, ctx); }
  setMetadata(path, patch, opts, ctx) { return this.provider.fs().setMetadata(this.uri(path), patch, opts, ctx); }
  getMetadata(path, opts, ctx) { return this.provider.fs().getMetadata(this.uri(path), opts, ctx); }
  copy(srcPath, dstPath, opts, ctx) { return this.provider.fs().copy(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
  move(srcPath, dstPath, opts, ctx) { return this.provider.fs().move(this.uri(srcPath), this.uri(dstPath), opts, ctx); }
  verify(path, opts, ctx) { return this.provider.fs().verify(this.uri(path), opts, ctx); }
  getBuffer(path, opts, ctx) { return this.provider.fs().getBuffer(this.uri(path), opts, ctx); }
  getText(path, opts, ctx) { return this.provider.fs().getText(this.uri(path), opts, ctx); }
  capabilities() { return this.provider.fs().capabilities(this.name); }
}

export class RawNodeTenantStorageManager {
  constructor(provider, tenantId, options = {}) {
    if (!tenantId) throw new Error('[RNFS] tenantId is required for tenant storage');
    const configured = provider.config().tenancy || {};
    const prefix = options.prefix || configured.prefix || 'tenants';
    const strategy = options.strategy || configured.pathStrategy || configured.strategy || 'legacy';
    this.provider = provider;
    this.rawTenantId = String(tenantId);
    this.tenantId = tenantSegment(this.rawTenantId, strategy);
    this.strategy = strategy;
    this.prefix = normalizeObjectPath(`${prefix}/${this.tenantId}`);
    this._disks = new Map();
  }

  disk(name = this.provider.config().default) {
    const diskName = normalizeMountName(name || this.provider.config().default);
    if (!this._disks.has(diskName)) {
      this._disks.set(diskName, new RawNodeStorageDisk(this.provider, diskName, this.prefix));
    }
    return this._disks.get(diskName);
  }
}

export class RNFSServiceProvider {
  static dependencies = ['app'];
  static priority = 9;
  static provides = [
    'fs',
    'rnfs',
    'filesystem',
    'storage',
    'files',
    'storage.manager',
    'fs.config',
    'fs.health',
    'fs.metrics',
    'fs.capabilities',
    'storage.studio',
    'storage.studio.manager',
    'storage.assets',
    'storage.collections',
    'storage.uploads',
    'storage.integrity',
    'storage.media',
    'storage.reconciler',
    'storage.preview',
    'storage.events',
    'storage.http',
  ];

  constructor(app) {
    this.app = app;
    this._fs = null;
    this._storage = null;
    this._config = null;
    this._booted = false;
    this._closed = false;
    this._closing = null;
    this._bootError = null;
    this._healthTimer = null;
    this._healthRunning = false;
    this._boundEvents = false;
    this.studio = null;
    this.studioCommandBindings = Object.freeze([]);
  }

  register() {
    const app = this.app;
    setFilesystemFacadeApplication(app);

    // Bind exactly one engine and one storage manager. Compatibility names are
    // aliases when the container supports aliases, otherwise singleton
    // delegators that resolve the canonical instance.
    bindSingleton(app, 'fs.config', () => this.config());
    bindSingleton(app, 'fs', () => this.fs());
    bindSingleton(app, 'storage.manager', () => this.storage());
    bindSingleton(app, 'storage', () => this.storage());

    for (const alias of ['rnfs', 'RNFS', 'filesystem', 'FileSystem']) {
      if (!applyContainerAlias(app, alias, 'fs')) bindSingleton(app, alias, () => this.fs());
    }
    for (const alias of ['Storage', 'files', 'Files']) {
      if (!applyContainerAlias(app, alias, 'storage')) bindSingleton(app, alias, () => this.storage());
    }

    bindSingleton(app, 'fs.health', () => ({ check: (options = {}) => this.health(options) }));
    bindSingleton(app, 'fs.metrics', () => ({
      snapshot: () => this.metrics(),
      prometheus: (options = {}) => this.prometheus(options),
    }));
    bindSingleton(app, 'fs.capabilities', () => ({
      snapshot: (name = null) => this.fs().capabilities(name),
    }));

    defineAppHelper(app, 'fs', () => this.fs());
    defineAppHelper(app, 'storage', () => this.storage());
    defineAppHelper(app, 'disk', (name) => this.storage().disk(name));
    this._bindStorageStudio();
  }

  _bindStorageStudio() {
    const app = this.app;
    const config = safeResolve(app, 'config', null);
    const studioConfig = deepMerge(
      safeConfigGet(config, 'storage-studio', {}),
      safeConfigGet(config, 'storageStudio', {}),
      safeConfigGet(config, 'storage.studio', {}),
      this.config().studio || {},
    );

    const studio = createStorageStudio({
      app,
      root: app?.basePath || app?.rootPath || process.cwd(),
      config: studioConfig,
      engineResolver: () => this.fs(),
      storageResolver: () => this.storage(),
      viewResolver: () => safeResolve(app, 'view', null),
      eventsResolver: () => safeResolve(app, 'events', null),
      dbResolver: () => safeResolve(app, 'db', null),
      wsResolver: () => safeResolve(app, 'ws', null) || safeResolve(app, 'websocket', null),
      liveResolver: () => safeResolve(app, 'live', null),
      generation: safeResolve(app, 'console.generation', null),
      transportGuard: (target, operation) => assertExplicitTransportStart(target || app, operation),
    });

    this.studio = studio;
    bindInstance(app, 'storage.studio', studio);
    bindInstance(app, 'storage.studio.manager', studio);
    bindInstance(app, 'storage.assets', studio.assets);
    bindInstance(app, 'storage.collections', studio.collections);
    bindInstance(app, 'storage.uploads', studio.uploads);
    bindInstance(app, 'storage.integrity', studio.integrity);
    bindInstance(app, 'storage.media', studio.media);
    bindInstance(app, 'storage.reconciler', studio.reconciler);
    bindInstance(app, 'storage.preview', studio.preview);
    bindInstance(app, 'storage.events', studio.events);
    bindInstance(app, 'storage.http', studio.routes);
    bindInstance(app, 'storage.studio.health', () => studio.health());
    bindInstance(app, 'storage.studio.metrics', () => studio.metrics());

    const registration = registerStorageStudioCommands(app, studio, { collisionPolicy: 'preserve' });
    this.studioCommandBindings = registration.bindings;
    for (const key of ['storage.studio', 'storage.assets', 'storage.collections', 'storage.uploads', 'storage.integrity', 'storage.media']) tagBinding(app, key, 'rawnode.storage.service');

    defineAppHelper(app, 'storageStudio', () => studio);
    defineAppHelper(app, 'storageAsset', (name, data = {}, context = {}) => studio.resolve(name, data, context));
    try {
      app?.consoleNamespace?.('storage', {
        label: 'Storage Studio',
        description: 'RNFS objects, uploads, media, integrity, and lifecycle operations',
        order: 320,
      });
    } catch {}
  }

  async init() {
    this.config();
    await this.studio?.init?.({ discover: false });
    await this._dispatch('fs:provider:init', {
      default: this._config.default,
      mounts: Object.keys(this._config.mounts || {}),
    });
  }

  async boot(context = {}) {
    if (this._booted) return;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);

    const cfg = this.config();
    if (cfg.enabled === false) {
      loggerCall(this._logger(), 'warn', '[RNFS] Filesystem provider is disabled by configuration.');
      await this._dispatch('fs:disabled', { reason: 'configuration' });
      return;
    }

    await this._dispatch('fs:booting', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });

    try {
      const fs = this.fs();
      await this._withTimeout(Promise.resolve(fs.init?.()), cfg.bootTimeoutMs, 'RNFS init');
      this._booted = true;
      this._closed = false;
      this._bootError = null;
      this._bindFsEvents();
      if (startBackground) this._startHealthHeartbeat();
      await this.studio?.boot?.({ startBackground });

      loggerCall(this._logger(), 'info', '[RNFS] Ready', {
        default: cfg.default,
        mounts: Object.keys(cfg.mounts || {}),
      });

      await this._dispatch('fs:ready', { default: cfg.default, mounts: Object.keys(cfg.mounts || {}) });
    } catch (error) {
      this._bootError = error;
      loggerCall(this._logger(), 'error', '[RNFS] Boot failed', error);
      await this._dispatch('fs:failed', { error });
      if (cfg.failFast !== false) throw error;
    }
  }

  async teardown() {
    if (this._closing) return this._closing;

    this._closing = (async () => {
      this._stopHealthHeartbeat();

      try { await this.studio?.close?.(); } catch (error) { loggerCall(this._logger(), 'warn', '[RNFS] Storage Studio close failed', error); }

      const fs = this._fs;
      if (!fs || this._closed) return;

      const cfg = this._config || {};
      await this._dispatch('fs:closing', { default: cfg.default });

      try {
        await this._withTimeout(Promise.resolve(fs.close?.()), cfg.closeTimeoutMs || 10_000, 'RNFS close');
        this._closed = true;
        this._booted = false;
        await this._dispatch('fs:closed', { default: cfg.default });
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Close failed', error);
        await this._dispatch('fs:close:failed', { error });
        throw error;
      }
    })().finally(() => {
      this._closing = null;
    });

    const result = await this._closing;
    clearFilesystemFacadeApplication(this.app);
    return result;
  }

  config() {
    if (this._config) return this._config;
    this._config = this._resolveConfig();
    return this._config;
  }

  fs() {
    if (this._fs) return this._fs;

    const cfg = this.config();
    const logger = this._logger();
    const keyResolver = this._resolveKeyResolver(cfg);

    this._fs = createRNFS({
      ...cfg,
      app: this.app,
      logger,
      keyResolver,
    });

    return this._fs;
  }

  storage() {
    if (!this._storage) this._storage = new RawNodeStorageManager(this);
    return this._storage;
  }

  mountUri(mountName, objectPath = '') {
    const cfg = this.config();
    const name = normalizeMountName(mountName || cfg.default);
    const mount = cfg.mounts?.[name];
    if (!mount) throw new Error(`[RNFS] Unknown filesystem mount '${name}'.`);
    return uriForMount(name, mount, objectPath);
  }

  metrics() {
    const fs = this._fs;
    if (!fs) return { counters: {}, gauges: {}, histograms: {} };
    if (typeof fs.snapshotMetrics === 'function') return fs.snapshotMetrics();
    if (typeof fs.metrics?.snapshot === 'function') return fs.metrics.snapshot();
    return { counters: {}, gauges: {}, histograms: {} };
  }

  prometheus(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const opts = { prefix: cfg.metrics?.prefix || 'rawnode_fs', ...options };
    if (fs && typeof fs.prometheusMetrics === 'function') return fs.prometheusMetrics(opts);
    if (fs && typeof fs.metrics?.prometheus === 'function') return fs.metrics.prometheus(opts);
    return '';
  }

  async health(options = {}) {
    const cfg = this.config();
    const fs = this._fs;
    const probe = options.probe ?? cfg.health?.probe ?? false;
    const timeoutMs = Number(options.timeoutMs || cfg.health?.timeoutMs || 1_000);

    const result = {
      service: 'rnfs',
      status: 'ok',
      availability: 'ready',
      enabled: cfg.enabled !== false,
      ready: this._booted && !!fs,
      default: cfg.default,
      bootError: this._bootError ? this._serializeError(this._bootError) : null,
      mounts: {},
      metrics: options.metrics === true ? this.metrics() : undefined,
      checkedAt: new Date().toISOString(),
    };

    if (cfg.enabled === false) { result.status = 'disabled'; result.availability = 'unavailable'; }
    if (!fs && cfg.enabled !== false) { result.status = 'down'; result.availability = 'unavailable'; }
    if (this._bootError) { result.status = 'down'; result.availability = 'unavailable'; }

    const mounts = fs?.mounts instanceof Map ? fs.mounts : new Map();
    for (const [name, mount] of mounts.entries()) {
      const entry = {
        status: 'ok',
        name,
        scheme: mount.scheme || null,
        driver: mount.driverName || mount.driver?.constructor?.name || null,
        readOnly: mount.driver?.readOnly === true,
        capabilities: typeof mount.driver?.describeCapabilities === 'function'
          ? mount.driver.describeCapabilities()
          : (mount.driver?.capabilities ? [...mount.driver.capabilities] : []),
      };

      if (probe) {
        try {
          await this._withTimeout(this._probeMount(name, mount, cfg), timeoutMs, `RNFS health probe ${name}`);
        } catch (error) {
          entry.status = 'down';
          entry.error = this._serializeError(error);
          if (result.status === 'ok') result.status = 'degraded';
          result.availability = 'degraded';
        }
      }

      result.mounts[name] = entry;
    }

    if (cfg.enabled !== false && Object.keys(result.mounts).length === 0) { result.status = 'down'; result.availability = 'unavailable'; }
    if (result.status === 'ok' && result.ready === false && cfg.enabled !== false) { result.status = 'degraded'; result.availability = 'degraded'; }

    return result;
  }

  _resolveConfig() {
    const app = this.app;
    const logger = this._logger();
    const config = safeResolve(app, 'config', null);
    const fromFs = safeConfigGet(config, 'fs', {});
    const fromFilesystem = safeConfigGet(config, 'filesystem', {});
    const fromFilesystems = safeConfigGet(config, 'filesystems', {});

    const production = isProd();
    const base = {
      enabled: true,
      default: 'local',
      failFast: production,
      strictConfig: false,
      autoDisableIncompleteMounts: true,
      bootTimeoutMs: 15_000,
      closeTimeoutMs: 10_000,
      audit: { enabled: true, dir: './storage/logs/rnfs' },
      limits: { maxBytes: 0 },
      encryption: { enabled: false },
      metadata: { driver: 'memory', collection: 'rnfs_objects' },
      compatibility: { profile: production ? 'production' : 'compat' },
      policies: { defaultEffect: production ? 'deny' : 'allow', roles: {}, rules: [] },
      execution: {
        maxConcurrent: 64,
        maxQueued: 2_048,
        maxInFlightBytes: 512 * 1024 * 1024,
        maxQueuedBytes: 2 * 1024 * 1024 * 1024,
        defaultTimeoutMs: 30_000,
      },
      network: {
        allowHttp: !production,
        allowPrivateNetworks: !production,
        maxResponseBytes: 8 * 1024 * 1024,
      },
      reconciliation: { maxRecords: 10_000 },
      health: { enabled: true, probe: false, timeoutMs: 1_000, heartbeatMs: 0, probeUris: {} },
      metrics: { enabled: true, prefix: 'rawnode_fs', historyLimit: 2048, maxSeries: 4096 },
      tenancy: { enabled: true, prefix: 'tenants', pathStrategy: production ? 'hashed' : 'legacy' },
      mounts: {},
    };

    let cfg = deepMerge(base, fromFilesystems, fromFs, fromFilesystem);

    cfg.enabled = envBool('FS_ENABLED', cfg.enabled);
    cfg.default = envString('FS_DEFAULT_DISK', envString('FILESYSTEM_DISK', cfg.default));
    cfg.failFast = envBool('FS_FAIL_FAST', cfg.failFast);
    cfg.strictConfig = envBool('FS_STRICT_CONFIG', cfg.strictConfig);
    cfg.autoDisableIncompleteMounts = envBool('FS_AUTO_DISABLE_INCOMPLETE_MOUNTS', cfg.autoDisableIncompleteMounts);
    cfg.bootTimeoutMs = envInt('FS_BOOT_TIMEOUT_MS', cfg.bootTimeoutMs);
    cfg.closeTimeoutMs = envInt('FS_CLOSE_TIMEOUT_MS', cfg.closeTimeoutMs);
    cfg.audit.enabled = envBool('FS_AUDIT', cfg.audit.enabled);
    cfg.audit.dir = envString('FS_AUDIT_DIR', cfg.audit.dir);
    cfg.limits.maxBytes = parseBytes(envString('FS_MAX_BYTES'), parseBytes(cfg.limits.maxBytes, 0));
    cfg.encryption.enabled = envBool('FS_ENCRYPTION', cfg.encryption.enabled);
    cfg.metadata.driver = envString('FS_METADATA_DRIVER', cfg.metadata.driver);
    cfg.metadata.collection = envString('FS_METADATA_COLLECTION', cfg.metadata.collection);
    cfg.health.probe = envBool('FS_HEALTH_PROBE', cfg.health.probe);
    cfg.health.timeoutMs = envInt('FS_HEALTH_TIMEOUT_MS', cfg.health.timeoutMs);
    cfg.health.heartbeatMs = envInt('FS_HEALTH_HEARTBEAT_MS', cfg.health.heartbeatMs);
    cfg.metrics.prefix = envString('FS_METRICS_PREFIX', cfg.metrics.prefix);
    cfg.execution.maxConcurrent = envInt('FS_MAX_CONCURRENT', cfg.execution.maxConcurrent);
    cfg.execution.maxQueued = envInt('FS_MAX_QUEUED', cfg.execution.maxQueued);
    cfg.execution.maxInFlightBytes = parseBytes(envString('FS_MAX_INFLIGHT_BYTES'), cfg.execution.maxInFlightBytes);
    cfg.execution.maxQueuedBytes = parseBytes(envString('FS_MAX_QUEUED_BYTES'), cfg.execution.maxQueuedBytes);
    cfg.execution.defaultTimeoutMs = envInt('FS_OPERATION_TIMEOUT_MS', cfg.execution.defaultTimeoutMs);
    cfg.network.allowHttp = envBool('FS_NETWORK_ALLOW_HTTP', cfg.network.allowHttp);
    cfg.network.allowPrivateNetworks = envBool('FS_NETWORK_ALLOW_PRIVATE', cfg.network.allowPrivateNetworks);
    cfg.network.maxResponseBytes = parseBytes(envString('FS_NETWORK_MAX_RESPONSE_BYTES'), cfg.network.maxResponseBytes);
    cfg.audit.maxQueuedBytes = parseBytes(cfg.audit.maxQueuedBytes, 16 * 1024 * 1024);
    cfg.audit.maxEventBytes = parseBytes(cfg.audit.maxEventBytes, 64 * 1024);
    cfg.metadata.maxRecordBytes = parseBytes(cfg.metadata.maxRecordBytes, 256 * 1024);
    cfg.tenancy.pathStrategy = envString('FS_TENANT_PATH_STRATEGY', cfg.tenancy.pathStrategy);

    if (!isPlainObject(cfg.mounts) || Object.keys(cfg.mounts).length === 0) {
      cfg.mounts = {
        local: {
          driver: 'local',
          root: process.env.FS_LOCAL_ROOT || './storage/app',
          fsync: process.env.FS_LOCAL_FSYNC !== 'false',
          followSymlinks: false,
        },
      };
      cfg.default = cfg.default || 'local';
    }

    cfg.mounts = this._normalizeMounts(cfg, logger);

    if (!cfg.mounts[cfg.default]) {
      const message = `[RNFS] Default filesystem disk '${cfg.default}' is not configured or was disabled.`;
      if (cfg.failFast !== false) throw new Error(message);
      loggerCall(logger, 'warn', message);
    }

    if (cfg.metadata?.driver && ['rawmongo', 'mongo'].includes(String(cfg.metadata.driver).toLowerCase()) && !cfg.metadata.client) {
      cfg.metadata.client = safeResolve(app, 'rawmongo') || safeResolve(app, 'mongo') || safeResolve(app, 'db') || safeResolve(app, 'database');
    }

    return cfg;
  }

  _normalizeMounts(cfg, logger) {
    const out = {};
    const rootPath = this.app?.rootPath || process.cwd();

    for (const [rawName, rawMount] of Object.entries(cfg.mounts || {})) {
      const name = normalizeMountName(rawName);
      if (!name || rawMount === false || rawMount?.enabled === false) continue;
            /*
       * Detect framework configuration sections accidentally nested under
       * filesystem.mounts.
       *
       * A legitimate mount may still use one of these names when it explicitly
       * declares a driver or type.
       */
      if (
        RESERVED_FILESYSTEM_SECTIONS.has(name) &&
        !rawMount?.driver &&
        !rawMount?.type
      ) {
        const message =
          `[RNFS] Filesystem configuration section '${name}' was placed inside ` +
          `filesystem.mounts. Move it to filesystem.${name}.`;

        if (cfg.strictConfig === true || cfg.failFast !== false) {
          throw new Error(message);
        }

        loggerCall(logger, 'warn', `${message} Section ignored.`);
        continue;
      }

      const mount = { ...(rawMount || {}) };
      mount.name = name;
      mount.driver = normalizeDriver(mount.driver || mount.type || 'local');
      mount.scheme = mount.scheme || defaultSchemeForDriver(mount.driver);
      mount.network = deepMerge(cfg.network || {}, mount.network || {});
      mount.httpOptions = deepMerge(cfg.http || {}, mount.httpOptions || {});

      if ((mount.driver === 'local' || mount.driver === 'file') && mount.root) {
        mount.root = path.isAbsolute(String(mount.root)) ? String(mount.root) : path.resolve(rootPath, String(mount.root));
      }

      if (!mount.credentials && (mount.accessKeyId || mount.secretAccessKey || mount.sessionToken)) {
        mount.credentials = {
          accessKeyId: mount.accessKeyId,
          secretAccessKey: mount.secretAccessKey,
          sessionToken: mount.sessionToken,
        };
      }

      if (mount.privateKey) mount.privateKey = normalizePrivateKey(mount.privateKey);
      if (mount.credentials?.privateKey) mount.credentials.privateKey = normalizePrivateKey(mount.credentials.privateKey);

      if (mount.maxBytes !== undefined) mount.maxBytes = parseBytes(mount.maxBytes, 0);

      const missing = missingRequiredFields(name, mount, cfg.default);
      const required = mount.required === true || name === cfg.default || cfg.strictConfig === true;

      if (missing.length > 0) {
        const message = `[RNFS] Mount '${name}' (${mount.driver}) is missing: ${missing.join(', ')}`;
        if (required || cfg.autoDisableIncompleteMounts === false) {
          if (cfg.failFast !== false) throw new Error(message);
          loggerCall(logger, 'warn', message);
        } else {
          loggerCall(logger, 'warn', `${message}. Mount disabled until configured.`);
          continue;
        }
      }

      out[name] = mount;
    }

    return out;
  }

  _resolveKeyResolver(cfg) {
    if (typeof cfg.keyResolver === 'function') return cfg.keyResolver;
    if (typeof cfg.encryption?.keyResolver === 'function') return cfg.encryption.keyResolver;

    const bound = safeResolve(this.app, 'fs.keyResolver') || safeResolve(this.app, 'keyResolver');
    if (typeof bound === 'function') return bound;
    if (bound && typeof bound.resolve === 'function') return (ctx) => bound.resolve(ctx);

    const rawKey = envString('FS_ENCRYPTION_KEY');
    const rawKeyId = envString('FS_ENCRYPTION_KEY_ID', 'env');
    if (!rawKey) return null;

    let key;
    if (/^[a-f0-9]{64}$/i.test(rawKey)) key = Buffer.from(rawKey, 'hex');
    else key = Buffer.from(rawKey, 'base64');

    if (key.length !== 32) {
      const msg = '[RNFS] FS_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM.';
      if (cfg.failFast !== false) throw new Error(msg);
      loggerCall(this._logger(), 'warn', msg);
      return null;
    }

    return () => ({ key, keyId: rawKeyId });
  }

  async _probeMount(name, mount, cfg) {
    const probeUri = cfg.health?.probeUris?.[name] || mount.config?.probeUri || mount.config?.healthUri;
    if (probeUri && typeof this._fs?.exists === 'function') await this._fs.exists(probeUri);
    else if (typeof mount.driver?.healthCheck === 'function') await mount.driver.healthCheck({ name, mount });
  }

  _bindFsEvents() {
    if (this._boundEvents || !this._fs) return;
    this._boundEvents = true;

    if (typeof this._fs.on === 'function') {
      this._fs.on('error', (error) => {
        loggerCall(this._logger(), 'error', '[RNFS] Runtime error', error);
        this._dispatch('fs:error', { error }).catch(() => {});
      });
    }
  }

  _startHealthHeartbeat() {
    const cfg = this.config();
    const interval = Number(cfg.health?.heartbeatMs || 0);
    if (!interval || interval < 1_000 || this._healthTimer) return;

    this._healthTimer = setInterval(async () => {
      if (this._healthRunning) return;
      this._healthRunning = true;
      try {
        const health = await this.health({ probe: cfg.health?.probe === true });
        if (health.status !== 'ok') loggerCall(this._logger(), 'warn', '[RNFS] Health degraded', redact(health));
        await this._dispatch('fs:health', health);
      } catch (error) {
        loggerCall(this._logger(), 'error', '[RNFS] Health check failed', error);
      } finally {
        this._healthRunning = false;
      }
    }, interval);

    this._healthTimer.unref?.();
  }

  _stopHealthHeartbeat() {
    if (this._healthTimer) clearInterval(this._healthTimer);
    this._healthTimer = null;
    this._healthRunning = false;
  }

  async _dispatch(event, payload = {}) {
    const events = safeResolve(this.app, 'events');
    const data = { ...payload, provider: 'RNFSServiceProvider' };

    try {
      if (events && typeof events.dispatch === 'function') return await events.dispatch(event, data);
      if (events && typeof events.emit === 'function') return events.emit(event, data);
    } catch (error) {
      loggerCall(this._logger(), 'debug', `[RNFS] Event dispatch failed for ${event}`, error);
    }
  }

  _logger() {
    return safeResolve(this.app, 'log') || safeResolve(this.app, 'logger') || console;
  }

  _serializeError(error) {
    if (!error) return null;
    return {
      name: error.name || 'Error',
      message: error.message || String(error),
      code: error.code || undefined,
      status: error.status || undefined,
      retryable: error.retryable === true,
    };
  }

  _withTimeout(promise, timeoutMs, label) {
    const ms = Number(timeoutMs || 0);
    if (!ms || ms < 1) return promise;

    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]).finally(() => clearTimeout(timer));
  }
}

export default RNFSServiceProvider;
