'use strict';
import { performance } from 'node:perf_hooks';
import { HelperPolicy } from './HelperPolicy.js';
import { HelperRegistry } from './HelperRegistry.js';
import { HelperCompiler } from './HelperCompiler.js';
import { HelperManifest, HelperManifestManager } from './HelperManifest.js';
import { HelperContextAdapter } from '../context/HelperContextAdapter.js';
import { ContextBinding } from '../context/ContextBinding.js';
import { HelperMetrics } from '../observability/HelperMetrics.js';
import { HelperFlightRecorder } from '../observability/HelperFlightRecorder.js';
import { HelperDoctor } from '../observability/HelperDoctor.js';
import { HelperHealth } from '../observability/HelperHealth.js';
import { registerHelperRuntime } from './HelperRuntimeLocator.js';
import { HelperAsyncContractError, HelperCapabilityUnavailableError, HelperConfigurationError, HelperContextUnavailableError, HelperNotFoundError } from '../errors/HelperError.js';
import { safeResolve, stableStringify } from '../support/safe.js';

function isThenable(value) { return !!value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function'; }

export class HelperRuntime {
  constructor(options = {}) {
    this.app = options.app || null;
    this.policy = options.policy instanceof HelperPolicy ? options.policy : new HelperPolicy(options);
    this.profile = this.policy.profile;
    this.registry = options.registry instanceof HelperRegistry ? options.registry : new HelperRegistry({ ...options, policy: this.policy });
    this.compiler = options.compiler || new HelperCompiler({ policy: this.policy });
    this.contextAdapter = options.contextAdapter || new HelperContextAdapter({ ...options.context, allowUnownedInvocation: options.context?.allowUnownedInvocation ?? this.profile.name === 'compat', app: this.app, container: options.container || this.app?.container });
    this.metrics = options.metrics instanceof HelperMetrics ? options.metrics : new HelperMetrics({ enabled: options.metrics?.enabled ?? this.profile.metrics, ...(options.metrics || {}) });
    this.recorder = options.recorder instanceof HelperFlightRecorder ? options.recorder : new HelperFlightRecorder({ enabled: options.flightRecorder?.enabled ?? this.profile.flightRecorder, ...(options.flightRecorder || {}) });
    this.logger = options.logger || safeResolve(this.app, 'logger', null) || console;
    this.table = null; this.manifest = null; this.state = 'created'; this.error = null; this.startedAt = Date.now(); this.closedAt = null;
    this.applicationCache = new Map();
    this.scopedCaches = new Map();
    this.scopeCacheMax = Math.max(1, Math.trunc(Number(options.cache?.maxScopes ?? options.maxCachedScopes ?? 10_000)));
    this._objectScopeIds = new WeakMap();
    this._scopeSequence = 0;
    this.manifestManager = options.manifestManager || new HelperManifestManager({ runtime: this, root: options.root || this.app?.rootPath || process.cwd(), path: options.manifest?.path, maxBytes: options.manifest?.maxBytes });
    this.doctor = new HelperDoctor(this); this.healthService = new HelperHealth(this);
    this._unregisterLocator = options.locator === false ? null : registerHelperRuntime(this);
  }

  register(definition, options = {}) { this._assertOpen(); const result = this.registry.register(definition, options); this.table = null; this.manifest = null; return result; }
  registerMany(definitions = [], options = {}) { this._assertOpen(); const result = this.registry.registerMany(definitions, options); this.table = null; this.manifest = null; return result; }
  async contribute(contributor, context = {}) {
    this._assertOpen();
    if (!contributor) return [];
    if (typeof contributor === 'function') contributor = new contributor(this.app);
    if (typeof contributor.contribute === 'function') return await contributor.contribute(this, context);
    if (typeof contributor.definitions === 'function') return this.registerMany(await contributor.definitions(context));
    if (Array.isArray(contributor)) return this.registerMany(contributor);
    throw new TypeError('Helper contributor must expose contribute() or definitions().');
  }

  compile(options = {}) {
    this._assertOpen();
    this.state = 'compiling';
    try {
      this.table = this.compiler.compile(this.registry, options);
      this.manifest = HelperManifest.compile(this.registry, { profile: this.profile.name, environment: this.app?.environment });
      this.state = 'ready'; this.error = null;
      return this.table;
    } catch (error) { this.state = 'failed'; this.error = error; throw error; }
  }
  ensureCompiled() { this._assertOpen(); if (!this.table || !this.registry.compiled) return this.compile(); return this.table; }
  definition(name) { return this.registry.resolve(name); }
  has(name) { return this.registry.has(name); }
  aliasesFor(name) { return this.registry.aliasesFor(name); }
  helper(name) { const definition = this.definition(name); return definition.async ? (...args) => this.invokeAsync(name, ...args) : (...args) => this.invoke(name, ...args); }
  bind(context) { this._assertOpen(); return new ContextBinding(this, context); }
  exposed(target, context = {}) { this._assertOpen(); return this.registry.list({ target }).filter((definition) => this.policy.allowsExposure(definition, target, context)); }

  invoke(name, ...args) { return this.invokeWithContext(null, name, ...args); }
  invokeWithContext(explicitContext, name, ...args) {
    const entry = this.ensureCompiled().get(name); if (!entry) throw new HelperNotFoundError(name);
    const { definition } = entry;
    if (definition.async) throw new HelperAsyncContractError(definition.name, true, { owner: definition.owner, details: { use: 'invokeAsync' } });
    const context = this._context(definition, explicitContext); this._capabilities(definition);
    const started = performance.now(); let result; let failure = null;
    try {
      result = this._cached(definition, context, args, () => entry.handler(this._execution(definition, context), ...args));
      if (isThenable(result)) {
        // Consume a possible rejection before reporting the synchronous contract
        // violation so a malformed helper cannot create an unhandled rejection.
        void Promise.resolve(result).catch(() => {});
        this.forgetCache(definition.name);
        throw new HelperAsyncContractError(definition.name, false, { owner: definition.owner });
      }
      return result;
    } catch (error) { failure = error; throw error; }
    finally { this._observe(definition, context, args, performance.now() - started, failure); }
  }

  async invokeAsync(name, ...args) { return await this.invokeAsyncWithContext(null, name, ...args); }
  async invokeAsyncWithContext(explicitContext, name, ...args) {
    const entry = this.ensureCompiled().get(name); if (!entry) throw new HelperNotFoundError(name);
    const { definition } = entry; const context = this._context(definition, explicitContext); this._capabilities(definition);
    const started = performance.now(); let failure = null;
    try {
      const value = this._cached(definition, context, args, () => entry.handler(this._execution(definition, context), ...args));
      if (definition.async && this.profile.exactAsyncContracts && !isThenable(value)) throw new HelperAsyncContractError(definition.name, true, { owner: definition.owner });
      return await value;
    } catch (error) { failure = error; throw error; }
    finally { this._observe(definition, context, args, performance.now() - started, failure); }
  }

  _assertOpen() {
    if (this.state === 'closed') {
      throw new HelperContextUnavailableError('runtime', { code: 'HELPER_RUNTIME_CLOSED' });
    }
    return true;
  }

  _context(definition, explicit) {
    if (!definition.contextRequired && ['pure', 'fluent'].includes(definition.kind)) return explicit ? this.contextAdapter.current(explicit) : null;
    const context = this.contextAdapter.current(explicit);
    const active = explicit != null || this.contextAdapter.isActive();
    if (definition.contextRequired && !active && this.profile.strictContext) {
      this.metrics.miss('context', definition.name, definition);
      throw new HelperContextUnavailableError(definition.name, {
        owner: definition.owner,
        details: { scope: definition.scope, kind: definition.kind },
      });
    }
    context?.throwIfAborted?.(); return context;
  }
  _capabilities(definition) {
    for (const capability of definition.capabilities) if (!this.contextAdapter.hasCapability(capability)) { this.metrics.miss('capability', definition.name, definition); throw new HelperCapabilityUnavailableError(definition.name, capability, { owner: definition.owner }); }
  }
  _execution(definition, context) { return Object.freeze({ runtime: this, app: this.app, context, definition, signal: context?.signal || null, deadlineAt: context?.deadlineAt || null, service: (key, fallback = null) => context?.service(key, fallback) ?? safeResolve(this.app, key, fallback), requireService: (key) => { const value = context?.service(key, null) ?? safeResolve(this.app, key, null); if (value == null) throw new HelperCapabilityUnavailableError(definition.name, key, { owner: definition.owner }); return value; } }); }
  _cached(definition, context, args, factory) {
    const policy = definition.cachePolicy;
    if (policy === 'none') return factory();
    const entryKey = this._cacheEntryKey(definition, context, args);
    if (entryKey == null) return factory();
    if (policy === 'application') return this._cacheValue(this.applicationCache, entryKey, factory);

    const identity = this._cacheIdentity(policy, context);
    if (identity == null) return factory();
    let policyCache = this.scopedCaches.get(policy);
    if (!policyCache) {
      policyCache = new Map();
      this.scopedCaches.set(policy, policyCache);
    }
    let cache = policyCache.get(identity);
    if (!cache) {
      if (policyCache.size >= this.scopeCacheMax) {
        const oldest = policyCache.keys().next().value;
        if (oldest !== undefined) policyCache.delete(oldest);
      }
      cache = new Map();
      policyCache.set(identity, cache);
    } else {
      // Refresh insertion order so active scopes survive bounded eviction.
      policyCache.delete(identity);
      policyCache.set(identity, cache);
    }
    return this._cacheValue(cache, entryKey, factory);
  }

  _cacheEntryKey(definition, context, args) {
    if (!definition.cacheKey) {
      // A helper with arguments must opt into a deterministic cache key. This
      // prevents cache policies from accidentally returning the first result
      // for every later argument set.
      return args.length === 0 ? definition.name : null;
    }
    const supplied = definition.cacheKey(args, context, definition);
    if (supplied == null) return null;
    let normalized;
    const type = typeof supplied;
    if (type === 'string' || type === 'number' || type === 'bigint' || type === 'boolean') {
      normalized = `${type}:${String(supplied)}`;
    } else if (type === 'symbol') {
      normalized = `symbol:${supplied.description || ''}`;
    } else {
      try { normalized = `structured:${stableStringify(supplied)}`; }
      catch (cause) {
        throw new HelperConfigurationError(
          `Helper '${definition.name}' produced an invalid cache key.`,
          { code: 'HELPER_CACHE_KEY_INVALID', helper: definition.name, cause },
        );
      }
    }
    return `${definition.name}\0${normalized}`;
  }

  _cacheValue(cache, key, factory) {
    if (cache.has(key)) return cache.get(key);
    const value = factory();
    if (!isThenable(value)) {
      cache.set(key, value);
      return value;
    }
    let pending;
    pending = Promise.resolve(value).catch((error) => {
      if (cache.get(key) === pending) cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
    return pending;
  }

  _cacheIdentity(policy, context) {
    if (!context) return null;
    if (policy === 'tenant') return context.tenantId == null ? null : `tenant:${String(context.tenantId)}`;
    if (policy === 'request') return context.requestId ? `request:${context.requestId}` : this._objectIdentity(context.request, 'request');
    if (policy === 'connection') return this._entityIdentity(context.connection, 'connection');
    if (policy === 'message') return this._entityIdentity(context.message, 'message');
    if (policy === 'job') return this._entityIdentity(context.job, 'job');
    if (policy === 'invocation') {
      if (context.scopeId) return `invocation:${context.scopeId}`;
      return this._entityIdentity(context.request || context.message || context.connection || context.job || context, 'invocation');
    }
    return null;
  }

  _entityIdentity(value, prefix) {
    if (value == null) return null;
    const id = value.id ?? value._id ?? value.requestId ?? value.correlationId ?? value.operationId ?? value.jobId ?? value.connectionId;
    return id == null ? this._objectIdentity(value, prefix) : `${prefix}:${String(id)}`;
  }

  _objectIdentity(value, prefix) {
    if (!value || (typeof value !== 'object' && typeof value !== 'function')) return null;
    let id = this._objectScopeIds.get(value);
    if (!id) {
      id = `${prefix}:object:${++this._scopeSequence}`;
      this._objectScopeIds.set(value, id);
    }
    return id;
  }

  forgetCache(name = null, options = {}) {
    const helper = name == null ? null : String(name);
    const policy = options.policy || null;
    let removed = 0;
    const clear = (cache) => {
      if (!helper) { removed += cache.size; cache.clear(); return; }
      for (const key of [...cache.keys()]) {
        if (key === helper || String(key).startsWith(`${helper}\0`)) {
          cache.delete(key);
          removed++;
        }
      }
    };
    if (!policy || policy === 'application') clear(this.applicationCache);
    for (const [cachePolicy, scopes] of this.scopedCaches) {
      if (policy && cachePolicy !== policy) continue;
      if (options.identity != null) {
        const cache = scopes.get(String(options.identity));
        if (cache) clear(cache);
        continue;
      }
      for (const cache of scopes.values()) clear(cache);
      if (!helper) scopes.clear();
    }
    return removed;
  }
  _observe(definition, context, args, durationMs, error) {
    this.metrics.record(definition.name, definition, durationMs, error);
    if (!definition.hotPath || error || durationMs >= this.metrics.slowMs) this.recorder.record({ helper: definition.name, owner: definition.owner, kind: definition.kind, scope: context?.scope || definition.scope, protocol: context?.protocol, requestId: context?.requestId, durationMs, ok: !error, error, args, sensitive: definition.sensitive });
  }

  inspect(options = {}) { return this.doctor.inspect(options); }
  health() { return this.healthService.snapshot(); }
  snapshot() { return Object.freeze({ state: this.state, profile: this.profile.name, app: this.app?.constructor?.name || null, uptimeMs: Date.now() - this.startedAt, closedAt: this.closedAt, registry: this.registry.snapshot(), table: this.table?.snapshot() || null, manifest: this.manifest ? { buildId: this.manifest.buildId, counts: this.manifest.counts } : null, error: this.error?.message || null }); }
  async close() { if (this.state === 'closed') return; this.state = 'closed'; this.closedAt = Date.now(); this.applicationCache.clear(); this.scopedCaches.clear(); this._unregisterLocator?.(); this._unregisterLocator = null; }
  async [Symbol.asyncDispose]() { await this.close(); }
}
export function createHelperRuntime(options = {}) { return new HelperRuntime(options); }
export default HelperRuntime;
