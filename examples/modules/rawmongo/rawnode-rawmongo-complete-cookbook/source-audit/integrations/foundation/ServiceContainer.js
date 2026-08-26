'use strict';
// src/foundation/ServiceContainer.js

import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';

import {
  AliasCycleError,
  AsyncResolutionRequiredError,
  CircularDependencyError,
  DisposalAggregateError,
  FrozenContainerError,
  InactiveScopeError,
  InvalidBindingError,
  MissingServiceError,
  ResolutionTimeoutError,
  ScopeViolationError,
} from './container/errors.js';
import { BindingBuilder } from './container/BindingBuilder.js';
import {
  isDependencyDescriptor,
  unwrapForwardRef,
} from './container/DependencyDescriptor.js';
import {
  createScopeContext,
  disposeScope,
  disposeScopeSync,
  findScope,
  getScopeMeta,
  registerScopeDisposer,
  scopeSnapshot,
} from './container/ScopeContext.js';
import { describeServiceKey } from './container/InjectionToken.js';
import { resolveCompatibilityProfile } from './compatibility/CompatibilityProfile.js';
import { MetricsRegistry } from './diagnostics/MetricsRegistry.js';
import { ContainerInspector } from './diagnostics/ContainerInspector.js';

export {
  AliasCycleError,
  AsyncResolutionRequiredError,
  CircularDependencyError,
  DisposalAggregateError,
  FrozenContainerError,
  InactiveScopeError,
  InvalidBindingError,
  MissingServiceError,
  ResolutionTimeoutError,
  ScopeViolationError,
};
export * from './container/InjectionToken.js';
export * from './container/DependencyDescriptor.js';

/**
 * ==========================================
 * Decorators (Usage: @Inject('key'))
 * ==========================================
 */

const injectionMetadata = new WeakMap();
let injectionMetadataVersion = 0;

function metadataFor(ctor) {
  let meta = injectionMetadata.get(ctor);
  if (!meta) {
    meta = { props: new Map(), methods: new Map() };
    injectionMetadata.set(ctor, meta);
  }
  return meta;
}

export function Inject(serviceKey) {
  return function injectProperty(target, propertyKey) {
    metadataFor(target.constructor).props.set(propertyKey, serviceKey);
    injectionMetadataVersion++;
  };
}

export function InjectMethod(serviceKey) {
  return function injectMethod(target, methodName) {
    metadataFor(target.constructor).methods.set(methodName, serviceKey);
    injectionMetadataVersion++;
  };
}

/**
 * ==========================================
 * Internal helpers
 * ==========================================
 */

const EMPTY_ARR = Object.freeze([]);
const HOOK_PREFIX_RESOLVING = 'resolving:';
const HOOK_PREFIX_RESOLVED = 'resolved:';
const HOOK_PREFIX_FAILED = 'failed:';
const MISSING = Symbol('rawnode.container.missing');
const FROZEN_MUTATION_OPERATIONS = new Set([
  'bind', 'constant', 'alias', 'unalias', 'forget', 'removeOwnedBindings',
  'tag', 'untag', 'contextualBinding', 'intercept', 'interceptAsync',
  'decorate', 'reserve', 'releaseReservation',
]);

function isClass(fn) {
  return typeof fn === 'function' && !!fn.prototype && fn.prototype.constructor === fn;
}

function normalizeDeps(deps) {
  return Array.isArray(deps) ? deps.slice() : EMPTY_ARR;
}

function hasDependencyDescriptors(deps) {
  if (!deps || deps.length === 0) return false;
  for (let i = 0; i < deps.length; i++) {
    if (isDependencyDescriptor(deps[i])) return true;
  }
  return false;
}

function isThenable(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function pushHook(map, key, fn) {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(fn);
}

function removeHook(map, key, fn) {
  const arr = map.get(key);
  if (!arr) return;
  const index = arr.indexOf(fn);
  if (index !== -1) arr.splice(index, 1);
  if (arr.length === 0) map.delete(key);
}

function cloneMapOfSets(input) {
  const out = new Map();
  for (const [key, value] of input) out.set(key, new Set(value));
  return out;
}

function cloneMapOfArrays(input) {
  const out = new Map();
  for (const [key, value] of input) out.set(key, value.slice());
  return out;
}

function cloneContextual(input) {
  const out = new Map();
  for (const [key, value] of input) out.set(key, new Map(value));
  return out;
}

function normalizeScope(scope) {
  if (scope === true) return 'singleton';
  if (scope === false || scope == null) return 'transient';
  return String(scope);
}

function createAbortError(key) {
  const error = new Error(`Resolution of '${String(key)}' was aborted.`);
  error.name = 'AbortError';
  error.code = 'CONTAINER_RESOLUTION_ABORTED';
  error.key = key;
  return error;
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function ownerId(owner) {
  if (owner == null) return null;
  if (typeof owner === 'string' || typeof owner === 'symbol') return owner;
  if (typeof owner === 'function') return owner.providerId || owner.id || owner.name || owner;
  return owner.id || owner.name || owner.constructor?.name || owner;
}

class ContextualBindingBuilder {
  constructor(container, contextKey) {
    this.container = container;
    this.contextKey = contextKey;
    this.depKey = null;
  }

  needs(depKey) {
    this.depKey = depKey;
    return this;
  }

  give(concreteKey) {
    if (this.depKey === null) {
      throw new Error('ContextualBindingBuilder.give() called before .needs(depKey).');
    }
    this.container._setContextualBinding(this.contextKey, this.depKey, concreteKey);
    return this.container;
  }

  giveFactory(factory) {
    return this.give({
      __rawnodeContextualFactory: true,
      factory,
    });
  }
}

/**
 * ==========================================
 * ServiceContainer
 * ==========================================
 *
 * Compatibility guarantee:
 * - The V1 public API and its default behavior remain available.
 * - Enterprise semantics are enabled through profile: "strict" or "production".
 * - makeAsync() always uses the true asynchronous dependency graph.
 */
export default class ServiceContainer {
  constructor(useFunction, logger = console, options = {}) {
    if (useFunction && typeof useFunction === 'object' && typeof useFunction !== 'function') {
      options = useFunction;
      logger = options.logger || console;
      useFunction = options.use;
    }

    this.options = options || {};
    this.profile = resolveCompatibilityProfile(this.options.profile || 'v1', {
      ...(this.options.compatibility || {}),
      ...(this.options.strictRequestScope !== undefined
        ? { strictRequestScope: !!this.options.strictRequestScope }
        : {}),
      ...(this.options.enableMetrics !== undefined
        ? { metrics: !!this.options.enableMetrics }
        : {}),
      ...(this.options.hookErrorPolicy
        ? { hookErrorPolicy: this.options.hookErrorPolicy }
        : {}),
    });

    this.use = typeof useFunction === 'function' ? useFunction : (key) => key;
    this.logger = logger || console;
    this.parent = this.options.parent || null;

    this.services = new Map();
    this.aliases = new Map();
    this.constants = new Map();
    this._aliasOwners = new Map();
    this._aliasCache = new Map();

    this._autowireCache = new Map();
    this._loaderCache = new Map();

    // Generalized scopes. _requestALS remains as a compatibility alias.
    this._scopeALS = this.parent && this.options.shareScopes !== false
      ? this.parent._scopeALS
      : new AsyncLocalStorage();
    this._requestALS = this._scopeALS;
    this._requestInstancesFallback = new Map();
    this._strictRequestScope = !!this.profile.strictRequestScope;
    this._hasRequestScopeBindings = false;
    this._scopeCreationPromises = new WeakMap();
    this._scopeFallbackWarned = new Set();
    this._activeScopes = new Set();
    this._scopeDrainWaiters = new Set();

    // Synchronous resolution context remains allocation-free on the hot path.
    this._resolvingSet = new Set();
    this._resolutionPath = [];

    // True async graphs use isolated context, safe across concurrent requests.
    this._resolutionALS = new AsyncLocalStorage();

    // Registration ownership / rollback context.
    this._ownerALS = new AsyncLocalStorage();

    // Interceptors / decorators / injection.
    this._interceptors = new Map();
    this._hasInterceptors = false;
    this._decorators = new Map();
    this._injectionMetaCache = new WeakMap();
    this._injectionServiceCache = new Map();

    // Contextual bindings.
    this._contextual = new Map();
    this._contextualOwners = new Map();
    this._hasContextual = false;

    // Tags.
    this._tags = new Map();
    this._tagOwners = new Map();

    // Deferred service reservations. Owners with declared reservations may
    // register their bindings after a production graph has been frozen.
    this._deferredReservations = new Map();
    this._hasDeferredReservations = false;
    this._frozenMutationOwners = new Set();

    // Providers lifecycle.
    this._providers = [];
    this._providerStates = new WeakMap();
    this._initialized = false;
    this._booted = false;
    this._initPromise = null;
    this._bootPromise = null;
    this._teardownPromise = null;

    // Managed plugins.
    this._plugins = new Map();

    // Resource disposal.
    this._singletonDisposers = [];
    this._registeredDisposableObjects = new WeakSet();
    this._disposed = false;

    // Registry lifecycle.
    this._compiled = false;
    this._frozen = false;
    this._registryVersion = 0;

    // General events (rare path).
    this.eventEmitter = new EventEmitter();
    this.eventEmitter.setMaxListeners(this.options.maxListeners ?? (this.profile.name === 'v1' ? 0 : 100));

    // Ultra-fast resolve hooks (no dynamic event-name strings at emit time).
    this._hooksAllResolving = [];
    this._hooksAllResolved = [];
    this._hooksAllFailed = [];
    this._hooksResolving = new Map();
    this._hooksResolved = new Map();
    this._hooksFailed = new Map();
    this._resolveHooksEnabled = this.options.enableResolveHooks !== false;

    this.metrics = new MetricsRegistry({
      enabled: this.options.metrics?.enabled ?? this.profile.metrics,
      maxServices: this.options.metrics?.maxServices,
      prefix: this.options.metrics?.prefix,
    });

    this.inspector = new ContainerInspector(this);
  }

  /* ---------------------------------------------------------------------- */
  /* Profiles / state                                                       */
  /* ---------------------------------------------------------------------- */

  setProfile(profile, overrides = {}) {
    this._assertMutable('setProfile');
    this.profile = resolveCompatibilityProfile(profile, overrides);
    this._strictRequestScope = !!this.profile.strictRequestScope;
    this.metrics.enabled = this.options.metrics?.enabled ?? this.profile.metrics;
    return this;
  }

  enableEnterprise(profile = 'production', overrides = {}) {
    return this.setProfile(profile, overrides);
  }

  hasRequestScopeBindings() {
    return this._hasRequestScopeBindings;
  }

  isFrozen() { return this._frozen; }
  isCompiled() { return this._compiled; }
  registryVersion() { return this._registryVersion; }
  providerCount() { return this._providers.length; }

  _assertMutable(operation, key = null) {
    if (!this._frozen) return;

    const owner = ownerId(this._ownerALS.getStore());
    if (owner != null && this._frozenMutationOwners.has(owner) && FROZEN_MUTATION_OPERATIONS.has(operation)) {
      return;
    }

    throw new FrozenContainerError(operation, key);
  }

  _touchRegistry() {
    this._registryVersion++;
    this._compiled = false;
  }

  /* ---------------------------------------------------------------------- */
  /* Plugin lifecycle                                                       */
  /* ---------------------------------------------------------------------- */

  usePlugin(plugin, options = {}) {
    if (!plugin || typeof plugin.install !== 'function') return this;

    const name = String(options.name || plugin.name || plugin.constructor?.name || `plugin-${this._plugins.size + 1}`);
    const duplicatePolicy = options.duplicate || 'ignore';
    if (this._plugins.has(name)) {
      if (duplicatePolicy === 'error') throw new Error(`Container plugin '${name}' is already installed.`);
      if (duplicatePolicy === 'replace') this.removePlugin(name);
      else return this;
    }

    plugin.install(this, options);
    this._plugins.set(name, { name, plugin, options, state: 'installed' });
    this.eventEmitter.emit('pluginInstalled', name, plugin);
    return this;
  }

  async bootPlugins() {
    for (const record of this._plugins.values()) {
      if (record.state === 'ready') continue;
      if (typeof record.plugin.boot === 'function') await record.plugin.boot(this, record.options);
      record.state = 'ready';
      this.eventEmitter.emit('pluginBooted', record.name, record.plugin);
    }
  }

  async removePlugin(name) {
    const record = this._plugins.get(String(name));
    if (!record) return false;
    if (typeof record.plugin.shutdown === 'function') await record.plugin.shutdown(this, record.options);
    if (typeof record.plugin.uninstall === 'function') await record.plugin.uninstall(this, record.options);
    this._plugins.delete(record.name);
    this.eventEmitter.emit('pluginRemoved', record.name, record.plugin);
    return true;
  }

  /* ---------------------------------------------------------------------- */
  /* Events / hooks                                                         */
  /* ---------------------------------------------------------------------- */

  on(eventName, listener) {
    if (typeof listener !== 'function') return () => {};

    if (!this._resolveHooksEnabled) {
      this.eventEmitter.on(eventName, listener);
      return () => this.eventEmitter.removeListener(eventName, listener);
    }

    if (eventName === 'allResolving') {
      this._hooksAllResolving.push(listener);
      return () => {
        const index = this._hooksAllResolving.indexOf(listener);
        if (index !== -1) this._hooksAllResolving.splice(index, 1);
      };
    }

    if (eventName === 'allResolved') {
      this._hooksAllResolved.push(listener);
      return () => {
        const index = this._hooksAllResolved.indexOf(listener);
        if (index !== -1) this._hooksAllResolved.splice(index, 1);
      };
    }

    if (eventName === 'allFailed') {
      this._hooksAllFailed.push(listener);
      return () => {
        const index = this._hooksAllFailed.indexOf(listener);
        if (index !== -1) this._hooksAllFailed.splice(index, 1);
      };
    }

    if (typeof eventName === 'string') {
      if (eventName.startsWith(HOOK_PREFIX_RESOLVING)) {
        const key = eventName.slice(HOOK_PREFIX_RESOLVING.length);
        pushHook(this._hooksResolving, key, listener);
        return () => removeHook(this._hooksResolving, key, listener);
      }
      if (eventName.startsWith(HOOK_PREFIX_RESOLVED)) {
        const key = eventName.slice(HOOK_PREFIX_RESOLVED.length);
        pushHook(this._hooksResolved, key, listener);
        return () => removeHook(this._hooksResolved, key, listener);
      }
      if (eventName.startsWith(HOOK_PREFIX_FAILED)) {
        const key = eventName.slice(HOOK_PREFIX_FAILED.length);
        pushHook(this._hooksFailed, key, listener);
        return () => removeHook(this._hooksFailed, key, listener);
      }
    }

    this.eventEmitter.on(eventName, listener);
    return () => this.eventEmitter.removeListener(eventName, listener);
  }

  emit(eventName, ...args) {
    if (!this._resolveHooksEnabled) {
      this.eventEmitter.emit(eventName, ...args);
      return this;
    }

    if (eventName === 'allResolving') {
      this._invokeHookList(this._hooksAllResolving, args, eventName);
      return this;
    }
    if (eventName === 'allResolved') {
      this._invokeHookList(this._hooksAllResolved, args, eventName);
      return this;
    }
    if (eventName === 'allFailed') {
      this._invokeHookList(this._hooksAllFailed, args, eventName);
      return this;
    }

    if (typeof eventName === 'string') {
      if (eventName.startsWith(HOOK_PREFIX_RESOLVING)) {
        const key = eventName.slice(HOOK_PREFIX_RESOLVING.length);
        this._invokeHookList(this._hooksResolving.get(key), args, eventName);
        return this;
      }
      if (eventName.startsWith(HOOK_PREFIX_RESOLVED)) {
        const key = eventName.slice(HOOK_PREFIX_RESOLVED.length);
        this._invokeHookList(this._hooksResolved.get(key), args, eventName);
        return this;
      }
      if (eventName.startsWith(HOOK_PREFIX_FAILED)) {
        const key = eventName.slice(HOOK_PREFIX_FAILED.length);
        this._invokeHookList(this._hooksFailed.get(key), args, eventName);
        return this;
      }
    }

    this.eventEmitter.emit(eventName, ...args);
    return this;
  }

  onAllResolving(fn) { return this.on('allResolving', fn); }
  onAllResolved(fn) { return this.on('allResolved', fn); }
  onAllFailed(fn) { return this.on('allFailed', fn); }

  onResolving(key, fn) {
    if (this._resolveHooksEnabled) {
      pushHook(this._hooksResolving, key, fn);
      return () => removeHook(this._hooksResolving, key, fn);
    }
    return this.on(`${HOOK_PREFIX_RESOLVING}${String(key)}`, fn);
  }

  onResolved(key, fn) {
    if (this._resolveHooksEnabled) {
      pushHook(this._hooksResolved, key, fn);
      return () => removeHook(this._hooksResolved, key, fn);
    }
    return this.on(`${HOOK_PREFIX_RESOLVED}${String(key)}`, fn);
  }

  onFailed(key, fn) {
    if (this._resolveHooksEnabled) {
      pushHook(this._hooksFailed, key, fn);
      return () => removeHook(this._hooksFailed, key, fn);
    }
    return this.on(`${HOOK_PREFIX_FAILED}${String(key)}`, fn);
  }

  async _emitAsync(eventName, ...args) {
    const listeners = this.eventEmitter.listeners(eventName);
    for (let i = 0; i < listeners.length; i++) await listeners[i](...args);
  }

  _invokeHookList(list, args, eventName) {
    if (!list || list.length === 0) return;
    const policy = this.profile.hookErrorPolicy || 'propagate';
    const errors = [];

    for (let i = 0; i < list.length; i++) {
      try {
        list[i](...args);
      } catch (error) {
        if (policy === 'propagate') throw error;
        errors.push(error);
        try { this.eventEmitter.emit('hookError', eventName, error); } catch {}
      }
    }

    if (errors.length && policy === 'aggregate') {
      throw new AggregateError(errors, `Container hook '${String(eventName)}' failed.`);
    }
  }

  _emitAllResolving(key) {
    if (!this._resolveHooksEnabled) return;
    if (this.profile.hookErrorPolicy === 'propagate') {
      for (let i = 0; i < this._hooksAllResolving.length; i++) this._hooksAllResolving[i](key);
      const per = this._hooksResolving.get(key);
      if (per) for (let i = 0; i < per.length; i++) per[i](key);
      return;
    }
    this._invokeHookList(this._hooksAllResolving, [key], 'allResolving');
    this._invokeHookList(this._hooksResolving.get(key), [key], `resolving:${String(key)}`);
  }

  _emitAllResolved(key, instance) {
    if (!this._resolveHooksEnabled) return;
    if (this.profile.hookErrorPolicy === 'propagate') {
      for (let i = 0; i < this._hooksAllResolved.length; i++) this._hooksAllResolved[i](key, instance);
      const per = this._hooksResolved.get(key);
      if (per) for (let i = 0; i < per.length; i++) per[i](key, instance);
      return;
    }
    this._invokeHookList(this._hooksAllResolved, [key, instance], 'allResolved');
    this._invokeHookList(this._hooksResolved.get(key), [key, instance], `resolved:${String(key)}`);
  }

  _emitAllFailed(key, error) {
    if (!this._resolveHooksEnabled) return;
    if (this.profile.hookErrorPolicy === 'propagate') {
      for (let i = 0; i < this._hooksAllFailed.length; i++) this._hooksAllFailed[i](key, error);
      const per = this._hooksFailed.get(key);
      if (per) for (let i = 0; i < per.length; i++) per[i](key, error);
      return;
    }
    this._invokeHookList(this._hooksAllFailed, [key, error], 'allFailed');
    this._invokeHookList(this._hooksFailed.get(key), [key, error], `failed:${String(key)}`);
  }

  /* ---------------------------------------------------------------------- */
  /* Registration                                                           */
  /* ---------------------------------------------------------------------- */

  bind(key, concrete, scope = 'transient') {
    let bindingOptions = null;
    if (scope && typeof scope === 'object') {
      bindingOptions = scope;
      scope = bindingOptions.scope || 'transient';
    }

    if (concrete === undefined) throw new Error(`Cannot bind '${String(key)}' to undefined.`);

    const normalizedScope = normalizeScope(scope);
    let record;
    if (isClass(concrete)) {
      record = this._bindingRecord('class', normalizedScope, {
        ctor: concrete,
        deps: normalizeDeps(concrete.dependencies),
      }, bindingOptions);
    } else if (typeof concrete === 'function') {
      record = this._bindingRecord('factory', normalizedScope, { factory: concrete }, bindingOptions);
    } else {
      record = this._bindingRecord('value', 'singleton', { instance: concrete }, bindingOptions);
    }

    return this._registerRecord(key, record);
  }

  bindClass(key, Ctor, options = {}) {
    if (!isClass(Ctor)) throw new InvalidBindingError(key, 'bindClass() requires a constructible class/function.');
    return this._registerRecord(key, this._bindingRecord('class', normalizeScope(options.scope || 'transient'), {
      ctor: Ctor,
      deps: normalizeDeps(options.dependencies ?? Ctor.dependencies),
    }, options));
  }

  bindFactory(key, factory, options = {}) {
    if (typeof factory !== 'function') throw new InvalidBindingError(key, 'bindFactory() requires a function.');
    return this._registerRecord(key, this._bindingRecord('factory', normalizeScope(options.scope || 'transient'), {
      factory,
    }, options));
  }

  bindAsyncFactory(key, factory, options = {}) {
    return this.bindFactory(key, factory, { ...options, async: true });
  }

  bindValue(key, value, options = {}) {
    return this._registerRecord(key, this._bindingRecord('value', 'singleton', { instance: value }, options));
  }

  singleton(key, concrete) { return this.bind(key, concrete, 'singleton'); }
  transient(key, concrete) { return this.bind(key, concrete, 'transient'); }
  requestScope(key, concrete) { return this.bind(key, concrete, 'request'); }
  scoped(key, concrete, scope = 'request') { return this.bind(key, concrete, normalizeScope(scope)); }

  singletonClass(key, Ctor, options = {}) { return this.bindClass(key, Ctor, { ...options, scope: 'singleton' }); }
  transientClass(key, Ctor, options = {}) { return this.bindClass(key, Ctor, { ...options, scope: 'transient' }); }
  scopedClass(key, Ctor, scope = 'request', options = {}) {
    return this.bindClass(key, Ctor, { ...options, scope });
  }
  singletonFactory(key, factory, options = {}) { return this.bindFactory(key, factory, { ...options, scope: 'singleton' }); }
  transientFactory(key, factory, options = {}) { return this.bindFactory(key, factory, { ...options, scope: 'transient' }); }
  scopedFactory(key, factory, scope = 'request', options = {}) {
    return this.bindFactory(key, factory, { ...options, scope });
  }

  instance(key, instance) {
    return this.bindValue(key, instance);
  }

  constant(key, value) {
    this._assertMutable('constant', key);
    this.constants.set(key, value);
    this.instance(key, value);
    return this;
  }

  service(key) {
    return new BindingBuilder(this, key);
  }

  _registerBuilderDefinition(key, definition) {
    const perform = () => {
      const common = {
        scope: definition.scope,
        tags: definition.tags,
        disposer: definition.disposer,
        autoDispose: definition.autoDispose,
        owner: definition.owner,
        async: definition.async,
      };

      if (definition.kind === 'class') this.bindClass(key, definition.concrete, common);
      else if (definition.kind === 'factory') {
        if (definition.async) this.bindAsyncFactory(key, definition.concrete, common);
        else this.bindFactory(key, definition.concrete, common);
      } else this.bindValue(key, definition.concrete, common);

      for (const alias of definition.aliases) this.alias(alias, key);
      for (const decorator of definition.decorators) this.decorate(key, decorator.fn, decorator.priority);
      for (const interceptor of definition.interceptors) this.intercept(key, interceptor);

      if (definition.eager) {
        if (definition.async) void this.makeAsync(key);
        else this.resolve(key);
      }
    };

    if (definition.owner !== undefined && this._ownerALS.getStore() == null) {
      return this._ownerALS.run(ownerId(definition.owner), perform);
    }
    return perform();
  }

  _bindingRecord(kind, scope, payload, options = null) {
    const opts = options || {};
    if (scope === 'request') this._hasRequestScopeBindings = true;

    return {
      scope,
      kind,
      ...payload,
      async: opts.async === true,
      owner: ownerId(opts.owner ?? this._ownerALS.getStore()),
      disposer: opts.disposer || null,
      autoDispose: opts.autoDispose === true,
      tags: asArray(opts.tags).filter(Boolean),
      metadata: opts.metadata && typeof opts.metadata === 'object' ? { ...opts.metadata } : null,
      source: opts.source || null,
      hasDependencyDescriptors: kind === 'class' ? hasDependencyDescriptors(payload.deps) : false,
      finalized: false,
      _finalizationCtor: null,
      _finalizationInjectionVersion: -1,
      _finalizationInjection: null,
      _finalizationNoop: false,
      createdAt: Date.now(),
    };
  }

  _registerRecord(key, record) {
    this._assertMutable('bind', key);
    this._autowireCache.delete(key);
    this._injectionServiceCache.delete(key);
    this._aliasCache.clear();
    this.services.set(key, record);
    this._touchRegistry();

    const tags = asArray(record.tags).filter(Boolean);
    if (tags.length) this.tag(key, ...tags);

    this.eventEmitter.emit('bound', key, record.scope, record);
    return this;
  }

  alias(aliasKey, originalKey) {
    this._assertMutable('alias', aliasKey);
    const previous = this.aliases.get(aliasKey);
    const previousOwner = this._aliasOwners.get(aliasKey);
    this.aliases.set(aliasKey, originalKey);
    this._aliasOwners.set(aliasKey, ownerId(this._ownerALS.getStore()));
    this._aliasCache.clear();

    if (this.profile.aliasMode === 'canonical') {
      try {
        this.canonicalKey(aliasKey, 'canonical');
      } catch (error) {
        if (previous === undefined) {
          this.aliases.delete(aliasKey);
          this._aliasOwners.delete(aliasKey);
        } else {
          this.aliases.set(aliasKey, previous);
          if (previousOwner === undefined) this._aliasOwners.delete(aliasKey);
          else this._aliasOwners.set(aliasKey, previousOwner);
        }
        this._aliasCache.clear();
        throw error;
      }
    }

    this._touchRegistry();
    this.eventEmitter.emit('aliased', aliasKey, originalKey);
    return this;
  }

  unalias(aliasKey) {
    this._assertMutable('unalias', aliasKey);
    const removed = this.aliases.delete(aliasKey);
    this._aliasOwners.delete(aliasKey);
    if (removed) {
      this._aliasCache.clear();
      this._touchRegistry();
    }
    return removed;
  }

  canonicalKey(key, mode = this.profile.aliasMode) {
    if (mode !== 'canonical') return this.aliases.get(key) || key;
    if (this._aliasCache.has(key)) return this._aliasCache.get(key);

    const chain = [];
    const seen = new Set();
    let current = key;

    while (this.aliases.has(current)) {
      if (seen.has(current)) {
        chain.push(current);
        throw new AliasCycleError(chain);
      }
      seen.add(current);
      chain.push(current);
      current = this.aliases.get(current);
    }

    for (const alias of chain) this._aliasCache.set(alias, current);
    this._aliasCache.set(key, current);
    return current;
  }

  has(key) {
    let original;
    try { original = this.canonicalKey(key); } catch { return false; }
    return this.services.has(original)
      || this.constants.has(original)
      || this._deferredReservations.has(original)
      || !!this.parent?.has(original);
  }

  bound(key) { return this.has(key); }

  resolvable(key) {
    if (this.has(key)) return true;
    if (typeof key === 'function' || (typeof key === 'object' && key !== null)) return true;
    return false;
  }

  forget(key, options = {}) {
    this._assertMutable('forget', key);
    const canonical = this.canonicalKey(key);
    const entry = this.services.get(canonical);
    const removed = this.services.delete(canonical);
    this.constants.delete(canonical);
    this._autowireCache.delete(canonical);
    const reservation = this._deferredReservations.get(canonical);
    this._deferredReservations.delete(canonical);
    this._hasDeferredReservations = this._deferredReservations.size !== 0;
    if (reservation?.owner != null) {
      let stillReserved = false;
      for (const record of this._deferredReservations.values()) {
        if (record.owner === reservation.owner) { stillReserved = true; break; }
      }
      if (!stillReserved) this._frozenMutationOwners.delete(reservation.owner);
    }

    for (const [tag, set] of this._tags) {
      set.delete(canonical);
      this._tagOwners.get(tag)?.delete(canonical);
      if (set.size === 0) {
        this._tags.delete(tag);
        this._tagOwners.delete(tag);
      }
    }
    if (removed) this._touchRegistry();

    if (entry && options.dispose === true) {
      const instance = entry.finalizedInstance ?? entry.instance;
      if (instance !== undefined) void this._disposeInstance(canonical, instance, entry, 'binding-forgotten');
    }

    return removed;
  }

  removeOwnedBindings(owner) {
    this._assertMutable('removeOwnedBindings');
    const id = ownerId(owner);
    let removed = 0;
    let mutated = false;
    const removedKeys = new Set();

    for (const [key, entry] of this.services) {
      if (entry.owner === id) {
        this.services.delete(key);
        removedKeys.add(key);
        removed++;
        mutated = true;
      }
    }

    for (const [alias, aliasOwner] of this._aliasOwners) {
      if (aliasOwner === id) {
        this.aliases.delete(alias);
        this._aliasOwners.delete(alias);
        mutated = true;
      }
    }

    for (const [tag, keys] of this._tags) {
      const owners = this._tagOwners.get(tag);
      for (const key of Array.from(keys)) {
        if (removedKeys.has(key) || owners?.get(key) === id) {
          keys.delete(key);
          owners?.delete(key);
          mutated = true;
        }
      }
      if (keys.size === 0) {
        this._tags.delete(tag);
        this._tagOwners.delete(tag);
      }
    }

    for (const [key, records] of this._interceptors) {
      const kept = records.filter((record) => record.owner !== id);
      if (kept.length !== records.length) mutated = true;
      if (kept.length) this._interceptors.set(key, kept);
      else this._interceptors.delete(key);
    }

    this._hasInterceptors = this._interceptors.size !== 0;

    for (const [key, records] of this._decorators) {
      const kept = records.filter((record) => record.owner !== id);
      if (kept.length !== records.length) mutated = true;
      if (kept.length) this._decorators.set(key, kept);
      else this._decorators.delete(key);
    }

    for (const [contextKey, dependencyOwners] of this._contextualOwners) {
      const bindings = this._contextual.get(contextKey);
      for (const [dependencyKey, bindingOwner] of dependencyOwners) {
        if (bindingOwner === id) {
          dependencyOwners.delete(dependencyKey);
          bindings?.delete(dependencyKey);
          mutated = true;
        }
      }
      if (dependencyOwners.size === 0) this._contextualOwners.delete(contextKey);
      if (bindings?.size === 0) this._contextual.delete(contextKey);
    }
    this._hasContextual = this._contextual.size > 0;

    if (mutated) {
      this._aliasCache.clear();
      this._autowireCache.clear();
      this._injectionServiceCache.clear();
      this._touchRegistry();
    }
    return removed;
  }

  bindingOwner(key) {
    return this.services.get(this.canonicalKey(key))?.owner ?? null;
  }

  /* ---------------------------------------------------------------------- */
  /* Tags / contextual bindings / decorators                                */
  /* ---------------------------------------------------------------------- */

  tag(key, ...tags) {
    this._assertMutable('tag', key);
    for (const tag of tags.flat()) {
      if (!tag) continue;
      let set = this._tags.get(tag);
      if (!set) {
        set = new Set();
        this._tags.set(tag, set);
      }
      set.add(key);
      let owners = this._tagOwners.get(tag);
      if (!owners) {
        owners = new Map();
        this._tagOwners.set(tag, owners);
      }
      owners.set(key, ownerId(this._ownerALS.getStore()));
    }
    this._touchRegistry();
    return this;
  }

  untag(key, ...tags) {
    this._assertMutable('untag', key);
    for (const tag of tags.flat()) {
      const set = this._tags.get(tag);
      if (!set) continue;
      set.delete(key);
      this._tagOwners.get(tag)?.delete(key);
      if (set.size === 0) {
        this._tags.delete(tag);
        this._tagOwners.delete(tag);
      }
    }
    this._touchRegistry();
    return this;
  }

  keysTagged(tag) {
    const set = this._tags.get(tag);
    return set ? Array.from(set) : [];
  }

  tagged(tag) {
    const set = this._tags.get(tag);
    if (!set) return [];
    const out = [];
    for (const key of set) out.push(this.resolve(key));
    return out;
  }

  async taggedAsync(tag, options = {}) {
    const set = this._tags.get(tag);
    if (!set) return [];
    const out = [];
    for (const key of set) out.push(await this.makeAsync(key, options));
    return out;
  }

  when(contextKey) {
    return new ContextualBindingBuilder(this, contextKey);
  }

  _setContextualBinding(contextKey, depKey, concreteKey) {
    this._assertMutable('contextualBinding', contextKey);
    const context = this.profile.aliasMode === 'canonical' ? this.canonicalKey(contextKey) : contextKey;
    const dependency = this.profile.aliasMode === 'canonical' ? this.canonicalKey(depKey) : depKey;
    let map = this._contextual.get(context);
    if (!map) {
      map = new Map();
      this._contextual.set(context, map);
    }
    map.set(dependency, concreteKey);
    let ownerMap = this._contextualOwners.get(context);
    if (!ownerMap) {
      ownerMap = new Map();
      this._contextualOwners.set(context, ownerMap);
    }
    ownerMap.set(dependency, ownerId(this._ownerALS.getStore()));
    this._hasContextual = true;
    this._touchRegistry();
  }

  intercept(key, fn) {
    this._assertMutable('intercept', key);
    if (typeof fn !== 'function') return this;
    let arr = this._interceptors.get(key);
    if (!arr) {
      arr = [];
      this._interceptors.set(key, arr);
    }
    arr.push({ fn, async: false, owner: ownerId(this._ownerALS.getStore()) });
    this._hasInterceptors = true;
    this._touchRegistry();
    return this;
  }

  interceptAsync(key, fn) {
    this._assertMutable('interceptAsync', key);
    if (typeof fn !== 'function') return this;
    let arr = this._interceptors.get(key);
    if (!arr) {
      arr = [];
      this._interceptors.set(key, arr);
    }
    arr.push({ fn, async: true, owner: ownerId(this._ownerALS.getStore()) });
    this._hasInterceptors = true;
    this._touchRegistry();
    return this;
  }

  decorate(key, decoratorFn, priority = 0) {
    return this._registerDecorator(key, decoratorFn, priority, false);
  }

  decorateOnce(key, decoratorFn, priority = 0) {
    return this._registerDecorator(key, decoratorFn, priority, true);
  }

  _registerDecorator(key, decoratorFn, priority, once) {
    this._assertMutable('decorate', key);
    if (typeof decoratorFn !== 'function') return this;
    let list = this._decorators.get(key);
    if (!list) {
      list = [];
      this._decorators.set(key, list);
    }
    list.push({
      fn: decoratorFn,
      priority: priority | 0,
      once: once === true,
      objectCache: once ? new WeakMap() : null,
      primitiveCache: once ? new Map() : null,
      owner: ownerId(this._ownerALS.getStore()),
    });
    list.sort((a, b) => a.priority - b.priority);
    const canonical = this.profile.aliasMode === 'canonical' ? this.canonicalKey(key) : key;
    const entry = this.services.get(canonical);
    if (entry) entry._finalizationNoop = false;
    const autowire = this._autowireCache.get(canonical);
    if (autowire) autowire._finalizationNoop = false;
    this._touchRegistry();
    this.eventEmitter.emit('decoratorRegistered', key, decoratorFn, priority);
    return this;
  }

  /* ---------------------------------------------------------------------- */
  /* Deferred reservations                                                   */
  /* ---------------------------------------------------------------------- */

  reserve(key, reservation = {}) {
    this._assertMutable('reserve', key);
    if (typeof reservation.load !== 'function' && typeof reservation.loadAsync !== 'function') {
      throw new InvalidBindingError(key, 'reserve() requires load() or loadAsync().');
    }
    const reservationOwner = ownerId(reservation.owner);
    this._deferredReservations.set(key, {
      owner: reservationOwner,
      load: reservation.load || null,
      loadAsync: reservation.loadAsync || null,
      status: typeof reservation.status === 'function' ? reservation.status : null,
      state: reservation.state || 'dormant',
    });
    this._hasDeferredReservations = true;
    if (reservationOwner != null) this._frozenMutationOwners.add(reservationOwner);
    this._touchRegistry();
    this.eventEmitter.emit('reserved', key, reservation);
    return this;
  }

  releaseReservation(key) {
    this._assertMutable('releaseReservation', key);
    const canonical = this.canonicalKey(key);
    const reservation = this._deferredReservations.get(canonical);
    const removed = this._deferredReservations.delete(canonical);
    this._hasDeferredReservations = this._deferredReservations.size !== 0;
    if (removed) {
      const owner = reservation?.owner;
      if (owner != null) {
        let stillReserved = false;
        for (const record of this._deferredReservations.values()) {
          if (record.owner === owner) { stillReserved = true; break; }
        }
        if (!stillReserved) this._frozenMutationOwners.delete(owner);
      }
      this._touchRegistry();
    }
    return removed;
  }

  async waitForDeferred(key) {
    const canonical = this.canonicalKey(key);
    await this._ensureDeferredAsync(canonical, null);
    return this;
  }

  _ensureDeferredSync(key) {
    const reservation = this._deferredReservations.get(key);
    if (!reservation) return;

    const state = reservation.status?.() || reservation.state || 'dormant';
    if (state === 'ready') return;

    if (this.services.has(key) && ['bindings-registered', 'initializing', 'booting'].includes(state)) {
      if (this.profile.deferredSyncReadiness === 'bindings') return;
      throw new AsyncResolutionRequiredError(key, 'deferred provider readiness');
    }

    const loader = reservation.load;
    if (typeof loader !== 'function') throw new AsyncResolutionRequiredError(key, 'deferred provider loading');

    const result = loader(key, this);
    if (isThenable(result)) {
      if (!this.services.has(key) || !this.profile.allowPromiseInSyncResolution) {
        Promise.resolve(result).catch(() => {});
        throw new AsyncResolutionRequiredError(key, 'deferred provider loading');
      }
      result.catch((error) => this.eventEmitter.emit('deferredLoadFailed', key, error));
    }
  }

  async _ensureDeferredAsync(key, context) {
    const reservation = this._deferredReservations.get(key);
    if (!reservation) return;
    const state = reservation.status?.() || reservation.state || 'dormant';
    if (state === 'ready') return;
    this._assertResolutionActive(context, key);
    const loader = reservation.loadAsync || reservation.load;
    if (typeof loader !== 'function') throw new AsyncResolutionRequiredError(key, 'deferred provider loading');
    await loader(key, this, context);
  }

  /* ---------------------------------------------------------------------- */
  /* Scopes                                                                  */
  /* ---------------------------------------------------------------------- */

  runInScope(name, fn, initial = null, options = {}) {
    if (typeof fn !== 'function') throw new TypeError('runInScope(name, fn) requires a function.');
    const parent = this._scopeALS.getStore() || null;
    const store = createScopeContext(name, initial, parent, options.metadata || null);
    const disposeOnExit = options.dispose !== false;
    this._activeScopes.add(store);

    const finish = () => {
      if (!this._activeScopes.delete(store)) return;
      if (this._activeScopes.size === 0 && this._scopeDrainWaiters.size) {
        for (const waiter of this._scopeDrainWaiters) waiter();
        this._scopeDrainWaiters.clear();
      }
    };

    return this._scopeALS.run(store, () => {
      let result;
      try {
        result = fn(store);
      } catch (error) {
        if (disposeOnExit) {
          const errors = disposeScopeSync(store, 'scope-error');
          if (errors.length) this.eventEmitter.emit('scopeDisposalFailed', scopeSnapshot(store), errors);
        }
        finish();
        throw error;
      }

      if (isThenable(result)) {
        return Promise.resolve(result).finally(async () => {
          try {
            if (disposeOnExit) {
              const errors = await disposeScope(store, 'scope-exit');
              if (errors.length) this.eventEmitter.emit('scopeDisposalFailed', scopeSnapshot(store), errors);
            }
          } finally {
            finish();
          }
        });
      }

      try {
        if (disposeOnExit) {
          const errors = disposeScopeSync(store, 'scope-exit');
          if (errors.length) this.eventEmitter.emit('scopeDisposalFailed', scopeSnapshot(store), errors);
        }
        return result;
      } finally {
        finish();
      }
    });
  }

  async runInScopeAsync(name, fn, initial = null, options = {}) {
    return await this.runInScope(name, async (store) => await fn(store), initial, options);
  }

  runInRequestScope(fn, initial = null, options = {}) {
    return this.runInScope('request', fn, initial, options);
  }

  runInTenantScope(tenantId, fn, initial = null, options = {}) {
    const seed = initial instanceof Map ? initial : new Map();
    if (!(initial instanceof Map) && initial && typeof initial === 'object') {
      for (const key of Reflect.ownKeys(initial)) seed.set(key, initial[key]);
    }
    seed.set('tenant.id', tenantId);
    seed.set('tenantId', tenantId);
    return this.runInScope('tenant', fn, seed, {
      ...options,
      metadata: { ...(options.metadata || {}), tenantId },
    });
  }

  runInConnectionScope(connection, fn, initial = null, options = {}) {
    const seed = initial instanceof Map ? initial : new Map();
    if (!(initial instanceof Map) && initial && typeof initial === 'object') {
      for (const key of Reflect.ownKeys(initial)) seed.set(key, initial[key]);
    }
    seed.set('connection', connection);
    return this.runInScope('connection', fn, seed, options);
  }

  runInMessageScope(message, fn, initial = null, options = {}) {
    const seed = initial instanceof Map ? initial : new Map();
    if (!(initial instanceof Map) && initial && typeof initial === 'object') {
      for (const key of Reflect.ownKeys(initial)) seed.set(key, initial[key]);
    }
    seed.set('message', message);
    return this.runInScope('message', fn, seed, options);
  }

  runInJobScope(job, fn, initial = null, options = {}) {
    const seed = initial instanceof Map ? initial : new Map();
    if (!(initial instanceof Map) && initial && typeof initial === 'object') {
      for (const key of Reflect.ownKeys(initial)) seed.set(key, initial[key]);
    }
    seed.set('job', job);
    return this.runInScope('job', fn, seed, options);
  }

  currentTenant() {
    const store = this.currentScope('tenant');
    return store?.get('tenant.id') ?? store?.get('tenantId') ?? getScopeMeta(store)?.metadata?.tenantId ?? null;
  }

  getRequestStore() {
    return findScope(this._scopeALS.getStore() || null, 'request');
  }

  currentScope(name = null) {
    return findScope(this._scopeALS.getStore() || null, name);
  }

  scopeActive(name = null) {
    return !!this.currentScope(name);
  }

  scopeMetadata(name = null) {
    const store = this.currentScope(name);
    return getScopeMeta(store)?.metadata || null;
  }

  activeScopeCount() {
    return this._activeScopes.size;
  }

  activeScopes() {
    return Array.from(this._activeScopes, (store) => scopeSnapshot(store));
  }

  async waitForScopes(options = {}) {
    if (this._activeScopes.size === 0) return true;
    const timeoutMs = Math.max(0, Number(options.timeoutMs || 0));
    const signal = options.signal || null;

    let timer = null;
    let abortHandler = null;
    let resolveDrain;
    const drain = new Promise((resolve) => { resolveDrain = resolve; });
    this._scopeDrainWaiters.add(resolveDrain);

    const racers = [drain];
    if (timeoutMs > 0) {
      racers.push(new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`Active scopes did not drain within ${timeoutMs}ms.`);
          error.name = 'ScopeDrainTimeoutError';
          error.code = 'CONTAINER_SCOPE_DRAIN_TIMEOUT';
          error.activeScopes = this.activeScopes();
          reject(error);
        }, timeoutMs);
        timer.unref?.();
      }));
    }
    if (signal) {
      racers.push(new Promise((_, reject) => {
        if (signal.aborted) return reject(createAbortError('[scope-drain]'));
        abortHandler = () => reject(createAbortError('[scope-drain]'));
        signal.addEventListener('abort', abortHandler, { once: true });
      }));
    }

    try {
      await Promise.race(racers);
      return true;
    } finally {
      this._scopeDrainWaiters.delete(resolveDrain);
      if (timer) clearTimeout(timer);
      if (signal && abortHandler) {
        try { signal.removeEventListener('abort', abortHandler); } catch {}
      }
    }
  }

  setScoped(key, value, scope = 'request') {
    const store = this.currentScope(scope);
    if (!store) {
      if (scope === 'request' && this.profile.requestScopeFallback && !this._strictRequestScope) {
        this._warnScopeFallback(key);
        this._requestInstancesFallback.set(key, value);
        return this;
      }
      throw new InactiveScopeError(scope, key);
    }
    store.set(key, value);
    return this;
  }

  getScoped(key, fallback = undefined, scope = 'request') {
    const store = this.currentScope(scope);
    if (store?.has(key)) return store.get(key);
    if (scope === 'request' && this.profile.requestScopeFallback && this._requestInstancesFallback.has(key)) {
      return this._requestInstancesFallback.get(key);
    }
    return fallback;
  }

  onScopeDispose(disposer, scope = null) {
    if (typeof disposer !== 'function') return false;
    const store = this.currentScope(scope);
    if (!store) throw new InactiveScopeError(scope || 'current', '[disposer]');
    return registerScopeDisposer(store, {
      key: '[callback]',
      dispose: disposer,
    });
  }

  _warnScopeFallback(key) {
    if (!this.profile.warnRequestScopeFallback || this._scopeFallbackWarned.has(key)) return;
    this._scopeFallbackWarned.add(key);
    this.logger?.warn?.(
      `[Container] Request-scoped service '${String(key)}' was resolved outside an active request scope; ` +
      'the V1 fallback map is being used.',
    );
  }

  _scopeForBinding(scope, key) {
    const current = this._scopeALS.getStore() || null;
    if (current) {
      const currentMeta = getScopeMeta(current);
      if (currentMeta?.name === scope) return current;
      const active = findScope(current, scope);
      if (active) return active;
    }

    if (scope === 'request' && this.profile.requestScopeFallback && !this._strictRequestScope) {
      this._warnScopeFallback(key);
      return this._requestInstancesFallback;
    }

    throw new InactiveScopeError(scope, key);
  }

  /* ---------------------------------------------------------------------- */
  /* Resolution                                                              */
  /* ---------------------------------------------------------------------- */

  make(key) { return this.resolve(key); }

  tryResolve(key, fallback = null) {
    try {
      return this.resolve(key);
    } catch (error) {
      if (error instanceof MissingServiceError) return fallback;
      throw error;
    }
  }

  async tryResolveAsync(key, fallback = null, options = {}) {
    try {
      return await this.makeAsync(key, options);
    } catch (error) {
      if (error instanceof MissingServiceError) return fallback;
      throw error;
    }
  }

  resolve(key) {
    const asyncContext = this._resolutionALS.getStore();
    if (!asyncContext && !this.metrics.enabled) return this._resolveSyncFast(key);
    const path = asyncContext?.path || this._resolutionPath;
    const resolving = asyncContext?.resolving || this._resolvingSet;
    return this._resolveSyncInContext(key, path, resolving);
  }

  _resolveSyncFast(requestedKey) {
    const path = this._resolutionPath;
    const resolving = this._resolvingSet;
    let key;
    if (this._hasContextual && path.length) {
      key = this._contextualKey(requestedKey, path);
    } else if (this.aliases.size === 0) {
      key = requestedKey;
    } else if (this.profile.aliasMode === 'canonical') {
      key = this.canonicalKey(requestedKey, 'canonical');
    } else {
      key = this.aliases.get(requestedKey) || requestedKey;
    }
    if (this._hasDeferredReservations && this._deferredReservations.has(key)) this._ensureDeferredSync(key);

    if (resolving.has(key)) throw new CircularDependencyError(path.concat([key]));
    resolving.add(key);
    path.push(key);

    try {
      this._emitAllResolving(key);
      const interceptors = this._hasInterceptors ? this._interceptors.get(key) : null;
      let value;

      if (!interceptors || interceptors.length === 0) {
        value = this._resolveCoreFast(key);
      } else {
        let index = -1;
        const perform = () => this._resolveCoreFast(key);
        const next = () => {
          index++;
          if (index >= interceptors.length) return perform();
          const record = interceptors[index];
          if (record.async && !this.profile.allowPromiseInSyncResolution) {
            throw new AsyncResolutionRequiredError(key, 'interception');
          }
          return record.fn(key, next, this);
        };
        value = next();
      }

      if (!this.profile.allowPromiseInSyncResolution && isThenable(value)) {
        throw new AsyncResolutionRequiredError(key);
      }
      this._emitAllResolved(key, value);
      return value;
    } catch (error) {
      try { this._emitAllFailed(key, error); } catch (hookError) {
        if (this.profile.hookErrorPolicy === 'propagate') throw hookError;
      }
      throw error;
    } finally {
      path.pop();
      resolving.delete(key);
    }
  }

  async resolveAsync(key, options = {}) {
    if (!this.profile.asyncGraph) {
      const value = this.resolve(key);
      return isThenable(value) ? await value : value;
    }
    return await this.makeAsync(key, options);
  }

  async resolveAsyncLegacy(key) {
    const value = this.resolve(key);
    return isThenable(value) ? await value : value;
  }

  async makeAsync(key, options = {}) {
    const active = this._resolutionALS.getStore();
    if (active) return await this._resolveAsyncInContext(key, active);

    const now = Date.now();
    const timeoutMs = Number(options.timeoutMs || 0);
    const deadline = Number(options.deadline || 0) || (timeoutMs > 0 ? now + timeoutMs : 0);
    const context = {
      root: key,
      path: [],
      resolving: new Set(),
      signal: options.signal || null,
      deadline,
      metadata: options.metadata || null,
    };

    const work = this._resolutionALS.run(context, () => this._resolveAsyncInContext(key, context));
    return await this._raceResolution(work, key, context);
  }

  _raceResolution(work, key, context) {
    const racers = [Promise.resolve(work)];
    let timer = null;
    let abortHandler = null;

    if (context.deadline > 0) {
      const remaining = Math.max(0, context.deadline - Date.now());
      racers.push(new Promise((_, reject) => {
        timer = setTimeout(() => reject(new ResolutionTimeoutError(key, remaining)), remaining);
        timer.unref?.();
      }));
    }

    if (context.signal) {
      racers.push(new Promise((_, reject) => {
        if (context.signal.aborted) {
          reject(createAbortError(key));
          return;
        }
        abortHandler = () => reject(createAbortError(key));
        context.signal.addEventListener('abort', abortHandler, { once: true });
      }));
    }

    return Promise.race(racers).finally(() => {
      if (timer) clearTimeout(timer);
      if (context.signal && abortHandler) {
        try { context.signal.removeEventListener('abort', abortHandler); } catch {}
      }
    });
  }

  _resolveSyncInContext(requestedKey, path, resolving) {
    let key = this._contextualKey(requestedKey, path);
    if (this._hasDeferredReservations) this._ensureDeferredSync(key);

    if (resolving.has(key)) throw new CircularDependencyError(path.concat([key]));

    const startedAt = this.metrics.start();
    const meta = { created: false, cacheHit: false };
    resolving.add(key);
    path.push(key);

    try {
      this._emitAllResolving(key);
      const interceptors = this._hasInterceptors ? this._interceptors.get(key) : null;
      let value;

      if (!interceptors || interceptors.length === 0) {
        value = this._resolveCoreSync(key, meta);
      } else {
        let index = -1;
        const perform = () => this._resolveCoreSync(key, meta);
        const next = () => {
          index++;
          if (index >= interceptors.length) return perform();
          const record = interceptors[index];
          if (record.async && !this.profile.allowPromiseInSyncResolution) {
            throw new AsyncResolutionRequiredError(key, 'interception');
          }
          return record.fn(key, next, this);
        };
        value = next();
      }

      if (!this.profile.allowPromiseInSyncResolution && isThenable(value)) {
        throw new AsyncResolutionRequiredError(key);
      }

      this._emitAllResolved(key, value);
      this.metrics.resolved(key, startedAt, meta);
      return value;
    } catch (error) {
      try { this._emitAllFailed(key, error); } catch (hookError) {
        if (this.profile.hookErrorPolicy === 'propagate') throw hookError;
      }
      this.metrics.failed(key, startedAt, error);
      throw error;
    } finally {
      path.pop();
      resolving.delete(key);
    }
  }

  async _resolveAsyncInContext(requestedKey, context) {
    this._assertResolutionActive(context, requestedKey);
    const key = this._contextualKey(requestedKey, context.path);
    if (this._hasDeferredReservations) await this._ensureDeferredAsync(key, context);
    this._assertResolutionActive(context, key);

    if (context.resolving.has(key)) throw new CircularDependencyError(context.path.concat([key]));

    const startedAt = this.metrics.start();
    const meta = { created: false, cacheHit: false };
    context.resolving.add(key);
    context.path.push(key);

    try {
      this._emitAllResolving(key);
      const interceptors = this._hasInterceptors ? this._interceptors.get(key) : null;
      let value;

      if (!interceptors || interceptors.length === 0) {
        value = await this._resolveCoreAsync(key, context, meta);
      } else {
        let index = -1;
        const perform = () => this._resolveCoreAsync(key, context, meta);
        const next = async () => {
          index++;
          if (index >= interceptors.length) return await perform();
          return await interceptors[index].fn(key, next, this, context);
        };
        value = await next();
      }

      this._emitAllResolved(key, value);
      this.metrics.resolved(key, startedAt, meta);
      return value;
    } catch (error) {
      try { this._emitAllFailed(key, error); } catch (hookError) {
        if (this.profile.hookErrorPolicy === 'propagate') throw hookError;
      }
      this.metrics.failed(key, startedAt, error);
      throw error;
    } finally {
      context.path.pop();
      context.resolving.delete(key);
    }
  }

  _contextualKey(requestedKey, path) {
    let key = this.canonicalKey(requestedKey);
    if (!this._hasContextual || path.length === 0) return key;

    const parent = path[path.length - 1];
    const map = this._contextual.get(parent);
    if (!map) return key;

    const target = map.has(key) ? map.get(key) : map.get(requestedKey);
    if (target === undefined) return key;

    if (target && target.__rawnodeContextualFactory === true) return target;
    return this.canonicalKey(target);
  }

  /**
   * V1 internal compatibility shim. Some first-party extensions historically
   * called this underscored method directly, so keep it as a stable alias.
   */
  _resolveCore(key) {
    return this._resolveCoreSync(key, { created: false, cacheHit: false });
  }

  /** V1 internal compatibility alias. */
  _createFromEntry(serviceKey, entry) {
    return this._createFromEntrySync(serviceKey, entry);
  }

  /** V1 internal compatibility alias. */
  _instantiateWithDeps(Ctor, dependencyKeys) {
    return this._instantiateWithDepsSync(Ctor, dependencyKeys);
  }

  /** V1 internal compatibility alias. */
  _applyInjections(serviceKey, instance) {
    const meta = this._injectionMetaForService(serviceKey, instance);
    if (meta) this._applyInjectionMetaSync(instance, meta);
  }

  /** V1 internal compatibility alias. */
  _applyDecorators(key, instance) {
    return this._applyDecoratorsSync(key, instance);
  }

  _resolveCoreFast(key) {
    if (key && key.__rawnodeContextualFactory === true) {
      const value = key.factory(this);
      if (isThenable(value) && !this.profile.allowPromiseInSyncResolution) {
        throw new AsyncResolutionRequiredError('[contextual factory]');
      }
      return value;
    }

    const entry = this.services.get(key);
    if (!entry) {
      if (this.parent && this.parent.has(key)) return this.parent.resolve(key);
      this.eventEmitter.emit('preAutowire', key);
      const definition = this._getAutowireDefinition(key);
      let instance = definition.kind === 'class'
        ? this._instantiateWithDepsSync(definition.value, definition.deps, definition.hasDependencyDescriptors)
        : definition.value;
      instance = this._finalizeEntrySync(key, instance, definition);
      this.eventEmitter.emit('postAutowire', key, instance);
      return instance;
    }

    if (entry.scope === 'singleton') {
      if (this.profile.cacheFinalizedSingletons && entry.finalized === true) {
        return entry.finalizedInstance;
      }

      let raw;
      if (hasOwn(entry, 'instance')) raw = entry.instance;
      else {
        raw = this._createFromEntrySync(key, entry);
        entry.instance = raw;
      }

      if (this.profile.cacheFinalizedSingletons) {
        const finalized = this._finalizeEntrySync(key, raw, entry);
        entry.finalizedInstance = finalized;
        entry.finalized = true;
        if (entry.disposer || entry.autoDispose || this.profile.autoDispose) {
          this._registerDisposableForScopeOrSingleton(key, finalized, entry, null);
        }
        return finalized;
      }

      const finalized = this._finalizeEntrySync(key, raw, entry);
      if (entry.disposer || entry.autoDispose || this.profile.autoDispose) {
        this._registerDisposableForScopeOrSingleton(key, raw, entry, null);
      }
      return finalized;
    }

    if (entry.scope !== 'transient') {
      const store = this._scopeForBinding(entry.scope, key);
      if (this.profile.cacheFinalizedSingletons) {
        if (store.has(key)) return store.get(key);
        let instance = this._createFromEntrySync(key, entry);
        instance = this._finalizeEntrySync(key, instance, entry);
        store.set(key, instance);
        if (entry.disposer || entry.autoDispose || this.profile.autoDispose) {
          this._registerDisposableForScopeOrSingleton(key, instance, entry, store);
        }
        return instance;
      }

      let raw;
      if (store.has(key)) raw = store.get(key);
      else {
        raw = this._createFromEntrySync(key, entry);
        store.set(key, raw);
        if (entry.disposer || entry.autoDispose || this.profile.autoDispose) {
          this._registerDisposableForScopeOrSingleton(key, raw, entry, store);
        }
      }
      return this._finalizeEntrySync(key, raw, entry);
    }

    let instance = this._createFromEntrySync(key, entry);
    instance = this._finalizeEntrySync(key, instance, entry);
    if (entry.disposer || entry.autoDispose || this.profile.autoDispose) {
      this._registerDisposableForScopeOrSingleton(key, instance, entry, null);
    }
    return instance;
  }

  _resolveCoreSync(key, meta) {
    if (key && key.__rawnodeContextualFactory === true) {
      const value = key.factory(this);
      if (isThenable(value) && !this.profile.allowPromiseInSyncResolution) {
        throw new AsyncResolutionRequiredError('[contextual factory]');
      }
      return value;
    }

    const entry = this.services.get(key);
    if (!entry) {
      if (this.parent && this.parent.has(key)) {
        meta.cacheHit = true;
        return this.parent.resolve(key);
      }
      this.eventEmitter.emit('preAutowire', key);
      const def = this._getAutowireDefinition(key);
      let instance = def.kind === 'class'
        ? this._instantiateWithDepsSync(def.value, def.deps, def.hasDependencyDescriptors)
        : def.value;
      meta.created = def.kind === 'class';
      instance = this._finalizeEntrySync(key, instance, def);
      this.eventEmitter.emit('postAutowire', key, instance);
      return instance;
    }

    if (entry.scope === 'singleton') {
      return this._resolveSingletonSync(key, entry, meta);
    }

    if (entry.scope !== 'transient') {
      return this._resolveScopedSync(key, entry, meta);
    }

    let instance = this._createFromEntrySync(key, entry);
    meta.created = entry.kind !== 'value';
    instance = this._finalizeEntrySync(key, instance, entry);
    this._registerDisposableForScopeOrSingleton(key, instance, entry, null);
    return instance;
  }

  _resolveSingletonSync(key, entry, meta) {
    if (this.profile.cacheFinalizedSingletons && entry.finalized === true) {
      meta.cacheHit = true;
      return entry.finalizedInstance;
    }

    const existed = hasOwn(entry, 'instance');
    let raw;
    if (existed) {
      raw = entry.instance;
      meta.cacheHit = true;
    } else {
      raw = this._createFromEntrySync(key, entry);
      entry.instance = raw;
      meta.created = true;
    }

    if (this.profile.cacheFinalizedSingletons) {
      const finalized = this._finalizeEntrySync(key, raw, entry);
      entry.finalizedInstance = finalized;
      entry.finalized = true;
      this._registerDisposableForScopeOrSingleton(key, finalized, entry, null);
      return finalized;
    }

    const finalized = this._finalizeEntrySync(key, raw, entry);
    this._registerDisposableForScopeOrSingleton(key, raw, entry, null);
    return finalized;
  }

  _resolveScopedSync(key, entry, meta) {
    const store = this._scopeForBinding(entry.scope, key);

    if (this.profile.cacheFinalizedSingletons) {
      if (store.has(key)) {
        meta.cacheHit = true;
        return store.get(key);
      }
      let instance = this._createFromEntrySync(key, entry);
      meta.created = true;
      instance = this._finalizeEntrySync(key, instance, entry);
      store.set(key, instance);
      this._registerDisposableForScopeOrSingleton(key, instance, entry, store);
      return instance;
    }

    let raw;
    if (store.has(key)) {
      raw = store.get(key);
      meta.cacheHit = true;
    } else {
      raw = this._createFromEntrySync(key, entry);
      store.set(key, raw);
      meta.created = true;
      this._registerDisposableForScopeOrSingleton(key, raw, entry, store);
    }
    return this._finalizeEntrySync(key, raw, entry);
  }

  async _resolveCoreAsync(key, context, meta) {
    this._assertResolutionActive(context, key);

    if (key && key.__rawnodeContextualFactory === true) {
      return await key.factory(this, context);
    }

    const entry = this.services.get(key);
    if (!entry) {
      if (this.parent && this.parent.has(key)) {
        meta.cacheHit = true;
        return await this.parent.makeAsync(key, {
          signal: context.signal,
          deadline: context.deadline,
          metadata: context.metadata,
        });
      }
      this.eventEmitter.emit('preAutowire', key);
      const def = this._getAutowireDefinition(key);
      let instance = def.kind === 'class'
        ? await this._instantiateWithDepsAsync(def.value, def.deps, context, def.hasDependencyDescriptors)
        : def.value;
      meta.created = def.kind === 'class';
      instance = await this._finalizeEntryAsync(key, instance, context, def);
      this.eventEmitter.emit('postAutowire', key, instance);
      return instance;
    }

    if (entry.scope === 'singleton') {
      return await this._resolveSingletonAsync(key, entry, context, meta);
    }

    if (entry.scope !== 'transient') {
      return await this._resolveScopedAsync(key, entry, context, meta);
    }

    let instance = await this._createFromEntryAsync(key, entry, context);
    meta.created = entry.kind !== 'value';
    instance = await this._finalizeEntryAsync(key, instance, context, entry);
    this._registerDisposableForScopeOrSingleton(key, instance, entry, null);
    return instance;
  }

  async _resolveSingletonAsync(key, entry, context, meta) {
    if (this.profile.cacheFinalizedSingletons && entry.finalized === true) {
      meta.cacheHit = true;
      return entry.finalizedInstance;
    }

    if (entry.creationPromise) {
      meta.cacheHit = true;
      return await entry.creationPromise;
    }

    const existed = hasOwn(entry, 'instance');
    if (existed && !this.profile.cacheFinalizedSingletons) {
      meta.cacheHit = true;
      return await this._finalizeEntryAsync(key, await entry.instance, context, entry);
    }

    entry.creationPromise = (async () => {
      try {
        let raw;
        if (hasOwn(entry, 'instance')) raw = await entry.instance;
        else {
          raw = await this._createFromEntryAsync(key, entry, context);
          entry.instance = raw;
          meta.created = true;
        }

        const finalized = await this._finalizeEntryAsync(key, raw, context, entry);
        if (this.profile.cacheFinalizedSingletons) {
          entry.finalizedInstance = finalized;
          entry.finalized = true;
        }
        this._registerDisposableForScopeOrSingleton(
          key,
          this.profile.cacheFinalizedSingletons ? finalized : raw,
          entry,
          null,
        );
        return finalized;
      } catch (error) {
        if (entry.kind !== 'value') {
          delete entry.instance;
          entry.finalized = false;
          delete entry.finalizedInstance;
        }
        throw error;
      } finally {
        delete entry.creationPromise;
      }
    })();

    return await entry.creationPromise;
  }

  async _resolveScopedAsync(key, entry, context, meta) {
    const store = this._scopeForBinding(entry.scope, key);
    let promiseMap = this._scopeCreationPromises.get(store);
    if (!promiseMap) {
      promiseMap = new Map();
      this._scopeCreationPromises.set(store, promiseMap);
    }

    if (this.profile.cacheFinalizedSingletons && store.has(key)) {
      meta.cacheHit = true;
      return store.get(key);
    }

    if (promiseMap.has(key)) {
      meta.cacheHit = true;
      return await promiseMap.get(key);
    }

    if (!this.profile.cacheFinalizedSingletons && store.has(key)) {
      meta.cacheHit = true;
      return await this._finalizeEntryAsync(key, await store.get(key), context, entry);
    }

    const promise = (async () => {
      try {
        let raw = await this._createFromEntryAsync(key, entry, context);
        meta.created = true;
        if (!this.profile.cacheFinalizedSingletons) store.set(key, raw);
        const finalized = await this._finalizeEntryAsync(key, raw, context, entry);
        if (this.profile.cacheFinalizedSingletons) store.set(key, finalized);
        this._registerDisposableForScopeOrSingleton(
          key,
          this.profile.cacheFinalizedSingletons ? finalized : raw,
          entry,
          store,
        );
        return finalized;
      } catch (error) {
        store.delete(key);
        throw error;
      } finally {
        promiseMap.delete(key);
      }
    })();

    promiseMap.set(key, promise);
    return await promise;
  }

  _createFromEntrySync(key, entry) {
    if (entry.async && !this.profile.allowPromiseInSyncResolution) {
      throw new AsyncResolutionRequiredError(key, 'factory creation');
    }

    switch (entry.kind) {
      case 'value':
        return entry.instance;
      case 'class':
        return this._instantiateWithDepsSync(entry.ctor, entry.deps, entry.hasDependencyDescriptors);
      case 'factory':
      default:
        return entry.factory(this);
    }
  }

  async _createFromEntryAsync(key, entry, context) {
    this._assertResolutionActive(context, key);
    switch (entry.kind) {
      case 'value':
        return await entry.instance;
      case 'class':
        return await this._instantiateWithDepsAsync(entry.ctor, entry.deps, context, entry.hasDependencyDescriptors);
      case 'factory':
      default:
        return await entry.factory(this, context);
    }
  }

  _getAutowireDefinition(serviceKey) {
    let definition = this._autowireCache.get(serviceKey);
    if (definition) return definition;

    let moduleValue;
    if (typeof serviceKey === 'function' || (typeof serviceKey === 'object' && serviceKey !== null)) {
      moduleValue = serviceKey;
    } else {
      try {
        moduleValue = this.use(serviceKey);
      } catch (error) {
        throw new MissingServiceError(serviceKey, error);
      }
    }

    const type = typeof moduleValue;
    if (type === 'function') {
      const deps = normalizeDeps(moduleValue.dependencies);
      definition = {
        kind: 'class',
        value: moduleValue,
        deps,
        hasDependencyDescriptors: hasDependencyDescriptors(deps),
        _finalizationCtor: null,
        _finalizationInjectionVersion: -1,
        _finalizationInjection: null,
        _finalizationNoop: false,
      };
    } else if (type === 'object' && moduleValue !== null) {
      definition = {
        kind: 'object',
        value: moduleValue,
        deps: null,
        _finalizationCtor: null,
        _finalizationInjectionVersion: -1,
        _finalizationInjection: null,
        _finalizationNoop: false,
      };
    } else {
      throw new MissingServiceError(serviceKey);
    }

    this._autowireCache.set(serviceKey, definition);
    return definition;
  }

  _instantiateWithDepsSync(Ctor, depKeys, descriptors = null) {
    const deps = depKeys && depKeys.length ? depKeys : EMPTY_ARR;
    const descriptorAware = descriptors === null ? hasDependencyDescriptors(deps) : descriptors === true;

    if (!descriptorAware) {
      switch (deps.length) {
        case 0: return new Ctor();
        case 1: return new Ctor(this.resolve(deps[0]));
        case 2: return new Ctor(this.resolve(deps[0]), this.resolve(deps[1]));
        case 3: return new Ctor(this.resolve(deps[0]), this.resolve(deps[1]), this.resolve(deps[2]));
        case 4: return new Ctor(
          this.resolve(deps[0]),
          this.resolve(deps[1]),
          this.resolve(deps[2]),
          this.resolve(deps[3]),
        );
        default: {
          const args = new Array(deps.length);
          for (let i = 0; i < deps.length; i++) args[i] = this.resolve(deps[i]);
          return new Ctor(...args);
        }
      }
    }

    switch (deps.length) {
      case 0:
        return new Ctor();
      case 1: {
        const d0 = deps[0];
        return new Ctor(isDependencyDescriptor(d0) ? this._resolveDependencySync(d0) : this.resolve(d0));
      }
      case 2: {
        const d0 = deps[0];
        const d1 = deps[1];
        return new Ctor(
          isDependencyDescriptor(d0) ? this._resolveDependencySync(d0) : this.resolve(d0),
          isDependencyDescriptor(d1) ? this._resolveDependencySync(d1) : this.resolve(d1),
        );
      }
      case 3: {
        const d0 = deps[0];
        const d1 = deps[1];
        const d2 = deps[2];
        return new Ctor(
          isDependencyDescriptor(d0) ? this._resolveDependencySync(d0) : this.resolve(d0),
          isDependencyDescriptor(d1) ? this._resolveDependencySync(d1) : this.resolve(d1),
          isDependencyDescriptor(d2) ? this._resolveDependencySync(d2) : this.resolve(d2),
        );
      }
      case 4: {
        const d0 = deps[0];
        const d1 = deps[1];
        const d2 = deps[2];
        const d3 = deps[3];
        return new Ctor(
          isDependencyDescriptor(d0) ? this._resolveDependencySync(d0) : this.resolve(d0),
          isDependencyDescriptor(d1) ? this._resolveDependencySync(d1) : this.resolve(d1),
          isDependencyDescriptor(d2) ? this._resolveDependencySync(d2) : this.resolve(d2),
          isDependencyDescriptor(d3) ? this._resolveDependencySync(d3) : this.resolve(d3),
        );
      }
      default: {
        const args = new Array(deps.length);
        for (let i = 0; i < deps.length; i++) {
          const dependency = deps[i];
          args[i] = isDependencyDescriptor(dependency)
            ? this._resolveDependencySync(dependency)
            : this.resolve(dependency);
        }
        return new Ctor(...args);
      }
    }
  }

  async _instantiateWithDepsAsync(Ctor, depKeys, context, descriptors = null) {
    const deps = depKeys && depKeys.length ? depKeys : EMPTY_ARR;
    if (deps.length === 0) return new Ctor();
    const descriptorAware = descriptors === null ? hasDependencyDescriptors(deps) : descriptors === true;
    const args = new Array(deps.length);
    for (let i = 0; i < deps.length; i++) {
      this._assertResolutionActive(context, Ctor);
      args[i] = descriptorAware
        ? await this._resolveDependencyAsync(deps[i], context)
        : await this._resolveAsyncInContext(deps[i], context);
    }
    return new Ctor(...args);
  }

  _resolveDependencySync(dependency) {
    if (!isDependencyDescriptor(dependency)) return this.resolve(dependency);

    switch (dependency.kind) {
      case 'optional':
        try { return this.resolve(dependency.key); }
        catch (error) {
          if (error instanceof MissingServiceError) return dependency.fallback;
          throw error;
        }
      case 'lazy': {
        const resolver = () => this.resolve(dependency.key);
        resolver.async = (options) => this.makeAsync(dependency.key, options);
        return resolver;
      }
      case 'factory': {
        const resolver = () => this.resolve(dependency.key);
        resolver.async = (options) => this.makeAsync(dependency.key, options);
        return resolver;
      }
      case 'tagged':
        return this.tagged(dependency.tag);
      case 'config': {
        const config = this.resolve('config');
        return typeof config?.get === 'function' ? config.get(dependency.path, dependency.fallback) : dependency.fallback;
      }
      case 'scope-value': {
        const store = this.currentScope(dependency.scope || null);
        return store?.has(dependency.key) ? store.get(dependency.key) : dependency.fallback;
      }
      case 'forward-ref':
        return this.resolve(dependency.resolver());
      case 'literal':
        return dependency.value;
      default:
        throw new InvalidBindingError('[dependency]', `Unknown dependency descriptor '${String(dependency.kind)}'.`);
    }
  }

  async _resolveDependencyAsync(dependency, context) {
    if (!isDependencyDescriptor(dependency)) return await this._resolveAsyncInContext(dependency, context);

    switch (dependency.kind) {
      case 'optional':
        try { return await this._resolveAsyncInContext(dependency.key, context); }
        catch (error) {
          if (error instanceof MissingServiceError) return dependency.fallback;
          throw error;
        }
      case 'lazy': {
        const resolver = () => this.resolve(dependency.key);
        resolver.async = (options = {}) => this.makeAsync(dependency.key, {
          signal: options.signal || context.signal,
          deadline: options.deadline || context.deadline,
          metadata: options.metadata || context.metadata,
        });
        return resolver;
      }
      case 'factory': {
        const resolver = () => this.resolve(dependency.key);
        resolver.async = (options = {}) => this.makeAsync(dependency.key, {
          signal: options.signal || context.signal,
          deadline: options.deadline || context.deadline,
          metadata: options.metadata || context.metadata,
        });
        return resolver;
      }
      case 'tagged':
        return await this.taggedAsync(dependency.tag, {
          signal: context.signal,
          deadline: context.deadline,
          metadata: context.metadata,
        });
      case 'config': {
        const config = await this._resolveAsyncInContext('config', context);
        return typeof config?.get === 'function' ? config.get(dependency.path, dependency.fallback) : dependency.fallback;
      }
      case 'scope-value': {
        const store = this.currentScope(dependency.scope || null);
        return store?.has(dependency.key) ? store.get(dependency.key) : dependency.fallback;
      }
      case 'forward-ref':
        return await this._resolveAsyncInContext(dependency.resolver(), context);
      case 'literal':
        return dependency.value;
      default:
        throw new InvalidBindingError('[dependency]', `Unknown dependency descriptor '${String(dependency.kind)}'.`);
    }
  }

  _finalizeEntrySync(key, instance, cache) {
    if (!instance || (typeof instance !== 'object' && typeof instance !== 'function')) {
      return this._applyDecoratorsSync(key, instance);
    }

    const ctor = instance.constructor;
    if (
      cache &&
      cache._finalizationNoop === true &&
      cache._finalizationCtor === ctor &&
      cache._finalizationInjectionVersion === injectionMetadataVersion
    ) {
      return instance;
    }

    const decorators = this._decorators.get(key);
    const hasDecorators = !!(decorators && decorators.length);
    let injection;

    if (
      cache &&
      cache._finalizationCtor === ctor &&
      cache._finalizationInjectionVersion === injectionMetadataVersion
    ) {
      injection = cache._finalizationInjection;
    } else {
      injection = this._getInjectionMeta(ctor);
      if (cache) {
        cache._finalizationCtor = ctor;
        cache._finalizationInjectionVersion = injectionMetadataVersion;
        cache._finalizationInjection = injection;
      }
    }

    if (cache) cache._finalizationNoop = !injection && !hasDecorators;
    if (!injection && !hasDecorators) return instance;
    if (injection) this._applyInjectionMetaSync(instance, injection);
    return hasDecorators ? this._applyDecoratorsSync(key, instance) : instance;
  }

  async _finalizeEntryAsync(key, instance, context, cache) {
    if (!instance || (typeof instance !== 'object' && typeof instance !== 'function')) {
      return await this._applyDecoratorsAsync(key, instance, context);
    }

    const ctor = instance.constructor;
    if (
      cache &&
      cache._finalizationNoop === true &&
      cache._finalizationCtor === ctor &&
      cache._finalizationInjectionVersion === injectionMetadataVersion
    ) {
      return instance;
    }

    const decorators = this._decorators.get(key);
    const hasDecorators = !!(decorators && decorators.length);
    let injection;

    if (
      cache &&
      cache._finalizationCtor === ctor &&
      cache._finalizationInjectionVersion === injectionMetadataVersion
    ) {
      injection = cache._finalizationInjection;
    } else {
      injection = this._getInjectionMeta(ctor);
      if (cache) {
        cache._finalizationCtor = ctor;
        cache._finalizationInjectionVersion = injectionMetadataVersion;
        cache._finalizationInjection = injection;
      }
    }

    if (cache) cache._finalizationNoop = !injection && !hasDecorators;
    if (!injection && !hasDecorators) return instance;
    if (injection) await this._applyInjectionMetaAsync(instance, injection, context);
    return hasDecorators ? await this._applyDecoratorsAsync(key, instance, context) : instance;
  }

  _finalizeSync(key, instance) {
    const injection = this._injectionMetaForService(key, instance);
    const decorators = this._decorators.get(key);
    if (!injection && (!decorators || decorators.length === 0)) return instance;
    if (injection) this._applyInjectionMetaSync(instance, injection);
    return decorators && decorators.length ? this._applyDecoratorsSync(key, instance) : instance;
  }

  async _finalizeAsync(key, instance, context) {
    const injection = this._injectionMetaForService(key, instance);
    const decorators = this._decorators.get(key);
    if (!injection && (!decorators || decorators.length === 0)) return instance;
    if (injection) await this._applyInjectionMetaAsync(instance, injection, context);
    return decorators && decorators.length
      ? await this._applyDecoratorsAsync(key, instance, context)
      : instance;
  }

  _injectionMetaForService(key, instance) {
    if (!instance || (typeof instance !== 'object' && typeof instance !== 'function')) return null;
    const ctor = instance.constructor;
    const cached = this._injectionServiceCache.get(key);
    if (cached && cached.ctor === ctor) return cached.meta;
    const meta = this._getInjectionMeta(ctor);
    this._injectionServiceCache.set(key, { ctor, meta });
    return meta;
  }

  _getInjectionMeta(ctor) {
    if (!ctor || typeof ctor !== 'function') return null;
    const cached = this._injectionMetaCache.get(ctor);
    if (cached && cached.version === injectionMetadataVersion) return cached.meta;

    const chain = [];
    let current = ctor;
    while (current && current !== Function.prototype) {
      chain.unshift(current);
      current = Object.getPrototypeOf(current);
    }

    const props = new Map();
    const methods = new Map();
    for (const currentCtor of chain) {
      const meta = injectionMetadata.get(currentCtor);
      if (!meta) continue;
      for (const [property, dep] of meta.props) props.set(property, dep);
      for (const [method, dep] of meta.methods) methods.set(method, dep);
    }

    const result = props.size || methods.size
      ? { propsPairs: Array.from(props), methodPairs: Array.from(methods) }
      : null;
    this._injectionMetaCache.set(ctor, {
      version: injectionMetadataVersion,
      meta: result,
    });
    return result;
  }

  _applyInjectionsSync(instance) {
    const meta = this._getInjectionMeta(instance?.constructor);
    if (meta) this._applyInjectionMetaSync(instance, meta);
  }

  _applyInjectionMetaSync(instance, meta) {
    for (const [property, dependency] of meta.propsPairs) {
      instance[property] = this._resolveDependencySync(dependency);
    }
    for (const [method, dependency] of meta.methodPairs) {
      const fn = instance[method];
      if (typeof fn === 'function') fn.call(instance, this._resolveDependencySync(dependency));
    }
  }

  async _applyInjectionsAsync(instance, context) {
    const meta = this._getInjectionMeta(instance?.constructor);
    if (meta) await this._applyInjectionMetaAsync(instance, meta, context);
  }

  async _applyInjectionMetaAsync(instance, meta, context) {
    for (const [property, dependency] of meta.propsPairs) {
      instance[property] = await this._resolveDependencyAsync(dependency, context);
    }
    for (const [method, dependency] of meta.methodPairs) {
      const fn = instance[method];
      if (typeof fn === 'function') fn.call(instance, await this._resolveDependencyAsync(dependency, context));
    }
  }

  _applyDecoratorsSync(key, instance) {
    const decorators = this._decorators.get(key);
    if (!decorators || decorators.length === 0) return instance;
    let value = instance;

    for (const decorator of decorators) {
      if (decorator.once) {
        const cache = value && (typeof value === 'object' || typeof value === 'function')
          ? decorator.objectCache
          : decorator.primitiveCache;
        if (cache.has(value)) {
          value = cache.get(value);
          continue;
        }
        const output = decorator.fn(value, this);
        if (isThenable(output) && !this.profile.allowPromiseInSyncResolution) {
          throw new AsyncResolutionRequiredError(key, 'decoration');
        }
        cache.set(value, output);
        value = output;
        continue;
      }

      value = decorator.fn(value, this);
      if (isThenable(value) && !this.profile.allowPromiseInSyncResolution) {
        throw new AsyncResolutionRequiredError(key, 'decoration');
      }
    }
    return value;
  }

  async _applyDecoratorsAsync(key, instance, context) {
    const decorators = this._decorators.get(key);
    if (!decorators || decorators.length === 0) return instance;
    let value = instance;

    for (const decorator of decorators) {
      this._assertResolutionActive(context, key);
      if (decorator.once) {
        const cache = value && (typeof value === 'object' || typeof value === 'function')
          ? decorator.objectCache
          : decorator.primitiveCache;
        if (cache.has(value)) {
          value = cache.get(value);
          continue;
        }
        const output = await decorator.fn(value, this, context);
        cache.set(value, output);
        value = output;
      } else {
        value = await decorator.fn(value, this, context);
      }
    }
    return value;
  }

  _assertResolutionActive(context, key) {
    if (!context) return;
    if (context.signal?.aborted) throw createAbortError(key);
    if (context.deadline > 0 && Date.now() >= context.deadline) {
      throw new ResolutionTimeoutError(key, Math.max(0, context.deadline - Date.now()));
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Method invocation                                                       */
  /* ---------------------------------------------------------------------- */

  call(target, method = null, overrides = {}, options = {}) {
    const invocation = this._normalizeInvocation(target, method, overrides, options);
    const args = invocation.dependencies.map((dep) => {
      const override = this._lookupOverride(invocation.overrides, dep);
      return override !== MISSING ? override : this._resolveDependencySync(dep);
    });
    return invocation.fn.apply(invocation.thisArg, [...args, ...invocation.runtimeArgs]);
  }

  async callAsync(target, method = null, overrides = {}, options = {}) {
    const invocation = this._normalizeInvocation(target, method, overrides, options);
    const args = [];
    for (const dependency of invocation.dependencies) {
      const override = this._lookupOverride(invocation.overrides, dependency);
      args.push(
        override !== MISSING
          ? override
          : await this.resolveDependencyAsync(dependency, invocation.options),
      );
    }
    return await invocation.fn.apply(invocation.thisArg, [...args, ...invocation.runtimeArgs]);
  }

  async resolveDependencyAsync(dependency, options = {}) {
    if (!isDependencyDescriptor(dependency)) return await this.makeAsync(dependency, options);

    const active = this._resolutionALS.getStore();
    if (active) return await this._resolveDependencyAsync(dependency, active);

    const now = Date.now();
    const timeoutMs = Number(options.timeoutMs || 0);
    const context = {
      root: dependency,
      path: [],
      resolving: new Set(),
      signal: options.signal || null,
      deadline: Number(options.deadline || 0) || (timeoutMs > 0 ? now + timeoutMs : 0),
      metadata: options.metadata || null,
    };

    const work = this._resolutionALS.run(
      context,
      () => this._resolveDependencyAsync(dependency, context),
    );
    return await this._raceResolution(work, dependency, context);
  }

  _normalizeInvocation(target, method, overrides, options) {
    let fn;
    let thisArg = null;
    let methodName = null;

    if (typeof method === 'string' || typeof method === 'symbol') {
      methodName = method;
      thisArg = target;
      fn = target?.[method];
    } else {
      options = overrides || {};
      overrides = method || {};
      fn = target;
    }

    if (typeof fn !== 'function') throw new TypeError('call()/callAsync() target must be a function or method.');

    const dependencies = normalizeDeps(
      options.dependencies
      ?? fn.dependencies
      ?? fn.inject
      ?? (methodName != null ? target?.constructor?.methodDependencies?.[methodName] : null),
    );

    return {
      fn,
      thisArg,
      dependencies,
      overrides: overrides || {},
      runtimeArgs: asArray(options.args),
      options,
    };
  }

  _lookupOverride(overrides, dependency) {
    if (overrides instanceof Map) return overrides.has(dependency) ? overrides.get(dependency) : MISSING;
    if (!overrides || typeof overrides !== 'object') return MISSING;
    if (hasOwn(overrides, dependency)) return overrides[dependency];
    const name = describeServiceKey(dependency);
    return hasOwn(overrides, name) ? overrides[name] : MISSING;
  }

  /* ---------------------------------------------------------------------- */
  /* Disposal                                                                */
  /* ---------------------------------------------------------------------- */

  _registerDisposableForScopeOrSingleton(key, instance, entry, scopeStore) {
    const disposer = this._makeDisposer(instance, entry);
    if (!disposer) return;

    if (instance && (typeof instance === 'object' || typeof instance === 'function')) {
      if (this._registeredDisposableObjects.has(instance)) return;
      this._registeredDisposableObjects.add(instance);
    }

    const record = { key, instance, dispose: disposer };
    const activeStore = scopeStore || (entry.scope === 'transient' ? this.currentScope() : null);
    if (activeStore && getScopeMeta(activeStore)) registerScopeDisposer(activeStore, record);
    else if (entry.scope === 'singleton') this._singletonDisposers.push(record);
  }

  _makeDisposer(instance, entry) {
    const explicit = entry.disposer;
    if (typeof explicit === 'function') {
      return (reason) => explicit(instance, reason, this);
    }
    if ((typeof explicit === 'string' || typeof explicit === 'symbol') && typeof instance?.[explicit] === 'function') {
      return (reason) => instance[explicit](reason);
    }

    if (!(entry.autoDispose || this.profile.autoDispose)) return null;

    const candidates = [
      Symbol.asyncDispose,
      Symbol.dispose,
      'dispose',
      'close',
      'destroy',
    ].filter(Boolean);

    for (const method of candidates) {
      if (typeof instance?.[method] === 'function') return (reason) => instance[method](reason);
    }
    return null;
  }

  async _disposeInstance(key, instance, entry, reason) {
    const disposer = this._makeDisposer(instance, entry);
    if (disposer) await disposer(reason);
  }

  async disposeSingletons(options = {}) {
    const errors = [];
    for (let i = this._singletonDisposers.length - 1; i >= 0; i--) {
      const record = this._singletonDisposers[i];
      try { await record.dispose(options.reason || 'container-shutdown'); }
      catch (error) { errors.push({ key: record.key, error }); }
    }
    this._singletonDisposers.length = 0;

    if (options.clear !== false) {
      for (const entry of this.services.values()) {
        if (entry.scope !== 'singleton' || entry.kind === 'value') continue;
        delete entry.instance;
        delete entry.finalizedInstance;
        entry.finalized = false;
      }
    }

    if (errors.length && options.throwOnError !== false) throw new DisposalAggregateError(errors);
    return errors;
  }

  async dispose(options = {}) {
    if (this._disposed) return [];
    this._disposed = true;
    const errors = [];

    try { await this.teardownPlugins(); }
    catch (error) { errors.push({ phase: 'plugins', error }); }

    try {
      const providerErrors = await this.teardownProviders({ throwOnError: false });
      errors.push(...providerErrors.map((item) => ({ phase: 'providers', ...item })));
    } catch (error) {
      errors.push({ phase: 'providers', error });
    }

    try {
      const singletonErrors = await this.disposeSingletons({ throwOnError: false });
      errors.push(...singletonErrors.map((item) => ({ phase: 'singletons', ...item })));
    } catch (error) {
      errors.push({ phase: 'singletons', error });
    }

    if (errors.length && options.throwOnError !== false) throw new DisposalAggregateError(errors);
    return errors;
  }

  async close(options = {}) { return await this.dispose(options); }

  async teardownPlugins() {
    const names = Array.from(this._plugins.keys()).reverse();
    const errors = [];
    for (const name of names) {
      try { await this.removePlugin(name); }
      catch (error) { errors.push({ name, error }); }
    }
    if (errors.length) throw new DisposalAggregateError(errors, 'One or more plugins failed to shut down.');
  }

  /* ---------------------------------------------------------------------- */
  /* Provider lifecycle                                                      */
  /* ---------------------------------------------------------------------- */

  registerProvider(provider, metadata = null) {
    if (!provider || this._providers.includes(provider)) return this;
    this._providers.push(provider);
    this._providerStates.set(provider, {
      state: metadata?.initialState || 'registered',
      metadata,
      error: null,
      initializedAt: metadata?.initialState === 'initialized' ? Date.now() : null,
      bootedAt: metadata?.initialState === 'ready' ? Date.now() : null,
      stoppedAt: null,
    });
    return this;
  }

  unregisterProvider(provider) {
    const index = this._providers.indexOf(provider);
    if (index === -1) return false;
    this._providers.splice(index, 1);
    this._providerStates.delete(provider);
    this._initialized = false;
    this._booted = false;
    this._initPromise = null;
    this._bootPromise = null;
    return true;
  }

  providerState(provider) {
    const state = this._providerStates.get(provider);
    return state ? { ...state } : null;
  }

  markProviderState(provider, stateName, error = null) {
    const state = this._providerStates.get(provider);
    if (!state) return false;
    state.state = stateName;
    state.error = error;
    if (stateName === 'initialized') state.initializedAt = Date.now();
    if (stateName === 'ready') state.bootedAt = Date.now();
    if (stateName === 'stopped') state.stoppedAt = Date.now();
    return true;
  }

  getProviders() { return this._providers.slice(); }

  async initProviders(options = {}) {
    if (this._initialized) return;
    if (this._initPromise) return await this._initPromise;

    this._initPromise = (async () => {
      await this._emitAsync('initializing');
      for (const provider of this._providers) {
        const state = this._providerStates.get(provider);
        if (state?.state === 'initialized' || state?.state === 'ready') continue;
        const name = provider.constructor?.name || 'Provider';
        if (state) state.state = 'initializing';
        await this._emitAsync('providerInitializing', name, provider);
        try {
          if (typeof provider.init === 'function') await provider.init(options.context || null);
          if (state) {
            state.state = 'initialized';
            state.initializedAt = Date.now();
          }
          await this._emitAsync('providerInitialized', name, provider);
        } catch (error) {
          if (state) { state.state = 'failed'; state.error = error; }
          throw error;
        }
      }
      this._initialized = true;
      await this._emitAsync('initialized');
    })().catch((error) => {
      this._initialized = false;
      this._initPromise = null;
      throw error;
    });

    return await this._initPromise;
  }

  async bootProviders(options = {}) {
    if (this._booted) return;
    if (this._bootPromise) return await this._bootPromise;

    this._bootPromise = (async () => {
      if (!this._initialized) await this.initProviders(options);

      for (const provider of this._providers) {
        const state = this._providerStates.get(provider);
        if (state?.state === 'ready') continue;
        const name = provider.constructor?.name || 'Provider';
        if (state) state.state = 'booting';
        await this._emitAsync('booting', name, provider);
        try {
          if (typeof provider.boot === 'function') await provider.boot(options.context || null);
          if (state) {
            state.state = 'ready';
            state.bootedAt = Date.now();
          }
          await this._emitAsync('booted', name, provider);
        } catch (error) {
          if (state) { state.state = 'failed'; state.error = error; }
          throw error;
        }
      }
      this._booted = true;
    })().catch((error) => {
      this._booted = false;
      this._bootPromise = null;
      throw error;
    });

    return await this._bootPromise;
  }

  async teardownProviders(options = {}) {
    if (this._teardownPromise) return await this._teardownPromise;
    const stopOnError = options.stopOnError ?? (this.profile.name === 'v1');

    this._teardownPromise = (async () => {
      const errors = [];
      for (let i = this._providers.length - 1; i >= 0; i--) {
        const provider = this._providers[i];
        const state = this._providerStates.get(provider);
        if (state?.state === 'stopped') continue;
        const name = provider.constructor?.name || 'Provider';
        if (state) state.state = 'stopping';
        await this._emitAsync('tearingDown', name, provider);

        try {
          if (typeof provider.teardown === 'function') await provider.teardown(options.context || null);
          else if (typeof provider.shutdown === 'function') await provider.shutdown(options.context || null);
          if (state) {
            state.state = 'stopped';
            state.stoppedAt = Date.now();
          }
          await this._emitAsync('tornDown', name, provider);
        } catch (error) {
          if (state) { state.state = 'failed'; state.error = error; }
          errors.push({ provider: name, error });
          if (stopOnError) throw error;
        }
      }

      this._initialized = false;
      this._booted = false;
      this._initPromise = null;
      this._bootPromise = null;
      if (errors.length && options.throwOnError !== false) {
        throw new DisposalAggregateError(errors, 'One or more providers failed to tear down.');
      }
      return errors;
    })().finally(() => {
      this._teardownPromise = null;
    });

    return await this._teardownPromise;
  }

  async rollbackProviders(startIndex = 0, options = {}) {
    const errors = [];
    for (let i = this._providers.length - 1; i >= startIndex; i--) {
      const provider = this._providers[i];
      const name = provider.constructor?.name || 'Provider';
      try {
        if (typeof provider.teardown === 'function') await provider.teardown(options.context || null);
        else if (typeof provider.shutdown === 'function') await provider.shutdown(options.context || null);
      } catch (error) {
        errors.push({ provider: name, error });
      }
      this._providerStates.delete(provider);
    }
    this._providers.splice(startIndex);
    this._initialized = false;
    this._booted = false;
    this._initPromise = null;
    this._bootPromise = null;
    return errors;
  }

  /* ---------------------------------------------------------------------- */
  /* Registration transactions                                               */
  /* ---------------------------------------------------------------------- */

  snapshotRegistry() {
    const services = new Map();
    for (const [key, entry] of this.services) {
      services.set(key, {
        ...entry,
        deps: Array.isArray(entry.deps) ? entry.deps.slice() : entry.deps,
      });
    }

    const decorators = new Map();
    for (const [key, list] of this._decorators) decorators.set(key, list.slice());

    return {
      services,
      aliases: new Map(this.aliases),
      constants: new Map(this.constants),
      aliasOwners: new Map(this._aliasOwners),
      tags: cloneMapOfSets(this._tags),
      tagOwners: cloneContextual(this._tagOwners),
      contextual: cloneContextual(this._contextual),
      contextualOwners: cloneContextual(this._contextualOwners),
      interceptors: cloneMapOfArrays(this._interceptors),
      decorators,
      deferredReservations: new Map(this._deferredReservations),
      deferredMutationOwners: new Set(this._frozenMutationOwners),
      hasContextual: this._hasContextual,
      hasRequestScopeBindings: this._hasRequestScopeBindings,
      registryVersion: this._registryVersion,
      compiled: this._compiled,
      frozen: this._frozen,
    };
  }

  restoreRegistry(snapshot) {
    if (!snapshot) return this;
    this.services = snapshot.services;
    this.aliases = snapshot.aliases;
    this.constants = snapshot.constants;
    this._aliasOwners = snapshot.aliasOwners;
    this._tags = snapshot.tags;
    this._tagOwners = snapshot.tagOwners || new Map();
    this._contextual = snapshot.contextual;
    this._contextualOwners = snapshot.contextualOwners || new Map();
    this._interceptors = snapshot.interceptors;
    this._hasInterceptors = this._interceptors.size !== 0;
    this._decorators = snapshot.decorators;
    this._deferredReservations = snapshot.deferredReservations;
    this._hasDeferredReservations = this._deferredReservations.size !== 0;
    this._frozenMutationOwners = new Set(snapshot.deferredMutationOwners || []);
    this._hasContextual = snapshot.hasContextual;
    this._hasRequestScopeBindings = snapshot.hasRequestScopeBindings;
    this._registryVersion = snapshot.registryVersion;
    this._compiled = snapshot.compiled;
    this._frozen = snapshot.frozen;
    this._aliasCache.clear();
    this._autowireCache.clear();
    this._injectionServiceCache.clear();
    return this;
  }

  _commitRegistrationTransaction(snapshot) {
    if (!snapshot?.frozen) return;

    const validation = this.validate({
      validateMissingDependencies: this.profile.validateMissingDependencies,
      validateCaptiveDependencies: this.profile.validateCaptiveDependencies,
      throwOnError: false,
    });
    if (!validation.ok) {
      throw new AggregateError(validation.errors, 'Deferred provider registration failed container validation.');
    }

    // A frozen compiled graph remains frozen and compiled after an authorized
    // deferred provider fills its reserved slots.
    this._frozen = true;
    this._compiled = snapshot.compiled;
  }

  registrationTransaction(owner, callback) {
    if (typeof callback !== 'function') throw new TypeError('registrationTransaction(owner, callback) requires a function.');
    const snapshot = this.snapshotRegistry();
    const id = ownerId(owner);

    return this._ownerALS.run(id, () => {
      const rollback = (error) => {
        this.restoreRegistry(snapshot);
        throw error;
      };
      const commit = (value) => {
        try {
          this._commitRegistrationTransaction(snapshot);
          return value;
        } catch (error) {
          return rollback(error);
        }
      };

      try {
        const result = callback();
        return isThenable(result)
          ? Promise.resolve(result).then(commit, rollback)
          : commit(result);
      } catch (error) {
        return rollback(error);
      }
    });
  }

  registrationTransactionSync(owner, callback) {
    if (typeof callback !== 'function') throw new TypeError('registrationTransactionSync(owner, callback) requires a function.');
    const snapshot = this.snapshotRegistry();
    const id = ownerId(owner);

    return this._ownerALS.run(id, () => {
      try {
        const result = callback();
        if (isThenable(result)) {
          // Consume any later rejection after restoring the synchronous registry.
          Promise.resolve(result).catch(() => {});
          this.restoreRegistry(snapshot);
          throw new AsyncResolutionRequiredError(id || '[provider]', 'provider registration');
        }
        this._commitRegistrationTransaction(snapshot);
        return result;
      } catch (error) {
        this.restoreRegistry(snapshot);
        throw error;
      }
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Validation / compile / diagnostics                                      */
  /* ---------------------------------------------------------------------- */

  validate(options = {}) {
    const errors = [];
    const warnings = [];

    for (const alias of this.aliases.keys()) {
      try { this.canonicalKey(alias, 'canonical'); }
      catch (error) { errors.push(error); }
    }

    const validateMissing = options.validateMissingDependencies ?? this.profile.validateMissingDependencies;
    const validateScopes = options.validateCaptiveDependencies ?? this.profile.validateCaptiveDependencies;

    for (const [parentKey, entry] of this.services) {
      for (const dependency of entry.deps || EMPTY_ARR) {
        const info = this._validationDependencyInfo(dependency);
        if (!info.key || info.optional || info.external) continue;

        let dependencyKey;
        try { dependencyKey = this.canonicalKey(info.key, 'canonical'); }
        catch (error) { errors.push(error); continue; }

        const dependencyEntry = this.services.get(dependencyKey);
        const known = !!dependencyEntry
          || this._deferredReservations.has(dependencyKey)
          || typeof dependencyKey === 'function'
          || (typeof dependencyKey === 'object' && dependencyKey !== null)
          || !!this.parent?.has(dependencyKey);

        if (!known && validateMissing) {
          errors.push(new MissingServiceError(dependencyKey, null, { requiredBy: parentKey }));
        } else if (!known) {
          warnings.push({
            code: 'CONTAINER_DEPENDENCY_UNVERIFIED',
            service: parentKey,
            dependency: dependencyKey,
          });
        }

        if (validateScopes && dependencyEntry && this._isCaptiveScope(entry.scope, dependencyEntry.scope)) {
          errors.push(new ScopeViolationError(parentKey, entry.scope, dependencyKey, dependencyEntry.scope));
        }
      }
    }

    const result = {
      ok: errors.length === 0,
      errors,
      warnings,
      stats: {
        services: this.services.size,
        aliases: this.aliases.size,
        tags: this._tags.size,
        deferred: this._deferredReservations.size,
      },
    };

    if (!result.ok && options.throwOnError) {
      throw new AggregateError(errors, 'Container validation failed.');
    }
    return result;
  }

  _validationDependencyInfo(dependency) {
    if (!isDependencyDescriptor(dependency)) return { key: dependency, optional: false, external: false };
    if (dependency.kind === 'optional') return { key: dependency.key, optional: true, external: false };
    if (dependency.kind === 'lazy' || dependency.kind === 'factory') return { key: dependency.key, optional: false, external: false };
    if (dependency.kind === 'forward-ref') return { key: dependency.resolver(), optional: false, external: false };
    return { key: null, optional: false, external: true };
  }

  _isCaptiveScope(parentScope, dependencyScope) {
    if (parentScope === 'singleton') {
      return dependencyScope !== 'singleton' && dependencyScope !== 'transient';
    }
    if (parentScope === 'transient' || dependencyScope === 'transient' || dependencyScope === 'singleton') return false;

    const ranks = {
      tenant: 90,
      application: 100,
      request: 60,
      connection: 60,
      job: 60,
      command: 60,
      transaction: 30,
      message: 20,
      operation: 10,
      ...(this.options.scopeRanks || {}),
    };
    const parentRank = ranks[parentScope];
    const dependencyRank = ranks[dependencyScope];
    return Number.isFinite(parentRank) && Number.isFinite(dependencyRank) && parentRank > dependencyRank;
  }

  compile(options = {}) {
    const validation = this.validate({
      ...options,
      throwOnError: false,
    });
    if (!validation.ok) throw new AggregateError(validation.errors, 'Container compilation failed.');

    this._aliasCache.clear();
    for (const alias of this.aliases.keys()) this.canonicalKey(alias, 'canonical');
    this._compiled = true;
    this.eventEmitter.emit('compiled', validation);

    const freeze = options.freeze ?? this.profile.freezeAfterCompile;
    if (freeze) this.freeze();
    return validation;
  }

  freeze() {
    this._frozen = true;
    this.eventEmitter.emit('frozen');
    return this;
  }

  unfreeze() {
    if (this.profile.name === 'production' && this.options.allowProductionUnfreeze !== true) {
      throw new FrozenContainerError('unfreeze');
    }
    this._frozen = false;
    this.eventEmitter.emit('unfrozen');
    return this;
  }

  inspect(key = undefined) {
    return key === undefined ? this.inspector.snapshot() : this.inspector.show(key);
  }

  why(key) { return this.inspector.why(key); }
  graph() { return this.inspector.graph(); }
  graphDot() { return this.inspector.toDot(); }
  manifest() { return this.inspector.manifest(); }
  fingerprint() { return this.inspector.manifest().fingerprint; }
  metricsSnapshot() { return this.metrics.snapshot(); }
  prometheusMetrics() { return this.metrics.toPrometheus(); }

  health() {
    const failedProviders = [];
    for (const provider of this._providers) {
      const state = this._providerStates.get(provider);
      if (state?.state === 'failed') failedProviders.push({
        provider: provider.constructor?.name || 'Provider',
        error: state.error?.message || String(state.error),
      });
    }

    return {
      ok: failedProviders.length === 0 && !this._disposed,
      profile: this.profile.name,
      compiled: this._compiled,
      frozen: this._frozen,
      disposed: this._disposed,
      services: this.services.size,
      providers: this._providers.length,
      activeScopes: this._activeScopes.size,
      failedProviders,
    };
  }

  createChild(options = {}) {
    return new ServiceContainer(this.use, this.logger, {
      ...this.options,
      ...options,
      parent: this,
      profile: options.profile || this.profile,
      shareScopes: options.shareScopes !== false,
    });
  }
}
