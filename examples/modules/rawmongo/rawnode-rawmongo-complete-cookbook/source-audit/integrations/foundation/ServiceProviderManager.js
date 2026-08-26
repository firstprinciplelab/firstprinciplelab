'use strict';
// src/foundation/ServiceProviderManager.js

import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  AsyncResolutionRequiredError,
  DeferredProviderError,
  ProviderDependencyCycleError,
  ProviderDependencyMissingError,
} from './container/errors.js';
import { resolveCompatibilityProfile } from './compatibility/CompatibilityProfile.js';
import { ProviderManifest } from './providers/ProviderManifest.js';

function isThenable(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function toArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value.slice() : [value];
}

function providerReferenceId(ref) {
  if (ref == null) return null;
  if (typeof ref === 'string' || typeof ref === 'symbol') return ref;
  if (typeof ref === 'function') return ref.providerId || ref.id || ref.name || ref;
  return ref.id || ref.providerId || ref.name || ref.provider || null;
}

function compareDefinitions(a, b) {
  return (a.priority - b.priority) || (a._regIndex - b._regIndex);
}

function boundedSet(map, key, value, max) {
  if (!map.has(key) && map.size >= max) {
    const first = map.keys().next().value;
    if (first !== undefined) map.delete(first);
  }
  map.set(key, value);
}

export default class ServiceProviderManager extends EventEmitter {
  constructor(serviceContainer, environment = 'production', verbose = false, options = {}) {
    super();

    if (verbose && typeof verbose === 'object') {
      options = verbose;
      verbose = options.verbose || false;
    }

    this.setMaxListeners(options.maxListeners ?? 0);

    if (!serviceContainer) {
      throw new Error('ServiceProviderManager requires an instance of ServiceContainer.');
    }

    this.serviceContainer = serviceContainer;
    this.environment = environment;
    this.verbose = !!verbose;
    this.options = options || {};
    this.rootPath = path.resolve(this.options.rootPath || process.cwd());
    this.applicationProfile = this.options.applicationProfile || 'full';
    this.profile = resolveCompatibilityProfile(this.options.profile || serviceContainer.profile || 'v1');
    if (options.maxListeners == null && this.profile.name !== 'v1') this.setMaxListeners(100);

    this._providers = [];
    this._regCounter = 0;
    this._providerIdentitySet = new Set();
    this._providerById = new Map();
    this._deferredByService = new Map();
    this._deferredStates = new Map();
    this._loadedDeferredProviders = new Set();
    this.discoveryFailures = [];

    const maxMetricEntries = Math.max(32, Number(this.options.maxMetricEntries) || 2048);
    this._maxMetricEntries = maxMetricEntries;
    this.metrics = {
      serviceResolveTimes: new Map(),
      serviceStats: new Map(),
      failedServices: new Map(),
      loadedDeferred: 0,
      providerBootTimes: new Map(),
      discoveryFailures: 0,
    };

    this._metricUnsubscribers = [];
    this._closed = false;
    this._installMetricsHooks();
  }

  _log(...args) {
    if (this.verbose) this.emit('debug', ...args);
  }

  _installMetricsHooks() {
    const starts = new Map();

    this._metricUnsubscribers.push(this.serviceContainer.onAllResolving((serviceKey) => {
      let stack = starts.get(serviceKey);
      if (!stack) {
        stack = [];
        starts.set(serviceKey, stack);
      }
      stack.push(performance.now());
    }));

    this._metricUnsubscribers.push(this.serviceContainer.onAllResolved((serviceKey) => {
      const stack = starts.get(serviceKey);
      const started = stack?.pop();
      if (!stack?.length) starts.delete(serviceKey);
      if (started === undefined) return;

      const duration = performance.now() - started;
      boundedSet(this.metrics.serviceResolveTimes, serviceKey, duration, this._maxMetricEntries);

      const stats = this.metrics.serviceStats.get(serviceKey) || {
        count: 0,
        failures: 0,
        totalMs: 0,
        maxMs: 0,
        lastMs: 0,
      };
      stats.count++;
      stats.totalMs += duration;
      stats.lastMs = duration;
      if (duration > stats.maxMs) stats.maxMs = duration;
      boundedSet(this.metrics.serviceStats, serviceKey, stats, this._maxMetricEntries);
    }));

    this._metricUnsubscribers.push(this.serviceContainer.onAllFailed((serviceKey, error) => {
      const stack = starts.get(serviceKey);
      stack?.pop();
      if (!stack?.length) starts.delete(serviceKey);
      boundedSet(this.metrics.failedServices, serviceKey, error, this._maxMetricEntries);

      const stats = this.metrics.serviceStats.get(serviceKey) || {
        count: 0,
        failures: 0,
        totalMs: 0,
        maxMs: 0,
        lastMs: 0,
      };
      stats.failures++;
      boundedSet(this.metrics.serviceStats, serviceKey, stats, this._maxMetricEntries);
    }));
  }

  register(providerObj) {
    this._register(providerObj);
  }

  registerDefinition(providerObj) {
    return this._register(providerObj);
  }

  _register(providerObj) {
    if (!providerObj || typeof providerObj !== 'object') {
      throw new Error('register() expects an object like { provider: ProviderClass }.');
    }

    const providerClass = providerObj.provider;
    if (typeof providerClass !== 'function') throw new Error('Provider must be a class/function.');

    const name = providerClass.name || 'AnonymousProvider';
    const id = providerObj.id
      ?? providerClass.providerId
      ?? providerClass.id
      ?? name;

    const identity = this.profile.strictProviderIdentity ? id : name;
    if (this._providerIdentitySet.has(identity)) {
      const policy = providerObj.duplicatePolicy || this.profile.duplicateProviderPolicy || 'ignore';
      if (policy === 'error') throw new Error(`Provider '${String(identity)}' is already registered.`);
      if (policy === 'replace') this.unregister(identity);
      else return this._providerById.get(id) || null;
    }

    const environments = Array.isArray(providerObj.environments)
      ? providerObj.environments
      : providerClass.environments || null;

    if (environments && !environments.includes(this.environment)) {
      this._log(`Skipping provider ${name} (env mismatch: ${this.environment})`);
      return null;
    }

    const profiles = toArray(providerObj.profiles ?? providerClass.profiles).filter(Boolean);
    if (profiles.length && !profiles.includes(this.applicationProfile)) {
      this._log(`Skipping provider ${name} (application profile mismatch: ${this.applicationProfile})`);
      return null;
    }

    const priority = Number(providerObj.priority ?? providerClass.priority ?? 0) | 0;
    const deferred = !!(providerObj.deferred ?? providerClass.deferred);
    const provides = toArray(providerObj.provides ?? providerClass.provides).filter((value) => value !== undefined);

    const definition = {
      provider: providerClass,
      id,
      name,
      environments,
      profiles,
      priority,
      deferred,
      provides: provides.length ? provides : null,
      capabilities: toArray(providerObj.capabilities ?? providerClass.capabilities),
      dependsOn: toArray(providerObj.dependsOn ?? providerClass.dependsOn),
      optionalDependsOn: toArray(providerObj.optionalDependsOn ?? providerClass.optionalDependsOn),
      before: toArray(providerObj.before ?? providerClass.before),
      after: toArray(providerObj.after ?? providerClass.after),
      timeoutMs: Number(providerObj.timeoutMs ?? providerClass.timeoutMs ?? this.options.providerTimeoutMs ?? 0),
      filePath: providerObj.filePath || null,
      state: deferred ? 'dormant' : 'declared',
      error: null,
      instance: null,
      _regIndex: this._regCounter++,
    };

    this._providers.push(definition);
    this._providerIdentitySet.add(identity);
    this._providerById.set(id, definition);
    if (!this._providerById.has(name)) this._providerById.set(name, definition);
    this.emit('registered', name, definition);

    if (deferred) this._registerDeferred(definition);
    return definition;
  }

  unregister(reference) {
    const definition = this.resolveDefinition(reference);
    if (!definition) return false;
    const index = this._providers.indexOf(definition);
    if (index !== -1) this._providers.splice(index, 1);
    this._providerById.delete(definition.id);
    if (this._providerById.get(definition.name) === definition) this._providerById.delete(definition.name);
    this._providerIdentitySet.delete(this.profile.strictProviderIdentity ? definition.id : definition.name);

    if (definition.provides) {
      for (const key of definition.provides) {
        if (this._deferredByService.get(key) === definition) {
          this._deferredByService.delete(key);
          this.serviceContainer.releaseReservation?.(key);
        }
      }
    }
    return true;
  }

  registerMany(providerObjects) {
    if (!Array.isArray(providerObjects)) return;
    for (const provider of providerObjects) this.register(provider);
  }

  resolveDefinition(reference) {
    if (!reference) return null;
    if (typeof reference === 'object' && reference.provider && reference._regIndex !== undefined) return reference;
    if (typeof reference === 'function') {
      return this._providers.find((definition) => definition.provider === reference) || null;
    }
    return this._providerById.get(providerReferenceId(reference)) || null;
  }

  getProviders() {
    return this._orderedProviders();
  }

  _orderedProviders() {
    const providers = this._providers.slice();
    if (providers.length === 0) return providers;

    const lookup = new Map();
    for (const definition of providers) {
      lookup.set(definition.id, definition);
      if (!lookup.has(definition.name)) lookup.set(definition.name, definition);
      lookup.set(definition.provider, definition);
    }

    const outgoing = new Map();
    const indegree = new Map();
    for (const definition of providers) {
      outgoing.set(definition, new Set());
      indegree.set(definition, 0);
    }

    const addEdge = (from, to) => {
      if (!from || !to || from === to) return;
      const set = outgoing.get(from);
      if (set.has(to)) return;
      set.add(to);
      indegree.set(to, indegree.get(to) + 1);
    };

    const find = (reference) => lookup.get(reference) || lookup.get(providerReferenceId(reference)) || null;

    for (const definition of providers) {
      for (const reference of definition.dependsOn) {
        const dependency = find(reference);
        if (!dependency) {
          const policy = this.options.missingProviderDependencyPolicy
            || this.profile.missingProviderDependencyPolicy
            || 'error';
          if (policy === 'error') throw new ProviderDependencyMissingError(definition.id, providerReferenceId(reference));
          this.emit('providerDependencyMissing', definition, reference);
          continue;
        }
        addEdge(dependency, definition);
      }

      for (const reference of definition.optionalDependsOn) {
        const dependency = find(reference);
        if (dependency) addEdge(dependency, definition);
      }

      for (const reference of definition.after) {
        const dependency = find(reference);
        if (dependency) addEdge(dependency, definition);
      }

      for (const reference of definition.before) {
        const target = find(reference);
        if (target) addEdge(definition, target);
      }
    }

    const ready = providers.filter((definition) => indegree.get(definition) === 0).sort(compareDefinitions);
    const ordered = [];

    while (ready.length) {
      const current = ready.shift();
      ordered.push(current);
      for (const target of outgoing.get(current)) {
        const next = indegree.get(target) - 1;
        indegree.set(target, next);
        if (next === 0) {
          ready.push(target);
          ready.sort(compareDefinitions);
        }
      }
    }

    if (ordered.length !== providers.length) {
      const remaining = providers.filter((definition) => !ordered.includes(definition));
      throw new ProviderDependencyCycleError(this._findProviderCycle(remaining, outgoing));
    }

    return ordered;
  }

  _findProviderCycle(nodes, outgoing) {
    const allowed = new Set(nodes);
    const visiting = new Set();
    const visited = new Set();
    const pathStack = [];

    const visit = (node) => {
      if (visiting.has(node)) {
        const index = pathStack.indexOf(node);
        return pathStack.slice(index).concat(node).map((item) => String(item.id));
      }
      if (visited.has(node)) return null;

      visiting.add(node);
      pathStack.push(node);
      for (const next of outgoing.get(node) || []) {
        if (!allowed.has(next)) continue;
        const cycle = visit(next);
        if (cycle) return cycle;
      }
      pathStack.pop();
      visiting.delete(node);
      visited.add(node);
      return null;
    };

    for (const node of nodes) {
      const cycle = visit(node);
      if (cycle) return cycle;
    }
    return nodes.map((node) => String(node.id));
  }

  markProviderState(reference, state, error = null, instance = undefined) {
    const definition = this.resolveDefinition(reference);
    if (!definition) return false;
    definition.state = state;
    definition.error = error;
    if (instance !== undefined) definition.instance = instance;
    this.emit('providerStateChanged', definition, state, error);
    return true;
  }

  providerState(reference) {
    const definition = this.resolveDefinition(reference);
    if (!definition) return null;
    return {
      id: definition.id,
      name: definition.name,
      state: definition.state,
      deferred: definition.deferred,
      error: definition.error,
      filePath: definition.filePath,
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Deferred providers                                                      */
  /* ---------------------------------------------------------------------- */

  _registerDeferred(definition) {
    const provides = definition.provides;
    if (!provides || provides.length === 0) {
      throw new Error(`Deferred provider '${definition.name}' must define static provides = ['serviceKey', ...].`);
    }

    const state = {
      definition,
      state: 'dormant',
      instance: null,
      error: null,
      loadPromise: null,
      readyPromise: null,
      cleanupPromise: null,
      loadedAt: null,
      readyAt: null,
    };
    this._deferredStates.set(definition.id, state);

    for (const serviceKey of provides) {
      if (this._deferredByService.has(serviceKey)) {
        const existing = this._deferredByService.get(serviceKey);
        this._log(`Deferred service '${String(serviceKey)}' already mapped to '${existing.name}'. Keeping first.`);
        continue;
      }

      this._deferredByService.set(serviceKey, definition);

      if (typeof this.serviceContainer.reserve === 'function') {
        this.serviceContainer.reserve(serviceKey, {
          owner: definition.id,
          load: () => this._loadDeferredProviderSync(definition),
          loadAsync: () => this._loadDeferredProviderAsync(definition),
          status: () => state.state,
        });
      } else {
        this.serviceContainer.intercept(serviceKey, (_key, next) => {
          this._loadDeferredProviderSync(definition);
          return next();
        });
      }
    }
  }

  _loadDeferredProviderSync(definition) {
    const state = this._deferredStates.get(definition.id);
    if (!state) return;
    if (state.cleanupPromise) {
      throw new AsyncResolutionRequiredError(definition.id, 'deferred provider retry cleanup');
    }

    if (['bindings-registered', 'initializing', 'booting', 'ready'].includes(state.state)) return state.instance;
    if (state.state === 'loading') throw new AsyncResolutionRequiredError(definition.id, 'concurrent deferred provider loading');
    if (state.state === 'failed' && state.error) throw state.error;

    const started = performance.now();
    state.state = 'loading';
    definition.state = 'loading';

    try {
      const instance = this._instantiateProviderSync(definition);
      const register = () => {
        if (typeof instance.register !== 'function') return undefined;
        const result = instance.register();
        if (isThenable(result)) throw new AsyncResolutionRequiredError(definition.id, 'deferred provider registration');
        return result;
      };

      if (typeof this.serviceContainer.registrationTransactionSync === 'function') {
        this.serviceContainer.registrationTransactionSync(definition.id, register);
      } else {
        register();
      }

      this.serviceContainer.registerProvider(instance, {
        definition,
        initialState: 'registered',
      });
      state.instance = instance;
      state.state = 'bindings-registered';
      state.loadedAt = Date.now();
      definition.instance = instance;
      definition.state = 'bindings-registered';
      this._loadedDeferredProviders.add(definition.provider);
      this.metrics.loadedDeferred++;
      boundedSet(this.metrics.providerBootTimes, definition.id, performance.now() - started, this._maxMetricEntries);
      this.emit('deferredLoaded', definition.name, instance);

      state.readyPromise = Promise.resolve().then(() => this._initializeDeferred(definition, state));
      state.readyPromise.catch((error) => this.emit('deferredBootFailed', definition.name, error));
      return instance;
    } catch (cause) {
      const error = cause instanceof DeferredProviderError
        ? cause
        : new DeferredProviderError(definition.id, 'registration', cause);
      state.state = 'failed';
      state.error = error;
      definition.state = 'failed';
      definition.error = error;
      this.emit('deferredFailed', definition.name, error);
      throw error;
    }
  }

  /**
   * V1 internal compatibility alias. Deferred service interceptors in existing
   * applications may call this method directly. It preserves the original
   * synchronous "bindings are immediately available" contract.
   */
  _loadDeferredProvider(definition) {
    return this._loadDeferredProviderSync(definition);
  }

  async _loadDeferredProviderAsync(definition) {
    const state = this._deferredStates.get(definition.id);
    if (!state) return null;
    if (state.cleanupPromise) {
      await state.cleanupPromise;
      state.cleanupPromise = null;
    }
    if (state.state === 'ready') return state.instance;
    if (state.readyPromise) return await state.readyPromise;
    if (state.loadPromise) return await state.loadPromise;
    if (state.state === 'failed' && state.error) throw state.error;

    const started = performance.now();
    state.state = 'loading';
    definition.state = 'loading';

    state.loadPromise = (async () => {
      try {
        const instance = await this._instantiateProviderAsync(definition);
        const register = async () => {
          if (typeof instance.register === 'function') await instance.register();
        };

        if (typeof this.serviceContainer.registrationTransaction === 'function') {
          await this.serviceContainer.registrationTransaction(definition.id, register);
        } else {
          await register();
        }

        this.serviceContainer.registerProvider(instance, {
          definition,
          initialState: 'registered',
        });
        state.instance = instance;
        state.state = 'bindings-registered';
        state.loadedAt = Date.now();
        definition.instance = instance;
        definition.state = 'bindings-registered';
        this._loadedDeferredProviders.add(definition.provider);
        this.metrics.loadedDeferred++;
        this.emit('deferredLoaded', definition.name, instance);

        state.readyPromise = this._initializeDeferred(definition, state);
        await state.readyPromise;
        boundedSet(this.metrics.providerBootTimes, definition.id, performance.now() - started, this._maxMetricEntries);
        return instance;
      } catch (cause) {
        const error = cause instanceof DeferredProviderError
          ? cause
          : new DeferredProviderError(definition.id, state.state, cause);
        state.state = 'failed';
        state.error = error;
        state.readyPromise = null;
        definition.state = 'failed';
        definition.error = error;
        this.emit('deferredFailed', definition.name, error);
        throw error;
      } finally {
        state.loadPromise = null;
      }
    })();

    return await state.loadPromise;
  }

  async _initializeDeferred(definition, state) {
    const instance = state.instance;
    try {
      state.state = 'initializing';
      definition.state = 'initializing';
      this.serviceContainer.markProviderState?.(instance, 'initializing');
      if (typeof instance.init === 'function') await instance.init();

      state.state = 'booting';
      definition.state = 'booting';
      this.serviceContainer.markProviderState?.(instance, 'booting');
      if (typeof instance.boot === 'function') await instance.boot();

      state.state = 'ready';
      state.readyAt = Date.now();
      definition.state = 'ready';
      definition.error = null;
      this.serviceContainer.markProviderState?.(instance, 'ready');
      this.emit('deferredReady', definition.name, instance);
      return instance;
    } catch (cause) {
      const error = new DeferredProviderError(definition.id, state.state, cause);
      state.state = 'failed';
      state.error = error;
      definition.state = 'failed';
      definition.error = error;
      this.serviceContainer.markProviderState?.(instance, 'failed', error);
      throw error;
    }
  }

  _instantiateProviderSync(definition) {
    const ProviderClass = definition.provider;
    const dependencyKeys = Array.isArray(ProviderClass.dependencies) ? ProviderClass.dependencies : [];
    const dependencies = new Array(dependencyKeys.length);
    for (let i = 0; i < dependencyKeys.length; i++) {
      dependencies[i] = this.serviceContainer.resolve(dependencyKeys[i]);
    }
    return new ProviderClass(...dependencies);
  }

  async _instantiateProviderAsync(definition) {
    const ProviderClass = definition.provider;
    const dependencyKeys = Array.isArray(ProviderClass.dependencies) ? ProviderClass.dependencies : [];
    const dependencies = new Array(dependencyKeys.length);
    for (let i = 0; i < dependencyKeys.length; i++) {
      dependencies[i] = typeof this.serviceContainer.makeAsync === 'function'
        ? await this.serviceContainer.makeAsync(dependencyKeys[i])
        : await this.serviceContainer.resolveAsync(dependencyKeys[i]);
    }
    return new ProviderClass(...dependencies);
  }

  async waitForDeferred(reference) {
    const definition = this._deferredByService.get(reference) || this.resolveDefinition(reference);
    if (!definition?.deferred) return null;
    return await this._loadDeferredProviderAsync(definition);
  }

  _resetDeferredState(definition, state) {
    state.state = 'dormant';
    state.error = null;
    state.loadPromise = null;
    state.readyPromise = null;
    state.instance = null;
    state.loadedAt = null;
    state.readyAt = null;
    definition.state = 'dormant';
    definition.error = null;
    definition.instance = null;
    this._loadedDeferredProviders.delete(definition.provider);
    this.emit('deferredReset', definition.name);
  }

  _removeDeferredArtifacts(definition, state) {
    const instance = state.instance;
    if (instance) this.serviceContainer.unregisterProvider?.(instance);

    const removeOwned = () => this.serviceContainer.removeOwnedBindings?.(definition.id);
    if (typeof this.serviceContainer.registrationTransactionSync === 'function') {
      this.serviceContainer.registrationTransactionSync(definition.id, removeOwned);
    } else {
      removeOwned();
    }

    return instance;
  }

  retryDeferred(reference) {
    const definition = this._deferredByService.get(reference) || this.resolveDefinition(reference);
    if (!definition?.deferred) return false;
    const state = this._deferredStates.get(definition.id);
    if (!state || state.state !== 'failed') return false;

    const instance = this._removeDeferredArtifacts(definition, state);
    if (instance) {
      try {
        const result = typeof instance.teardown === 'function'
          ? instance.teardown({ phase: 'deferred-retry' })
          : typeof instance.shutdown === 'function'
            ? instance.shutdown({ phase: 'deferred-retry' })
            : null;
        if (isThenable(result)) {
          state.cleanupPromise = Promise.resolve(result).catch((error) => {
            this.emit('deferredCleanupFailed', definition.name, error);
            throw error;
          });
          // Prevent unhandled rejection while retaining the promise for async callers.
          state.cleanupPromise.catch(() => {});
        }
      } catch (error) {
        this.emit('deferredCleanupFailed', definition.name, error);
      }
    }

    this._resetDeferredState(definition, state);
    return true;
  }

  async retryDeferredAsync(reference) {
    const definition = this._deferredByService.get(reference) || this.resolveDefinition(reference);
    if (!definition?.deferred) return false;
    const state = this._deferredStates.get(definition.id);
    if (!state || state.state !== 'failed') return false;

    const instance = this._removeDeferredArtifacts(definition, state);
    if (instance) {
      if (typeof instance.teardown === 'function') {
        await instance.teardown({ phase: 'deferred-retry' });
      } else if (typeof instance.shutdown === 'function') {
        await instance.shutdown({ phase: 'deferred-retry' });
      }
    }

    state.cleanupPromise = null;
    this._resetDeferredState(definition, state);
    return true;
  }

  deferredState(reference) {
    const definition = this._deferredByService.get(reference) || this.resolveDefinition(reference);
    if (!definition?.deferred) return null;
    const state = this._deferredStates.get(definition.id);
    return state ? {
      provider: definition.id,
      state: state.state,
      error: state.error,
      loadedAt: state.loadedAt,
      readyAt: state.readyAt,
    } : null;
  }

  createManifest(options = {}) {
    return ProviderManifest.fromManager(this, options);
  }

  async writeManifest(filePath, options = {}) {
    return await this.createManifest(options).write(filePath, options);
  }

  async loadManifest(filePath, options = {}) {
    const manifest = filePath instanceof ProviderManifest
      ? filePath
      : await ProviderManifest.read(path.resolve(options.rootPath || this.rootPath, filePath));
    const registered = await manifest.registerInto(this, {
      rootPath: options.rootPath || this.rootPath,
      cacheBust: options.cacheBust,
    });
    this.emit('manifestLoaded', manifest.toJSON(), registered);
    return registered;
  }

  /* ---------------------------------------------------------------------- */
  /* Discovery                                                               */
  /* ---------------------------------------------------------------------- */

  async autoDiscoverProviders(dirPath, options = {}) {
    const base = path.resolve(options.rootPath || this.rootPath, dirPath);
    const extensions = new Set(options.extensions || ['.js', '.mjs', '.cjs']);
    const recursive = options.recursive !== false;
    const failFast = options.failFast === true;
    const stack = [base];

    while (stack.length) {
      const current = stack.pop();
      let entries;
      try {
        entries = await readdir(current, { withFileTypes: true });
        entries.sort((a, b) => a.name.localeCompare(b.name));
      } catch (error) {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
          this._log(`Provider discovery: directory not found ${current}`);
          continue;
        }
        this._recordDiscoveryFailure(current, error);
        if (failFast) throw error;
        continue;
      }

      for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        const fullPath = path.join(current, entry.name);

        if (entry.isDirectory()) {
          if (recursive) stack.push(fullPath);
          continue;
        }

        if (!entry.isFile() || !extensions.has(path.extname(entry.name))) continue;
        if (options.exclude && options.exclude.some((pattern) => fullPath.includes(pattern))) continue;

        try {
          const moduleValue = await import(pathToFileURL(fullPath).href);
          const candidates = new Set();
          if (typeof moduleValue.default === 'function') candidates.add(moduleValue.default);
          for (const value of Object.values(moduleValue)) {
            if (typeof value === 'function') candidates.add(value);
          }

          for (const ProviderClass of candidates) {
            if (!this._looksLikeProviderClass(ProviderClass)) continue;
            this.register({
              provider: ProviderClass,
              filePath: fullPath,
              id: ProviderClass.providerId || ProviderClass.id,
              deferred: ProviderClass.deferred,
              provides: ProviderClass.provides,
              priority: ProviderClass.priority,
              environments: ProviderClass.environments,
              profiles: ProviderClass.profiles,
              dependsOn: ProviderClass.dependsOn,
              optionalDependsOn: ProviderClass.optionalDependsOn,
              before: ProviderClass.before,
              after: ProviderClass.after,
            });
          }
        } catch (error) {
          this._recordDiscoveryFailure(fullPath, error);
          if (failFast) throw error;
        }
      }
    }

    this.emit('discovered', this._providers.length, base);
    return this._providers.length;
  }

  _recordDiscoveryFailure(filePath, error) {
    const record = {
      filePath,
      error,
      message: error?.message || String(error),
      at: Date.now(),
    };
    this.discoveryFailures.push(record);
    if (this.discoveryFailures.length > 256) this.discoveryFailures.shift();
    this.metrics.discoveryFailures++;
    this._log(`Failed importing provider module: ${filePath}`, error);
    this.emit('discoveryFailed', record);
  }

  _looksLikeProviderClass(fn) {
    if (typeof fn !== 'function') return false;
    const prototype = fn.prototype;
    if (!prototype) return false;
    return (
      typeof prototype.register === 'function'
      || typeof prototype.init === 'function'
      || typeof prototype.boot === 'function'
      || typeof prototype.teardown === 'function'
      || typeof prototype.shutdown === 'function'
    );
  }

  list(options = {}) {
    const includeInstances = options.includeInstances === true;
    return this.getProviders().map((definition, index) => ({
      order: index,
      id: definition.id,
      name: definition.name,
      priority: definition.priority,
      state: definition.state,
      deferred: definition.deferred,
      provides: definition.provides ? definition.provides.slice() : [],
      capabilities: definition.capabilities.slice(),
      dependsOn: definition.dependsOn.map(providerReferenceId),
      optionalDependsOn: definition.optionalDependsOn.map(providerReferenceId),
      before: definition.before.map(providerReferenceId),
      after: definition.after.map(providerReferenceId),
      filePath: definition.filePath,
      error: definition.error?.message || null,
      ...(includeInstances ? { instance: definition.instance } : {}),
    }));
  }

  graph() {
    const providers = this.getProviders();
    const byReference = new Map();
    for (const definition of providers) {
      byReference.set(definition.id, definition);
      byReference.set(definition.name, definition);
      byReference.set(definition.provider, definition);
    }

    const nodes = providers.map((definition, order) => ({
      id: String(definition.id),
      name: definition.name,
      order,
      priority: definition.priority,
      state: definition.state,
      deferred: definition.deferred,
    }));
    const edges = [];
    const seen = new Set();
    const add = (from, to, kind) => {
      if (!from || !to || from === to) return;
      const signature = `${String(from.id)}\u0000${String(to.id)}\u0000${kind}`;
      if (seen.has(signature)) return;
      seen.add(signature);
      edges.push({ from: String(from.id), to: String(to.id), kind });
    };
    const find = (reference) => byReference.get(reference) || byReference.get(providerReferenceId(reference)) || null;

    for (const definition of providers) {
      for (const reference of definition.dependsOn) add(find(reference), definition, 'dependsOn');
      for (const reference of definition.optionalDependsOn) add(find(reference), definition, 'optionalDependsOn');
      for (const reference of definition.after) add(find(reference), definition, 'after');
      for (const reference of definition.before) add(definition, find(reference), 'before');
    }

    return { nodes, edges };
  }

  why(reference) {
    const definition = this.resolveDefinition(reference);
    if (!definition) return null;
    const ordered = this.getProviders();
    const requiredBy = [];

    for (const candidate of ordered) {
      const hard = candidate.dependsOn.some((item) => this.resolveDefinition(item) === definition);
      const optional = candidate.optionalDependsOn.some((item) => this.resolveDefinition(item) === definition);
      const after = candidate.after.some((item) => this.resolveDefinition(item) === definition);
      if (hard || optional || after) {
        requiredBy.push({
          provider: candidate.id,
          kind: hard ? 'dependsOn' : optional ? 'optionalDependsOn' : 'after',
        });
      }
    }

    return {
      ...this.providerState(definition),
      order: ordered.indexOf(definition),
      priority: definition.priority,
      provides: definition.provides ? definition.provides.slice() : [],
      capabilities: definition.capabilities.slice(),
      dependsOn: definition.dependsOn.map(providerReferenceId),
      optionalDependsOn: definition.optionalDependsOn.map(providerReferenceId),
      before: definition.before.map(providerReferenceId),
      after: definition.after.map(providerReferenceId),
      requiredBy,
    };
  }

  getDeferredMap() {
    return new Map(this._deferredByService);
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    for (const unsubscribe of this._metricUnsubscribers.splice(0)) {
      try { unsubscribe?.(); } catch {}
    }
    this.removeAllListeners();
  }

  dispose() { return this.close(); }

  snapshot() {
    return {
      environment: this.environment,
      applicationProfile: this.applicationProfile,
      providers: this.getProviders().map((definition) => ({
        id: definition.id,
        name: definition.name,
        priority: definition.priority,
        deferred: definition.deferred,
        provides: definition.provides ? definition.provides.slice() : [],
        state: definition.state,
        filePath: definition.filePath,
        dependsOn: definition.dependsOn.map(providerReferenceId),
        before: definition.before.map(providerReferenceId),
        after: definition.after.map(providerReferenceId),
        error: definition.error?.message || null,
      })),
      deferred: Array.from(this._deferredStates.values()).map((state) => ({
        provider: state.definition.id,
        state: state.state,
        loadedAt: state.loadedAt,
        readyAt: state.readyAt,
        error: state.error?.message || null,
      })),
      discoveryFailures: this.discoveryFailures.map((record) => ({
        filePath: record.filePath,
        message: record.message,
        at: record.at,
      })),
      metrics: {
        loadedDeferred: this.metrics.loadedDeferred,
        discoveryFailures: this.metrics.discoveryFailures,
        servicesTracked: this.metrics.serviceStats.size,
      },
    };
  }
}
