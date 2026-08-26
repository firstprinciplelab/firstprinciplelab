'use strict';
// src/foundation/Bootstrapper.js

import { lifecycleInvocationOptions } from './lifecycle/InvocationContext.js';
import {
  DisposalAggregateError,
  ProviderBootError,
  ProviderRegistrationError,
} from './container/errors.js';

function isThenable(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function withTimeout(work, timeoutMs, label, controller = null) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort?.();
      const error = new Error(`${label} exceeded ${timeout}ms.`);
      error.name = 'LifecycleTimeoutError';
      error.code = 'LIFECYCLE_TIMEOUT';
      error.timeoutMs = timeout;
      reject(error);
    }, timeout);
    timer.unref?.();
  });

  return Promise.race([Promise.resolve(work), timeoutPromise]).finally(() => clearTimeout(timer));
}

/**
 * Bootstrapper orchestrates deterministic, transactional provider lifecycle:
 * 1) register() — every non-deferred provider
 * 2) init()     — every registered provider
 * 3) boot()     — every initialized provider
 * 4) teardown() — reverse order, aggregate-safe in enterprise profiles
 *
 * Concurrent boot/shutdown calls are single-flight. A failed boot restores the
 * complete pre-boot container registry and tears down providers started by the
 * failed transaction.
 */
export default class Bootstrapper {
  constructor(container, providerManager, logger = console, options = {}) {
    if (logger && typeof logger === 'object' && logger.logger && Object.keys(options).length === 0) {
      options = logger;
      logger = options.logger || console;
    }

    this.container = container;
    this.providerManager = providerManager;
    this.logger = logger || console;
    this.options = options || {};

    this.state = 'idle';
    this.error = null;
    this.bootedAt = null;
    this.stoppedAt = null;
    this._bootPromise = null;
    this._shutdownPromise = null;
  }

  async boot(options = {}) {
    if (this.state === 'ready') return;
    if (this._bootPromise) return await this._bootPromise;

    this._bootPromise = this._boot(options).catch((error) => {
      this.state = 'failed';
      this.error = error;
      this._bootPromise = null;
      throw error;
    });

    return await this._bootPromise;
  }

  async _boot(options) {
    this.state = 'registering';
    this.error = null;

    const registrySnapshot = this.container.snapshotRegistry?.() || null;
    const providerStartIndex = this.container.providerCount?.() ?? this.container._providers?.length ?? 0;
    const definitions = this.providerManager.getProviders();
    const registeredDefinitions = [];

    try {
      for (const definition of definitions) {
        if (definition.deferred) continue;

        const ProviderClass = definition.provider;
        const name = definition.name || ProviderClass.name || 'Provider';
        const controller = new AbortController();
        const lifecycleContext = this._lifecycleContext(definition, 'register', controller.signal);

        this.providerManager.markProviderState(definition, 'registering');

        let instance;
        try {
          const dependencies = await this._resolveProviderDependencies(ProviderClass, definition, options);
          instance = new ProviderClass(...dependencies);

          const register = async () => {
            if (typeof instance.register !== 'function') return;
            const result = instance.register(lifecycleContext);
            if (isThenable(result)) await result;
          };

          const work = typeof this.container.registrationTransaction === 'function'
            ? this.container.registrationTransaction(definition.id, register)
            : register();

          await withTimeout(
            work,
            definition.timeoutMs || options.providerTimeoutMs || this.options.providerTimeoutMs,
            `Provider '${name}' register()`,
            controller,
          );
        } catch (cause) {
          const error = cause instanceof ProviderRegistrationError
            ? cause
            : new ProviderRegistrationError(definition.id, cause);
          this.providerManager.markProviderState(definition, 'failed', error);
          throw error;
        }

        definition.instance = instance;
        this.container.registerProvider(instance, {
          definition,
          initialState: 'registered',
        });
        this.providerManager.markProviderState(definition, 'registered', null, instance);
        registeredDefinitions.push(definition);
        this.logger?.info?.(`[Bootstrapper] Registered provider: ${name}`);
      }

      this.state = 'initializing';
      for (const definition of registeredDefinitions) this.providerManager.markProviderState(definition, 'initializing');
      try {
        await withTimeout(
          this.container.initProviders({ context: this._lifecycleContext(null, 'init', null) }),
          options.initTimeoutMs || this.options.initTimeoutMs,
          'Provider initialization phase',
        );
      } catch (cause) {
        throw new ProviderBootError(this._failedProviderId(registeredDefinitions), 'init', cause);
      }
      for (const definition of registeredDefinitions) this.providerManager.markProviderState(definition, 'initialized');

      this.state = 'booting';
      for (const definition of registeredDefinitions) this.providerManager.markProviderState(definition, 'booting');
      try {
        await withTimeout(
          this.container.bootProviders({ context: this._lifecycleContext(null, 'boot', null) }),
          options.bootTimeoutMs || this.options.bootTimeoutMs,
          'Provider boot phase',
        );
      } catch (cause) {
        throw new ProviderBootError(this._failedProviderId(registeredDefinitions), 'boot', cause);
      }
      for (const definition of registeredDefinitions) this.providerManager.markProviderState(definition, 'ready');

      await this.container.bootPlugins?.();

      if (options.validateContainer || this.options.validateContainer) {
        this.container.validate({
          throwOnError: true,
          validateMissingDependencies: options.validateMissingDependencies,
          validateCaptiveDependencies: options.validateCaptiveDependencies,
        });
      }

      if (options.compileContainer || this.options.compileContainer) {
        this.container.compile({
          freeze: options.freezeContainer ?? this.options.freezeContainer,
        });
      }

      this.state = 'ready';
      this.bootedAt = Date.now();
      this.logger?.info?.('[Bootstrapper] Boot complete.');
    } catch (error) {
      const rollbackErrors = [];
      try {
        const providerErrors = await this.container.rollbackProviders?.(providerStartIndex, {
          context: this._lifecycleContext(null, 'rollback', null),
        });
        if (Array.isArray(providerErrors)) rollbackErrors.push(...providerErrors);
      } catch (rollbackError) {
        rollbackErrors.push({ phase: 'providers', error: rollbackError });
      }

      try {
        if (registrySnapshot) this.container.restoreRegistry(registrySnapshot);
      } catch (rollbackError) {
        rollbackErrors.push({ phase: 'registry', error: rollbackError });
      }

      for (const definition of registeredDefinitions) {
        if (definition.state !== 'failed') this.providerManager.markProviderState(definition, 'stopped');
      }

      if (rollbackErrors.length) error.rollbackErrors = rollbackErrors;
      throw error;
    }
  }

  async shutdown(options = {}) {
    if (this.state === 'stopped') return;
    if (this._shutdownPromise) return await this._shutdownPromise;

    this._shutdownPromise = this._shutdown(options).finally(() => {
      this._shutdownPromise = null;
    });
    return await this._shutdownPromise;
  }

  async _shutdown(options) {
    this.state = 'stopping';
    const errors = [];

    try {
      await this.container.waitForScopes?.({
        timeoutMs: options.scopeDrainTimeoutMs ?? this.options.scopeDrainTimeoutMs ?? 30_000,
        signal: options.signal || null,
      });
    } catch (error) {
      errors.push({ phase: 'scope-drain', error });
      if (options.force !== true) {
        this.state = 'failed';
        throw new DisposalAggregateError(errors, 'Application shutdown could not drain active scopes.');
      }
    }

    try {
      const providerErrors = await this.container.teardownProviders({
        throwOnError: false,
        stopOnError: false,
        context: this._lifecycleContext(null, 'teardown', null),
      });
      if (Array.isArray(providerErrors)) errors.push(...providerErrors.map((item) => ({ phase: 'providers', ...item })));
    } catch (error) {
      errors.push({ phase: 'providers', error });
    }

    try {
      await this.container.teardownPlugins?.();
    } catch (error) {
      errors.push({ phase: 'plugins', error });
    }

    try {
      const disposalErrors = await this.container.disposeSingletons?.({
        throwOnError: false,
        reason: 'application-shutdown',
      });
      if (Array.isArray(disposalErrors)) errors.push(...disposalErrors.map((item) => ({ phase: 'services', ...item })));
    } catch (error) {
      errors.push({ phase: 'services', error });
    }

    this.state = 'stopped';
    this.stoppedAt = Date.now();
    this.logger?.info?.('[Bootstrapper] Shutdown complete.');

    if (errors.length && options.throwOnError !== false) {
      throw new DisposalAggregateError(errors, 'Application shutdown completed with errors.');
    }
    return errors;
  }

  async _resolveProviderDependencies(ProviderClass, definition, options) {
    const dependencyKeys = Array.isArray(ProviderClass.dependencies) ? ProviderClass.dependencies : [];
    const dependencies = new Array(dependencyKeys.length);
    const useAsyncGraph = options.asyncProviderDependencies
      ?? this.options.asyncProviderDependencies
      ?? this.container.profile?.asyncGraph
      ?? false;

    for (let index = 0; index < dependencyKeys.length; index++) {
      dependencies[index] = useAsyncGraph && typeof this.container.makeAsync === 'function'
        ? await this.container.makeAsync(dependencyKeys[index], {
          timeoutMs: definition.timeoutMs || options.providerTimeoutMs || this.options.providerTimeoutMs,
          metadata: { provider: definition.id, phase: 'dependencies' },
        })
        : this.container.resolve(dependencyKeys[index]);
    }
    return dependencies;
  }

  _failedProviderId(definitions) {
    for (const definition of definitions) {
      const state = definition.instance ? this.container.providerState?.(definition.instance) : null;
      if (state?.state === 'failed') return definition.id;
    }
    return definitions.at(-1)?.id || 'Provider';
  }

  _lifecycleContext(definition, phase, signal) {
    const app = (() => {
      try { return this.container?.resolve?.('app') || null; } catch { return null; }
    })();
    return {
      ...lifecycleInvocationOptions(app),
      phase,
      signal: signal || null,
      definition: definition || null,
      container: this.container,
      providerManager: this.providerManager,
      bootstrapper: this,
      application: app,
      app,
    };
  }

  snapshot() {
    return {
      state: this.state,
      error: this.error?.message || null,
      bootedAt: this.bootedAt,
      stoppedAt: this.stoppedAt,
    };
  }
}
