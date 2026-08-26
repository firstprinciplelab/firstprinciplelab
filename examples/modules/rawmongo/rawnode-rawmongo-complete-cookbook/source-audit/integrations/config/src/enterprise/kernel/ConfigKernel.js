'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import { ConfigLifecycleError, ConfigPolicyError, ConfigValidationError } from '../errors/ConfigError.js';
import { resolveCompatibilityProfile } from '../compat/CompatibilityProfile.js';
import { Diagnostics } from '../observability/Diagnostics.js';
import { ConfigMetrics } from '../observability/ConfigMetrics.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { RedactionPolicy } from '../security/RedactionPolicy.js';
import { SecretRegistry } from '../security/SecretRegistry.js';
import { SchemaRegistry } from '../schema/SchemaRegistry.js';
import { AuditLog } from '../storage/AuditLog.js';
import { LastKnownGoodStore } from '../storage/LastKnownGoodStore.js';
import { SnapshotCell } from './SnapshotCell.js';
import { ConfigTransaction } from './ConfigTransaction.js';
import { ConfigView } from './ConfigView.js';
import { LRUCache } from '../internal/LRUCache.js';
import { getAt, hasAt, matchesPath, mergeImmutable, safeClone } from '../internal/primitives.js';

const STATES = Object.freeze({ NEW: 'new', BOOTING: 'booting', READY: 'ready', RELOADING: 'reloading', DEGRADED: 'degraded', CLOSING: 'closing', CLOSED: 'closed' });

export class ConfigKernel extends EventEmitter {
  constructor(options = {}) {
    super();
    this.profile = resolveCompatibilityProfile(options.profile || process.env.RAWNODE_CONFIG_PROFILE || 'compat', options.profileOverrides);
    this.options = { ...options };
    this.state = STATES.NEW;
    this.environment = options.environment || options.env || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.application = options.application || process.env.RAWNODE_APP_NAME || process.env.APP_NAME || 'rawnode';
    this.cell = new SnapshotCell({ initial: options.initial, freezeSnapshots: this.profile.freezeSnapshots, history: options.history || {} });
    this.schemas = options.schemas instanceof SchemaRegistry ? options.schemas : new SchemaRegistry({ unknownKeys: this.profile.unknownKeys, ...(options.schema || {}) });
    this.redaction = options.redaction instanceof RedactionPolicy ? options.redaction : new RedactionPolicy(options.redaction || {});
    this.secrets = options.secrets instanceof SecretRegistry ? options.secrets : new SecretRegistry({ ...(options.secrets || {}), redaction: this.redaction });
    this.plugins = options.plugins instanceof PluginManager ? options.plugins : new PluginManager({ duplicate: this.profile.pluginDuplicatePolicy, errorPolicy: this.profile.hookErrorPolicy, ...(options.plugins || {}) });
    this.metrics = options.metrics instanceof ConfigMetrics ? options.metrics : new ConfigMetrics({ enabled: this.profile.metrics, ...(options.metrics || {}) });
    this.diagnostics = options.diagnostics instanceof Diagnostics ? options.diagnostics : new Diagnostics(options.diagnostics || {});
    this.audit = options.audit instanceof AuditLog ? options.audit : new AuditLog({ ...(options.audit || {}), redact: (value) => this.redaction.redact(value) });
    this.lastKnownGood = options.lastKnownGood instanceof LastKnownGoodStore
      ? options.lastKnownGood
      : (options.lastKnownGood !== false && (this.profile.lastKnownGood || options.lastKnownGood)
        ? new LastKnownGoodStore(typeof options.lastKnownGood === 'object' ? options.lastKnownGood : {})
        : null);
    this.contextStorage = new AsyncLocalStorage();
    this.pathCache = new LRUCache(Math.max(64, Number(options.pathCacheMax || 4096)));
    this.viewCache = new LRUCache(Math.max(16, Number(options.viewCacheMax || 512)));
    this.subscriptions = new Map();
    this._bootPromise = null;
    this._reloadPromise = null;
    this._closePromise = null;
    this._generation = 0;
    this._sourceStatus = new Map();
    this._lastError = null;
    this._trustedTenantResolver = options.tenantResolver || null;
  }

  configure(options = {}) {
    if (options.profile !== undefined || options.profileOverrides !== undefined) {
      this.profile = resolveCompatibilityProfile(options.profile ?? this.profile?.name ?? 'compat', options.profileOverrides || {});
      this.cell.freezeSnapshots = this.profile.freezeSnapshots === true;
      this.plugins.configure({ duplicate: this.profile.pluginDuplicatePolicy, errorPolicy: this.profile.hookErrorPolicy });
      this.metrics.enabled = options.metrics?.enabled ?? this.profile.metrics;
    }
    if (options.environment || options.env) this.environment = options.environment || options.env;
    if (options.application) this.application = options.application;
    if (Object.prototype.hasOwnProperty.call(options, 'tenantResolver')) this._trustedTenantResolver = options.tenantResolver || null;
    if (options.pathCacheMax) this.pathCache.max = Math.max(64, Number(options.pathCacheMax));
    if (options.viewCacheMax) this.viewCache.max = Math.max(16, Number(options.viewCacheMax));
    this.options = { ...this.options, ...options };
    return this;
  }

  current() { return this.cell.read(); }
  snapshot(options = {}) { const value = options.raw === true ? this.current() : safeClone(this.current()); return options.redacted === true ? this.redaction.redact(value) : value; }
  version() { return this.cell.current.version; }
  hash() { return this.cell.current.hash; }
  generation() { return this.cell.current.generation; }
  getFrom(root, path, fallback) { return getAt(root, this.tokens(path), fallback); }
  hasFrom(root, path) { return hasAt(root, this.tokens(path)); }

  tokens(path) {
    const key = Array.isArray(path) ? path.join('.') : String(path ?? '');
    const cached = this.pathCache.get(key);
    if (cached) return cached;
    const tokens = key ? parsePathFast(key) : [];
    this.pathCache.set(key, Object.freeze(tokens));
    return tokens;
  }

  get(path, fallback = undefined, context = {}) {
    const overlays = this._overlays(context);
    for (let index = overlays.length - 1; index >= 0; index -= 1) {
      const value = getAt(overlays[index], this.tokens(path), undefined);
      if (value !== undefined) return this.profile.cloneReads ? safeClone(value) : value;
    }
    const value = getAt(this.current(), this.tokens(path), undefined);
    return value === undefined ? fallback : (this.profile.cloneReads ? safeClone(value) : value);
  }

  require(path, context = {}) {
    const value = this.get(path, undefined, context);
    if (value === undefined) throw new ConfigLifecycleError(`Missing configuration key: ${String(path)}`, { code: 'CONFIG_KEY_MISSING', path: String(path), stage: 'read' });
    return value;
  }

  has(path, context = {}) { return this.get(path, undefined, context) !== undefined; }

  view(namespace = '', context = {}) {
    const key = `${String(namespace)}|${stableContextKey(context)}`;
    let view = this.viewCache.get(key);
    if (!view) { view = new ConfigView(this, namespace, context); this.viewCache.set(key, view); }
    return view;
  }

  defineSchema(namespace, schema, options = {}) { this.schemas.define(namespace, schema, options); return this; }
  migrate(from, to, migration, options = {}) { this.schemas.migrate(from, to, migration, options); return this; }

  async prepare(candidate, options = {}) {
    const stop = this.metrics.timer('candidate_prepare_duration_ms', { stage: options.stage || 'commit' });
    try {
      await this.plugins.run('beforePrepare', { candidate, options }, this._pluginContext());
      const validation = await this.schemas.validate(candidate, { context: options.context, throw: false, migrate: options.migrate !== false });
      for (const warning of validation.warnings) this.diagnostics.add('warning', `CONFIG_SCHEMA_${String(warning.code).toUpperCase()}`, warning.message, warning);
      if (!validation.ok) throw new ConfigValidationError(options.message || 'Configuration candidate failed schema validation', { errors: validation.errors, stage: options.stage || 'validate', environment: this.environment });
      for (const path of validation.sensitivePaths) if (!this.redaction.paths.includes(path)) this.redaction.paths.push(path);
      const policy = await this._policyCheck(validation.normalized, options);
      if (!policy.ok) throw new ConfigPolicyError('Configuration candidate failed enterprise policy', { details: { errors: policy.errors }, environment: this.environment });
      let prepared = validation.normalized;
      const hookResults = await this.plugins.run('afterPrepare', { candidate: prepared, validation, policy, options }, this._pluginContext());
      for (const result of hookResults) if (result && typeof result === 'object' && result.candidate) prepared = result.candidate;
      return { candidate: prepared, validation, policy };
    } catch (error) {
      this._lastError = { at: new Date().toISOString(), code: error.code || 'CONFIG_PREPARE_ERROR', message: error.message };
      this.diagnostics.error(error, { stage: options.stage || 'prepare' });
      this.metrics.inc('candidate_total', { status: 'rejected', stage: options.stage || 'commit' });
      throw error;
    } finally { stop(); }
  }

  prepareSync(candidate, options = {}) {
    const validation = this.schemas.validateSync(candidate, { context: options.context, throw: false, migrate: options.migrate !== false, rejectAsync: options.rejectAsync });
    for (const warning of validation.warnings) this.diagnostics.add('warning', `CONFIG_SCHEMA_${String(warning.code).toUpperCase()}`, warning.message, warning);
    if (!validation.ok) throw new ConfigValidationError('Configuration candidate failed schema validation', { errors: validation.errors, stage: options.stage || 'validate', environment: this.environment });
    const policy = this._policyCheckSync(validation.normalized, options);
    if (!policy.ok) throw new ConfigPolicyError('Configuration candidate failed enterprise policy', { details: { errors: policy.errors }, environment: this.environment });
    return { candidate: validation.normalized, validation, policy };
  }

  async commit(candidate, options = {}) {
    this._assertOpen();
    const generation = Number(options.generation || ++this._generation);
    const prepared = options.prepared === true ? { candidate, validation: options.validation, policy: options.policy } : await this.prepare(candidate, options);
    const result = this.cell.commit(prepared.candidate, { generation, source: options.source || 'runtime', actor: options.actor || 'system', metadata: { ...options.metadata, environment: this.environment, application: this.application }, freeze: this.profile.freezeSnapshots, clone: options.clone !== false });
    if (!result.committed) return result;
    this.state = STATES.READY;
    this.metrics.inc('commit_total', { status: 'success', source: options.source || 'runtime' });
    this.metrics.gauge('snapshot_version', {}, result.snapshot.version);
    this.metrics.gauge('snapshot_bytes', {}, result.snapshot.bytes);
    this.metrics.observe('commit_changed_paths', {}, result.changes.length);
    await this.audit.append('config.commit', { ...result.snapshot.describe(), changedPaths: result.changes.map((change) => change.path) }, { actor: options.actor });
    await this.plugins.run('afterCommit', { ...result, options }, this._pluginContext());
    this.emit('commit', result);
    this._notify(result);
    if (this.lastKnownGood && options.persistLastKnownGood !== false) {
      try { await this.lastKnownGood.save(result.snapshot.value, result.snapshot.describe()); }
      catch (error) { this.diagnostics.error(error, { stage: 'lastKnownGood' }); this.metrics.inc('last_known_good_total', { status: 'error' }); }
    }
    return result;
  }

  commitSync(candidate, options = {}) {
    this._assertOpen();
    const generation = Number(options.generation || ++this._generation);
    const prepared = options.prepared === true ? { candidate } : this.prepareSync(candidate, options);
    const result = this.cell.commit(prepared.candidate, { generation, source: options.source || 'runtime', actor: options.actor || 'system', metadata: { ...options.metadata, environment: this.environment, application: this.application }, freeze: this.profile.freezeSnapshots, clone: options.clone !== false });
    if (result.committed) {
      this.state = STATES.READY;
      this.metrics.inc('commit_total', { status: 'success', source: options.source || 'runtime' });
      this.emit('commit', result);
      this._notify(result);
      void this.audit.append('config.commit', { ...result.snapshot.describe(), changedPaths: result.changes.map((change) => change.path) }, { actor: options.actor }).catch((error) => this.diagnostics.error(error));
      if (this.lastKnownGood && options.persistLastKnownGood !== false) void this.lastKnownGood.save(result.snapshot.value, result.snapshot.describe()).catch((error) => this.diagnostics.error(error, { stage: 'lastKnownGood' }));
    }
    return result;
  }

  transaction(options = {}) { return new ConfigTransaction(this, options); }

  subscribe(pattern, listener, options = {}) {
    if (typeof listener !== 'function') throw new TypeError('config subscription listener must be a function');
    const key = String(pattern || '**');
    const entry = { listener, once: options.once === true, signal: options.signal || null };
    const set = this.subscriptions.get(key) || new Set();
    set.add(entry);
    this.subscriptions.set(key, set);
    const remove = () => { set.delete(entry); if (!set.size) this.subscriptions.delete(key); };
    entry.signal?.addEventListener?.('abort', remove, { once: true });
    return remove;
  }

  withContext(context, fn) {
    if (typeof fn !== 'function') throw new TypeError('withContext(context, fn) requires fn');
    const parent = this.contextStorage.getStore() || {};
    return this.contextStorage.run({ ...parent, ...safeClone(context || {}) }, fn);
  }

  context() { return this.contextStorage.getStore() || {}; }
  forTenant(tenantId, context = {}) { return this.view('', { ...context, tenantId }); }

  tenantIdFromRequest(req) {
    if (typeof this._trustedTenantResolver === 'function') return this._trustedTenantResolver(req);
    if (this.profile.requireTrustedTenantResolver) throw new ConfigPolicyError('Production configuration requires a trusted tenant resolver', { code: 'CONFIG_TENANT_RESOLVER_REQUIRED', stage: 'context' });
    return req?.tenant?.id || req?.tenantId || req?.headers?.['x-tenant-id'] || req?.headers?.['x-rawnode-tenant'] || null;
  }

  forRequest(req) { return this.forTenant(this.tenantIdFromRequest(req) || 'default', { request: req }); }
  markSource(name, status = {}) { const entry = Object.freeze({ name: String(name), ...safeClone(status), updatedAt: new Date().toISOString() }); this._sourceStatus.set(entry.name, entry); return entry; }

  async recover(options = {}) {
    if (!this.lastKnownGood) throw new ConfigLifecycleError('Last-known-good store is not configured', { code: 'CONFIG_LKG_UNAVAILABLE' });
    const loaded = await this.lastKnownGood.load(options);
    return this.commit(loaded.snapshot, { source: 'last-known-good', actor: options.actor || 'system', persistLastKnownGood: false });
  }

  async rollback(version, options = {}) {
    const result = this.cell.rollback(version, { source: 'rollback', actor: options.actor || 'system' });
    if (!result.committed) throw new ConfigLifecycleError(`Configuration version not found: ${version}`, { code: 'CONFIG_ROLLBACK_VERSION_NOT_FOUND' });
    this.emit('commit', result);
    this._notify(result);
    await this.audit.append('config.rollback', { version, newVersion: result.snapshot.version, hash: result.snapshot.hash }, { actor: options.actor });
    return result;
  }

  health() {
    const policy = this._policyCheckSync(this.current(), { health: true });
    return Object.freeze({
      status: this.state === STATES.CLOSED ? 'closed' : (this._lastError || !policy.ok ? 'degraded' : 'ok'),
      state: this.state,
      environment: this.environment,
      application: this.application,
      profile: this.profile.name,
      snapshot: this.cell.describe(),
      lastError: this._lastError,
      policy,
      sources: Object.freeze(Object.fromEntries(this._sourceStatus)),
      plugins: this.plugins.snapshot(),
      secrets: this.secrets.snapshot(),
      diagnostics: this.diagnostics.snapshot(),
      metrics: this.metrics.snapshot(),
      audit: this.audit.snapshot(),
      history: this.cell.history.snapshot(),
    });
  }

  metricsText(prefix) { return this.metrics.prometheus(prefix); }

  async start() {
    if (this.state === STATES.READY) return this;
    if (this._bootPromise) return this._bootPromise;
    this.state = STATES.BOOTING;
    this._bootPromise = this.plugins.start(this._pluginContext()).then(() => { this.state = STATES.READY; return this; }).catch((error) => { this.state = STATES.DEGRADED; this._lastError = { code: error.code, message: error.message, at: new Date().toISOString() }; throw error; }).finally(() => { this._bootPromise = null; });
    return this._bootPromise;
  }

  async close() {
    if (this.state === STATES.CLOSED) return this;
    if (this._closePromise) return this._closePromise;
    this.state = STATES.CLOSING;
    this._closePromise = (async () => {
      await this.plugins.close(this._pluginContext());
      await this.secrets.close();
      this.subscriptions.clear();
      this.viewCache.clear();
      this.pathCache.clear();
      this.state = STATES.CLOSED;
      this.emit('closed');
      this.removeAllListeners();
      return this;
    })().finally(() => { this._closePromise = null; });
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }

  _assertOpen() { if (this.state === STATES.CLOSING || this.state === STATES.CLOSED) throw new ConfigLifecycleError('Configuration kernel is closed', { code: 'CONFIG_CLOSED' }); }
  _pluginContext() { return { kernel: this, metrics: this.metrics, diagnostics: this.diagnostics, schemas: this.schemas, secrets: this.secrets }; }
  _overlays(context = {}) {
    const store = this.context();
    const overlays = [];
    if (Array.isArray(store.overlays)) overlays.push(...store.overlays);
    if (store.overlay) overlays.push(store.overlay);
    const tenantId = context.tenantId || store.tenantId;
    if (tenantId) {
      const tenant = getAt(this.current(), `tenants.${tenantId}`, getAt(this.current(), `tenant.${tenantId}`, undefined));
      if (tenant && typeof tenant === 'object') overlays.push(tenant);
    }
    if (context.overlay) overlays.push(context.overlay);
    if (Array.isArray(context.overlays)) overlays.push(...context.overlays);
    return overlays;
  }

  _notify(result) {
    for (const [pattern, listeners] of this.subscriptions) {
      const relevant = result.changes.filter((change) => pattern === '**' || matchesPath(change.path, [pattern]));
      if (!relevant.length) continue;
      for (const entry of Array.from(listeners)) {
        try { entry.listener(relevant, result); }
        catch (error) { this.diagnostics.error(error, { stage: 'subscription', pattern }); }
        if (entry.once) listeners.delete(entry);
      }
      if (!listeners.size) this.subscriptions.delete(pattern);
    }
  }

  async _policyCheck(snapshot, options) { const sync = this._policyCheckSync(snapshot, options); if (!sync.ok) return sync; const results = await this.plugins.run('policy', { snapshot, options }, this._pluginContext()); const errors = results.flatMap((result) => result?.errors || (result?.ok === false ? [{ code: result.code || 'CONFIG_PLUGIN_POLICY', message: result.message || 'plugin policy rejected candidate' }] : [])); return { ok: errors.length === 0, errors }; }

  _policyCheckSync(snapshot, options = {}) {
    const errors = [];
    if (this.profile.name === 'production') {
      const debug = getAt(snapshot, 'app.debug', getAt(snapshot, 'debug', false));
      if (debug === true || String(debug).toLowerCase() === 'true') errors.push({ code: 'CONFIG_PRODUCTION_DEBUG_ENABLED', path: 'app.debug', message: 'debug must be disabled in production' });
      const appKey = getAt(snapshot, 'app.key', getAt(snapshot, 'appKey', process.env.APP_KEY));
      if (typeof appKey === 'string' && /^(change|replace|secret|dev|test|rawnode)/i.test(appKey)) errors.push({ code: 'CONFIG_PRODUCTION_WEAK_APP_KEY', path: 'app.key', message: 'application key appears to be a placeholder' });
      const tenancyEnabled = getAt(snapshot, 'tenancy.enabled', false) === true
        || Object.keys(getAt(snapshot, 'tenants', {}) || {}).length > 0
        || Object.keys(getAt(snapshot, 'tenant', {}) || {}).length > 0;
      if (this.profile.requireTrustedTenantResolver && tenancyEnabled && !this._trustedTenantResolver) {
        errors.push({ code: 'CONFIG_TENANT_RESOLVER_REQUIRED', path: 'tenancy', message: 'a trusted tenant resolver is required when tenant configuration is present' });
      }
    }
    return { ok: errors.length === 0, errors };
  }
}

function parsePathFast(path) {
  const input = String(path || '');
  if (!input) return [];
  const tokens = [];
  input.replace(/[^.[\]]+|\[(\d+)\]/g, (match, index) => { tokens.push(index === undefined ? match : Number(index)); return match; });
  return tokens;
}

function stableContextKey(context) {
  const tenantId = context?.tenantId || '';
  return `${tenantId}|${context?.overlay ? 'overlay' : ''}`;
}

export { STATES as CONFIG_KERNEL_STATES };
export default ConfigKernel;
