'use strict';

// src/session/integrations/SessionServiceProvider.js
// Canonical RawNode Session integration. Foundation re-exports this exact class.
//
// Design goals:
// - one provider implementation for standalone + framework use
// - immutable SessionConfiguration as the only policy normalizer
// - lazy bindings, eager production validation
// - explicit store/client ownership
// - durable registry/revocation/invalidation integration
// - request-safe facade, HTTP middleware, view, health, metrics, and console wiring
// - idempotent boot/teardown with bounded deadlines

import { performance } from 'node:perf_hooks';

import defaultConfig from '../../../config/session.js';
import { SessionConfiguration } from '../configuration.js';
import { SessionManager } from '../manager.js';
import { SessionSerializer } from '../serializer.js';
import { SessionMetrics } from '../metrics.js';
import { SessionFlightRecorder } from '../flight-recorder.js';
import { SessionHealth } from '../health.js';
import { SessionDiagnostics } from '../diagnostics.js';
import { SessionStoreManager } from '../store-manager.js';
import { storeCapabilities } from '../store-capabilities.js';
import { MemorySessionRegistry } from '../registry.js';
import { RedisSessionRegistry } from '../registry-redis.js';
import { MongoSessionRegistry } from '../registry-mongo.js';
import {
  MemoryRevocationEpochStore,
  RedisRevocationEpochStore,
  MongoRevocationEpochStore,
  SessionRevocationService,
} from '../revocation.js';
import { SessionInvalidationBus } from '../invalidation.js';
import { RedisStreamInvalidationTransport } from '../invalidation-durable.js';
import { createSessionMiddleware, createReadOnlySessionMiddleware } from '../middleware.js';
import { createCsrfMiddleware, csrfField, csrfHeader, csrfMeta } from '../csrf.js';
import { normalizeKeyRing, validateSessionSecrets } from '../crypto.js';
import { SessionDoctorCommand } from '../doctor.js';
import {
  SESSION_COMMANDS,
  SessionStatsCommand,
  SessionStoreProbeCommand,
  SessionPruneCommand,
  SessionRevokeCommand,
  SessionKeysCheckCommand,
  SessionBenchmarkCommand,
} from '../commands.js';
import { SessionConfigurationError } from '../errors.js';
import { Session } from '../facade.js';

const COMMAND_DEFINITIONS = Object.freeze([
  Object.freeze(['command.session.doctor', SessionDoctorCommand]),
  Object.freeze(['command.session.stats', SessionStatsCommand]),
  Object.freeze(['command.session.store.probe', SessionStoreProbeCommand]),
  Object.freeze(['command.session.prune', SessionPruneCommand]),
  Object.freeze(['command.session.revoke', SessionRevokeCommand]),
  Object.freeze(['command.session.keys.check', SessionKeysCheckCommand]),
  Object.freeze(['command.session.benchmark', SessionBenchmarkCommand]),
]);

export const SESSION_PROVIDER_BINDINGS = Object.freeze([
  'session.provider',
  'session.configuration',
  'session.config',
  'session.settings',
  'session.state',
  'session.boot.report',
  'session.store.manager',
  'session.store',
  'session.store.default',
  'session.store.extend',
  'session.store.capabilities',
  'sessions',
  'session.serializer',
  'session.metrics',
  'session.flightRecorder',
  'session.registry',
  'session.registry.default',
  'session.revocation',
  'session.invalidation',
  'session.manager',
  'session',
  'session.current',
  'session.facade',
  'session.middleware',
  'session.middleware.readonly',
  'middleware.session',
  'session.csrf.middleware',
  'session.csrf',
  'csrf.middleware',
  'middleware.csrf',
  'session.health',
  'session.health.service',
  'session.health.check',
  'session.health.snapshot',
  'health.session',
  'session.readiness',
  'session.liveness',
  'session.diagnostics',
  'session.stats',
  'session.prometheus',
  'session.capabilities',
  'session.secretDiagnostics',
  'session.doctor',
  ...COMMAND_DEFINITIONS.map(([key]) => key),
]);

const PLACEHOLDER_SECRET = /(?:change[_\s-]?me|placeholder|example[_\s-]?secret|dev(?:elopment)?[_\s-]?secret|test[_\s-]?secret|replace[_\s-]?before[_\s-]?production)/i;
const DISTRIBUTED_DRIVERS = new Set(['redis', 'mongo', 'mongodb']);
const STATEFUL_DURABLE_DRIVERS = new Set(['redis', 'mongo', 'mongodb']);
const BUILTIN_STORE_DRIVERS = new Set(['memory', 'native', 'redis', 'mongo', 'mongodb', 'stateless', 'cookie', 'cookies']);

class SessionHealthCheck {
  constructor(provider) {
    this.provider = provider;
    this.name = 'session';
  }

  check() { return this.provider.health(); }
  readiness() { return this.provider.readiness(); }
  liveness() { return this.provider.liveness(); }
  snapshot() { return this.provider.health(); }
}

export class SessionServiceProvider {
  static providerId = 'rawnode.session';
  static priority = 20;
  static dependencies = ['app'];
  static provides = SESSION_PROVIDER_BINDINGS;
  static capabilities = Object.freeze([
    'session',
    'http.middleware',
    'csrf',
    'health',
    'metrics',
    'console.commands',
    'distributed.invalidation',
  ]);

  constructor(app) {
    if (!app) throw new TypeError('SessionServiceProvider requires the RawNode application instance.');
    this.app = app;
    this._rawConfig = null;
    this._configuration = null;
    this._runtimeStoreConfig = null;
    this._storeManager = null;
    this._manager = null;
    this._invalidation = null;
    this._healthCheck = null;
    this._bootReport = null;
    this._teardownReport = null;
    this._state = 'new';
    this._registered = false;
    this._bootPromise = null;
    this._teardownPromise = null;
    this._ownedAppMethods = new Map();
    this._installedViewHelpers = [];
    this._installedDirectives = new Set();
    this._boundKeys = new Set();
  }

  /* ---------------------------------------------------------------------- */
  /* Configuration                                                          */
  /* ---------------------------------------------------------------------- */

  rawConfig() {
    if (this._rawConfig) return this._rawConfig;

    const service = safeResolve(this.app, 'config');
    const configured = configGet(service, 'session', undefined);

    // `config/session.js` is already a complete environment-aware document.
    // Merging it over the module-evaluated compat defaults would leak compat
    // choices (notably token.writeVersion=2) into production/strict profiles
    // before SessionConfiguration can apply their stronger presets. Partial
    // programmatic configuration is safe because SessionConfiguration owns the
    // canonical profile defaults and normalization layer.
    this._rawConfig = cloneConfigurationValue(
      isPlain(configured) ? configured : defaultConfig,
    );

    return this._rawConfig;
  }

  configuration() {
    if (!this._configuration) this._configuration = new SessionConfiguration(this.rawConfig());
    return this._configuration;
  }

  /** Backward-compatible plain configuration accessor. */
  config() { return this.configuration().value; }

  providerOptions() {
    const config = this.config();
    const raw = isPlain(config.provider) ? config.provider : {};
    const production = config.production === true;
    return Object.freeze({
      enabled: raw.enabled !== false,
      bootSummary: raw.bootSummary !== false,
      doctorOnBoot: raw.doctorOnBoot ?? (production || config.profile === 'enterprise' || config.profile === 'strict'),
      healthCheckOnBoot: raw.healthCheckOnBoot ?? config.health?.eager === true,
      registerCommands: raw.registerCommands !== false,
      viewIntegration: raw.viewIntegration !== false,
      syncConsole: raw.syncConsole !== false,
      failFast: raw.failFast ?? config.failFast === true,
      bootTimeoutMs: positiveInteger(raw.bootTimeoutMs, 15_000),
      shutdownTimeoutMs: positiveInteger(raw.shutdownTimeoutMs, Math.max(15_000, Number(config.commit?.drainTimeoutMs) || 0)),
      bindingCollision: enumValue(raw.bindingCollision, ['preserve', 'replace', 'error'], config.profile === 'strict' ? 'error' : 'preserve'),
      strictSecretPlaceholders: raw.strictSecretPlaceholders ?? production,
      requireDurableStore: raw.requireDurableStore === true,
      requireDistributedRegistry: raw.requireDistributedRegistry === true,
      requireDistributedRevocation: raw.requireDistributedRevocation === true,
      requireAuthenticatedInvalidation: raw.requireAuthenticatedInvalidation ?? production,
      teardownFailFast: raw.teardownFailFast === true,
    });
  }

  /**
   * Clear provider-side configuration caches before the runtime is resolved.
   * Active session runtimes are immutable by design; changing secrets or store
   * policy requires an application restart.
   */
  flushConfig(options = {}) {
    if ((this._manager || this._storeManager) && options.force !== true) {
      const profile = this._configuration?.profile || this.rawConfig()?.profile || 'compat';
      if (profile !== 'compat') {
        throw new SessionConfigurationError(
          'Session configuration is immutable after the runtime has been resolved. Restart the application to apply changes.',
          { code: 'SESSION_CONFIGURATION_ALREADY_RESOLVED' },
        );
      }

      // V1 compatibility: flushConfig() historically remained callable after
      // the store manager was resolved. Preserve that surface in compat mode,
      // while making the operational limitation explicit. The active manager
      // intentionally keeps its immutable policy until the next restart.
      this._storeManager?.forget?.();
      log(
        resolveLogger(this.app),
        'warn',
        '[SessionServiceProvider] flushConfig() cleared provider/store caches, but the active session manager remains immutable until restart.',
      );
    }
    this._rawConfig = null;
    this._configuration = null;
    this._runtimeStoreConfig = null;
    return this;
  }

  /* ---------------------------------------------------------------------- */
  /* Registration                                                           */
  /* ---------------------------------------------------------------------- */

  register() {
    if (this._registered) return this;
    this._state = 'registering';

    const config = this.config(); // Validate before any binding is published.
    const provider = this.providerOptions();
    this._preflightConfiguration(config, provider, { throwOnPolicyFailure: provider.failFast });

    Session.setApplication(this.app);

    this._bindValue('session.provider', this);
    this._bindValue('session.configuration', this.configuration());
    this._bindValue('session.config', config);
    this._bindSingleton('session.settings', () => this.safeConfig());
    this._bindSingleton('session.state', () => () => this.state());
    this._bindSingleton('session.boot.report', () => () => this.bootReport());
    this._bindValue('session.facade', Session);

    this._bindSingleton('session.store.manager', () => this._makeStoreManager());
    this._bindSingleton('session.store', () => this.storeManager().store('default'));
    this._bindSingleton('session.store.extend', () => (driver, factory, options = {}) => {
      this.storeManager().extend(driver, factory, options);
      return this.storeManager();
    });
    this._bindSingleton('session.store.capabilities', () => (name = 'default') => this.storeManager().capabilities(name));

    this._bindSingleton('session.serializer', () => new SessionSerializer(config.serializer || {}));
    this._bindSingleton('session.metrics', () => {
      if (config.observability === false || config.observability?.enabled === false) return null;
      return new SessionMetrics(config.observability || {});
    });
    this._bindSingleton('session.flightRecorder', () => {
      const observability = config.observability || {};
      const flight = isPlain(observability.flightRecorder) ? observability.flightRecorder : {};
      return new SessionFlightRecorder({
        enabled: observability !== false && observability.enabled !== false && observability.flightRecorder !== false,
        historyLimit: observability.historyLimit,
        ...flight,
      });
    });

    this._bindSingleton('session.registry', () => this._makeRegistry());
    this._bindSingleton('session.revocation', () => this._makeRevocation());
    this._bindSingleton('session.invalidation', () => this._makeInvalidation());
    this._bindSingleton('session.manager', () => this._makeManager());

    this._bindSingleton('session.middleware', () => createSessionMiddleware({
      ...config,
      manager: this.manager(),
      logger: resolveLogger(this.app),
    }));
    this._bindSingleton('session.middleware.readonly', () => createReadOnlySessionMiddleware({
      ...config,
      manager: this.manager(),
      logger: resolveLogger(this.app),
    }));
    this._bindSingleton('session.csrf.middleware', () => this._makeCsrfMiddleware());

    this._bindSingleton('session.health.service', () => new SessionHealth(this.manager(), config.health || {}));
    this._bindSingleton('session.health', () => this._makeHealthFacade());
    this._bindSingleton('session.health.check', () => {
      if (!this._healthCheck) this._healthCheck = new SessionHealthCheck(this);
      return this._healthCheck;
    });
    this._bindSingleton('session.health.snapshot', () => () => this.health());
    this._bindSingleton('session.readiness', () => () => this.readiness());
    this._bindSingleton('session.liveness', () => () => this.liveness());
    this._bindSingleton('session.diagnostics', () => new SessionDiagnostics(this.manager(), config.diagnostics || {}));
    this._bindSingleton('session.stats', () => () => this.manager().stats());
    this._bindSingleton('session.prometheus', () => (prefix = config.observability?.prefix || 'rawnode_session') => this.manager().prometheus(prefix));
    this._bindSingleton('session.capabilities', () => () => storeCapabilities(this.manager().store));
    this._bindSingleton('session.secretDiagnostics', () => (options = {}) => this.secretDiagnostics(options));

    this._bindRequestScope('session.current', () => {
      const request = safeResolve(this.app, 'request') || safeResolve(this.app, 'http.request');
      return request?.session || null;
    });

    if (provider.registerCommands) this._registerCommands();
    this._registerAliases();
    this._registerTags();
    this._installApplicationHelpers();

    this._registered = true;
    this._state = provider.enabled ? 'registered' : 'disabled';

    dispatch(this.app, 'session:provider:registered', {
      enabled: provider.enabled,
      profile: config.profile,
      driver: normalizeDriver(config.driver),
      stateful: !isStateless(config.driver),
      bindings: this._boundKeys.size,
    });
    dispatch(this.app, 'internal:session:registered', { configuration: this.safeConfig() });
    return this;
  }

  _makeStoreManager() {
    if (this._storeManager) return this._storeManager;
    const config = this._runtimeConfigurationForStores();
    const manager = new SessionStoreManager({
      app: this.app,
      config,
      logger: resolveLogger(this.app),
    });
    this._installStoreExtensions(manager, config);
    this._storeManager = manager;
    return manager;
  }

  _makeManager() {
    if (this._manager) return this._manager;
    const config = this.config();
    const manager = this.storeManager();
    const store = manager.store('default');
    manager.transfer(store);

    const registry = safeResolve(this.app, 'session.registry');
    const revocation = safeResolve(this.app, 'session.revocation');
    const invalidation = safeResolve(this.app, 'session.invalidation');

    this._manager = new SessionManager({
      ...config,
      configuration: this.configuration(),
      secret: config.secret,
      keys: config.keys,
      store: store || false,
      ownsStore: !!store && config.ownership?.store !== false,
      registry: registry || false,
      ownsRegistry: !!registry && config.ownership?.registry !== false,
      revocationService: revocation,
      ownsRevocation: !!revocation && config.ownership?.revocation !== false,
      invalidationBus: invalidation,
      ownsInvalidationBus: !!invalidation && config.ownership?.invalidation !== false,
      serializer: safeResolve(this.app, 'session.serializer'),
      metrics: safeResolve(this.app, 'session.metrics') || false,
      flightRecorder: safeResolve(this.app, 'session.flightRecorder'),
      logger: resolveLogger(this.app),
      events: safeResolve(this.app, 'events'),
    });

    return this._manager;
  }

  _makeCsrfMiddleware() {
    const csrf = this.config().csrf;
    if (csrf === false || csrf?.enabled === false) {
      const passthrough = (_request, _response, next) => typeof next === 'function' ? next() : undefined;
      Object.defineProperty(passthrough, 'disabled', { value: true, enumerable: false });
      return passthrough;
    }
    return createCsrfMiddleware(csrf || {});
  }

  _makeHealthFacade() {
    const provider = this;
    const callable = async function sessionHealth() {
      return provider.health();
    };

    // Preserve the original callable `session.health()` contract while also
    // exposing the richer enterprise health-service methods expected by new
    // readiness registries and operational tooling.
    Object.defineProperties(callable, {
      name: { value: 'sessionHealth', configurable: true },
      check: { value: () => provider.health(), enumerable: false },
      snapshot: { value: () => provider.health(), enumerable: false },
      readiness: { value: () => provider.readiness(), enumerable: false },
      liveness: { value: () => provider.liveness(), enumerable: false },
      service: {
        get() { return safeResolve(provider.app, 'session.health.service'); },
        enumerable: false,
      },
    });
    return callable;
  }

  _makeRegistry() {
    const root = this.config();
    const config = root.registry;
    if (config === false || config?.enabled === false) return null;
    const driver = this._distributedDriver(config?.driver, root.driver);
    const options = { ...(config || {}), ttlMs: config?.ttlMs ?? root.ttlMs };

    // SessionConfiguration's compatibility baseline historically names the
    // in-process registry `memory-registry`. Do not leak that implementation
    // label into a Redis or RawMongo topology when applications provide only a
    // partial registry configuration.
    if (driver !== 'memory' && options.name === 'memory-registry') {
      options.name = 'session-registry';
    }

    if (driver === 'memory') return new MemorySessionRegistry(options);
    if (driver === 'redis') {
      const client = config?.client || this._resolveRedisClient(config, 'registry');
      if (!client) throw new SessionConfigurationError(
        'Redis session registry requires a Redis binding.',
        { code: 'SESSION_REGISTRY_REDIS_MISSING' },
      );
      return new RedisSessionRegistry(client, { ...options, owned: false });
    }
    if (driver === 'mongo') {
      const mongo = config?.mongo || config?.client || this._resolveMongo(config);
      if (!mongo) throw new SessionConfigurationError(
        'Mongo session registry requires a table-capable RawMongo binding.',
        { code: 'SESSION_REGISTRY_MONGO_MISSING' },
      );
      return new MongoSessionRegistry(mongo, { ...options, owned: false });
    }
    throw new SessionConfigurationError(
      `Unsupported session registry driver '${driver}'.`,
      { code: 'SESSION_REGISTRY_DRIVER_INVALID', details: { driver } },
    );
  }

  _makeRevocation() {
    const root = this.config();
    const config = root.revocation || {};
    const enabled = config !== false && config.enabled === true;
    const driver = this._distributedDriver(config.driver, root.driver);
    let store;

    if (!enabled || driver === 'memory') store = new MemoryRevocationEpochStore(config);
    else if (driver === 'redis') {
      const client = config.client || this._resolveRedisClient(config, 'revocation');
      if (!client) throw new SessionConfigurationError(
        'Redis revocation epochs require a Redis binding.',
        { code: 'SESSION_REVOCATION_REDIS_MISSING' },
      );
      store = new RedisRevocationEpochStore(client, { ...config, owned: false });
    } else if (driver === 'mongo') {
      const mongo = config.mongo || config.client || this._resolveMongo(config);
      if (!mongo) throw new SessionConfigurationError(
        'Mongo revocation epochs require a table-capable RawMongo binding.',
        { code: 'SESSION_REVOCATION_MONGO_MISSING' },
      );
      store = new MongoRevocationEpochStore(mongo, { ...config, owned: false });
    } else {
      throw new SessionConfigurationError(
        `Unsupported session revocation driver '${driver}'.`,
        { code: 'SESSION_REVOCATION_DRIVER_INVALID', details: { driver } },
      );
    }

    return new SessionRevocationService(store, { ...config, enabled, owned: true });
  }

  _makeInvalidation() {
    const root = this.config();
    const config = root.invalidation || {};
    if (config.enabled !== true) return null;

    const base = config.client || this._resolveRedisClient(config, 'invalidation');
    const publisher = this._resolveInvalidationRole('publisher', config, base);
    const subscriber = this._resolveInvalidationRole('subscriber', config, base);

    if (!publisher.client || !subscriber.client) {
      const required = config.required === true || this.providerOptions().failFast;
      const error = new SessionConfigurationError(
        'Session invalidation requires dedicated Redis publisher and subscriber bindings, or a duplicable Redis client.',
        { code: 'SESSION_INVALIDATION_REDIS_MISSING' },
      );
      if (required) throw error;
      log(resolveLogger(this.app), 'warn', `[session] ${error.message}`);
      return null;
    }

    const secret = config.secret || primarySecret(root);
    const requireAuthentication = config.requireAuthentication
      ?? this.providerOptions().requireAuthenticatedInvalidation;
    if (requireAuthentication && !secret) {
      throw new SessionConfigurationError(
        'Authenticated session invalidation requires SESSION_INVALIDATION_SECRET or a session key.',
        { code: 'SESSION_INVALIDATION_SECRET_MISSING' },
      );
    }

    const durable = this._makeDurableInvalidation(config, base);
    this._invalidation = new SessionInvalidationBus({
      ...config,
      pub: publisher.client,
      sub: subscriber.client,
      durable: durable?.transport || null,
      ownsPub: publisher.owned,
      ownsSub: subscriber.owned && subscriber.client !== publisher.client,
      ownsDurable: durable?.owned === true,
      secret,
      requireAuthentication,
      logger: resolveLogger(this.app),
    });
    return this._invalidation;
  }

  _makeDurableInvalidation(config, base) {
    const enabled = config.durable === true || config.durable?.enabled === true;
    if (!enabled) return null;
    const durableConfig = isPlain(config.durable) ? deepMerge(config, config.durable) : config;
    let client = durableConfig.client || durableConfig.streamClient || null;
    let owned = false;

    if (!client && durableConfig.streamBinding) client = safeResolve(this.app, durableConfig.streamBinding);
    if (!client) {
      const dedicated = safeResolve(this.app, 'redis.session.invalidation.stream');
      if (dedicated) client = dedicated;
    }
    if (!client && base) {
      const duplicate = duplicateRedis(base, 'session-invalidation-stream');
      if (duplicate) { client = duplicate; owned = true; }
      else if (durableConfig.allowSharedClient === true) client = base;
    }
    if (!client) {
      if (config.required || this.providerOptions().failFast) {
        throw new SessionConfigurationError(
          'Durable session invalidation requires a dedicated or duplicable Redis client.',
          { code: 'SESSION_INVALIDATION_DURABLE_CLIENT_MISSING' },
        );
      }
      log(resolveLogger(this.app), 'warn', '[session] durable invalidation disabled because no dedicated Redis stream client is available.');
      return null;
    }

    const transport = new RedisStreamInvalidationTransport(client, {
      ...durableConfig,
      stream: durableConfig.stream,
      group: durableConfig.group,
      consumer: durableConfig.consumer,
      maxLength: durableConfig.maxLength,
      batchSize: durableConfig.batchSize,
      blockMs: durableConfig.blockMs,
      pollErrorDelayMs: durableConfig.pollErrorDelayMs,
      owned,
    });
    return { transport, owned: true };
  }

  /* ---------------------------------------------------------------------- */
  /* Boot and teardown                                                       */
  /* ---------------------------------------------------------------------- */

  async boot(context = null) {
    if (this._state === 'ready' || this._state === 'degraded' || this._state === 'disabled') return this._manager;
    if (this._bootPromise) return this._bootPromise;
    this._bootPromise = this._boot(context).finally(() => { this._bootPromise = null; });
    return this._bootPromise;
  }

  async _boot(context) {
    if (!this._registered) this.register();
    const startedAt = performance.now();
    const config = this.config();
    const provider = this.providerOptions();
    const logger = resolveLogger(this.app);

    if (!provider.enabled) {
      this._state = 'disabled';
      this._bootReport = Object.freeze({
        ok: true,
        enabled: false,
        state: 'disabled',
        profile: config.profile,
        driver: normalizeDriver(config.driver),
        elapsedMs: roundMs(performance.now() - startedAt),
      });
      dispatch(this.app, 'session:provider:disabled', this._bootReport);
      return null;
    }

    this._state = 'booting';
    dispatch(this.app, 'session:provider:booting', {
      profile: config.profile,
      driver: normalizeDriver(config.driver),
    });

    try {
      const manager = this.manager(); // Eagerly validates secrets, store, and capabilities.
      const invalidation = safeResolve(this.app, 'session.invalidation');
      if (invalidation) {
        await withTimeout(
          this._startInvalidation(invalidation, provider.bootTimeoutMs, context?.signal),
          provider.bootTimeoutMs,
          'Session invalidation startup',
          context?.signal,
        );
      }

      if (provider.viewIntegration) this._installViewIntegration();
      if (provider.syncConsole) await this._syncConsoleRegistry();

      const policy = this._preflightConfiguration(config, provider, { manager, throwOnPolicyFailure: false });
      const doctor = provider.doctorOnBoot || provider.failFast
        ? await withTimeout(
            new SessionDoctorCommand(manager).inspect({ production: config.production, return: true }),
            provider.bootTimeoutMs,
            'Session doctor',
            context?.signal,
          )
        : null;
      const health = provider.healthCheckOnBoot || provider.failFast
        ? await withTimeout(
            safeResolve(this.app, 'session.health.service').check(),
            provider.bootTimeoutMs,
            'Session health check',
            context?.signal,
          )
        : null;

      const failures = [
        ...policy.errors,
        ...(doctor?.ok === false ? doctor.checks.filter((item) => item.ok === false).map((item) => ({
          code: item.code,
          message: item.message,
          details: item.details,
        })) : []),
        ...(health?.ok === false ? [{ code: 'SESSION_HEALTH_NOT_READY', message: 'Session readiness check failed.', details: health.checks }] : []),
      ];
      const warnings = [
        ...policy.warnings,
        ...(doctor?.checks || []).filter((item) => item.details?.warnings?.length).flatMap((item) => item.details.warnings),
      ];
      const ok = failures.length === 0;
      const state = ok ? 'ready' : 'degraded';

      this._state = state;
      this._bootReport = Object.freeze({
        ok,
        enabled: true,
        state,
        profile: config.profile,
        production: config.production,
        driver: manager.store?.name || 'stateless',
        stateful: !!manager.store,
        capabilities: storeCapabilities(manager.store),
        invalidation: !!invalidation,
        doctor,
        health,
        failures,
        warnings,
        elapsedMs: roundMs(performance.now() - startedAt),
        bootedAt: new Date().toISOString(),
      });

      if (!ok && provider.failFast) {
        throw new SessionConfigurationError(
          'Session production-readiness checks failed.',
          {
            code: 'SESSION_BOOT_DIAGNOSTICS_FAILED',
            details: { failed: failures.map((item) => item.code) },
          },
        );
      }

      if (provider.bootSummary) {
        log(logger, ok ? 'info' : 'warn', '[SessionServiceProvider] Ready', {
          state,
          profile: config.profile,
          driver: this._bootReport.driver,
          stateful: this._bootReport.stateful,
          registry: manager.registry?.name || null,
          revocation: manager.revocation?.store?.name || manager.revocation?.name || null,
          invalidation: !!invalidation,
          warnings: warnings.map((item) => item.code || item.message),
          elapsedMs: this._bootReport.elapsedMs,
        });
      }

      dispatch(this.app, ok ? 'session:provider:ready' : 'session:provider:degraded', this.publicBootReport());
      dispatch(this.app, 'session:ready', {
        driver: this._bootReport.driver,
        stateful: this._bootReport.stateful,
        cookieName: manager.cookieName,
      });
      return manager;
    } catch (error) {
      this._state = 'failed';
      this._bootReport = Object.freeze({
        ok: false,
        enabled: true,
        state: 'failed',
        profile: config.profile,
        driver: normalizeDriver(config.driver),
        error: safeError(error),
        elapsedMs: roundMs(performance.now() - startedAt),
        failedAt: new Date().toISOString(),
      });
      dispatch(this.app, 'session:provider:failed', this.publicBootReport());
      await this._closeRuntime({ timeoutMs: provider.shutdownTimeoutMs, suppress: true });
      throw error;
    }
  }

  async teardown(context = null) {
    if (this._state === 'stopped') return this._teardownReport || {
      ok: true,
      state: 'stopped',
      errors: [],
    };
    if (this._teardownPromise) return this._teardownPromise;
    this._teardownPromise = this._teardown(context).finally(() => { this._teardownPromise = null; });
    return this._teardownPromise;
  }

  async _teardown(context) {
    const provider = this.providerOptions();
    const logger = resolveLogger(this.app);
    const startedAt = performance.now();
    this._state = 'stopping';
    dispatch(this.app, 'session:provider:stopping', {});

    const errors = await this._closeRuntime({
      timeoutMs: provider.shutdownTimeoutMs,
      signal: context?.signal,
      suppress: true,
    });

    this._restoreApplicationHelpers();
    this._restoreViewHelpers();
    Session.clearApplication(this.app);
    this._state = 'stopped';

    const report = this._teardownReport = Object.freeze({
      ok: errors.length === 0,
      state: 'stopped',
      errors: errors.map(({ phase, error }) => ({ phase, error: safeError(error) })),
      elapsedMs: roundMs(performance.now() - startedAt),
      stoppedAt: new Date().toISOString(),
    });
    dispatch(this.app, 'session:provider:stopped', report);

    if (errors.length) {
      log(logger, 'warn', '[SessionServiceProvider] Shutdown completed with errors.', report.errors);
      if (provider.teardownFailFast) throw new AggregateError(errors.map((item) => item.error), 'Session provider teardown failed.');
    }
    return report;
  }

  shutdown(context = null) { return this.teardown(context); }
  close(context = null) { return this.teardown(context); }
  async [Symbol.asyncDispose]() { await this.teardown(); }

  async _closeRuntime(options = {}) {
    const errors = [];
    const timeoutMs = positiveInteger(options.timeoutMs, 15_000);

    if (this._manager) {
      try { await withTimeout(this._manager.close(), timeoutMs, 'Session manager shutdown', options.signal); }
      catch (error) { errors.push({ phase: 'manager', error }); }
    }
    if (this._storeManager) {
      try { await withTimeout(this._storeManager.close(), timeoutMs, 'Session store-manager shutdown', options.signal); }
      catch (error) { errors.push({ phase: 'stores', error }); }
    }

    this._manager = null;
    this._storeManager = null;
    this._invalidation = null;
    this._healthCheck = null;
    return errors;
  }

  async _startInvalidation(invalidation, timeoutMs, signal) {
    const clients = new Set([
      invalidation.pub,
      invalidation.sub,
      invalidation.durable?.client,
    ].filter(Boolean));
    for (const client of clients) await ensureClientReady(client, timeoutMs, signal);
    await invalidation.start();
  }

  /* ---------------------------------------------------------------------- */
  /* Runtime services and operational APIs                                   */
  /* ---------------------------------------------------------------------- */

  manager() { return this._manager || safeResolve(this.app, 'session.manager') || this._makeManager(); }
  storeManager() { return this._storeManager || safeResolve(this.app, 'session.store.manager') || this._makeStoreManager(); }

  state() {
    return Object.freeze({
      state: this._state,
      registered: this._registered,
      booted: this._state === 'ready' || this._state === 'degraded',
      degraded: this._state === 'degraded',
      failed: this._state === 'failed',
    });
  }

  bootReport() { return this._bootReport; }
  publicBootReport() { return this._bootReport ? redact(this._bootReport) : null; }
  safeConfig() { return redact(this.config()); }

  secretDiagnostics(options = {}) {
    const config = this.config();
    const report = validateSessionSecrets(config.keys || config.keyRing || config.secrets || config.secret, {
      production: options.production ?? config.production,
      strict: options.strict ?? config.profile === 'strict',
      minBytes: options.minBytes,
    });
    return {
      ok: report.ok,
      keys: report.keys,
      errors: report.errors.map(safeDiagnostic),
      warnings: report.warnings.map(safeDiagnostic),
    };
  }

  async health() {
    const state = this.state();
    if (!this._manager) {
      return {
        ok: state.state === 'registered' || state.state === 'disabled',
        live: state.state !== 'failed' && state.state !== 'stopping' && state.state !== 'stopped',
        ready: state.state === 'disabled',
        state: state.state,
        provider: state,
        boot: this.publicBootReport(),
      };
    }
    const healthService = safeResolve(this.app, 'session.health.service');
    const runtime = healthService?.check ? await healthService.check() : await this._manager.health();
    return {
      ...runtime,
      ok: runtime.ok !== false && this._state !== 'failed',
      ready: runtime.ready ?? runtime.ok !== false,
      live: runtime.live ?? this._state !== 'failed',
      state: this._state,
      provider: state,
      boot: this.publicBootReport(),
    };
  }

  async readiness() {
    const health = await this.health();
    return { ok: health.ready === true, ready: health.ready === true, state: health.state, checks: health.checks || health.base?.checks || null };
  }

  async liveness() {
    const health = await this.health();
    return { ok: health.live !== false, live: health.live !== false, state: health.state };
  }

  async diagnostics(options = {}) {
    const runtime = this._manager
      ? await safeResolve(this.app, 'session.diagnostics')?.explain?.()
      : null;
    return {
      ok: this._state !== 'failed' && runtime?.ok !== false,
      provider: this.state(),
      configuration: this.safeConfig(),
      boot: this.publicBootReport(),
      storeManager: this._storeManager?.snapshot?.() || null,
      runtime,
      bindings: [...this._boundKeys].sort(),
      generatedAt: new Date().toISOString(),
      ...options.extra,
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Integrations                                                            */
  /* ---------------------------------------------------------------------- */

  _registerCommands() {
    for (const [key, Command] of COMMAND_DEFINITIONS) {
      this._bindSingleton(key, () => new Command(this.app));
    }
  }

  _registerAliases() {
    for (const [name, target] of [
      ['session', 'session.manager'],
      ['sessions', 'session.store.manager'],
      ['session.store.default', 'session.store'],
      ['session.registry.default', 'session.registry'],
      ['session.metrics.default', 'session.metrics'],
      ['session.doctor', 'command.session.doctor'],
      ['middleware.session', 'session.middleware'],
      ['session.csrf', 'session.csrf.middleware'],
      ['csrf.middleware', 'session.csrf.middleware'],
      ['middleware.csrf', 'session.csrf.middleware'],
      ['health.session', 'session.health.check'],
    ]) this._alias(name, target);
  }

  _registerTags() {
    this._tag('session.middleware', 'middleware', 'http.middleware', 'session.middleware');
    this._tag('session.middleware.readonly', 'middleware', 'http.middleware', 'session.middleware');
    this._tag('session.csrf.middleware', 'middleware', 'http.middleware', 'csrf.middleware');
    this._tag('session.health.check', 'health.check', 'readiness.check', 'liveness.check');
    this._tag('session.metrics', 'metrics.registry', 'observability');
    for (const [key] of COMMAND_DEFINITIONS) this._tag(key, 'console.command', 'command', 'commands', 'session.command');
  }

  _installApplicationHelpers() {
    const app = this.app;
    this._defineAppMethod('session', () => this.manager());
    this._defineAppMethod('sessions', () => this.storeManager());
    this._defineAppMethod('sessionStore', (name = 'default', overrides = {}) => this.storeManager().store(name, overrides));
    this._defineAppMethod('sessionExtend', (driver, factory, options = {}) => this.storeManager().extend(driver, factory, options));
    // V1 compatibility: app.sessionHealth() returns a health snapshot rather
    // than the service object. The service remains available explicitly.
    this._defineAppMethod('sessionHealth', () => this.health());
    this._defineAppMethod('sessionHealthService', () => safeResolve(app, 'session.health.service'));
    this._defineAppMethod('sessionHealthCheck', () => this.health());
    this._defineAppMethod('sessionReadiness', () => this.readiness());
    this._defineAppMethod('sessionLiveness', () => this.liveness());
    this._defineAppMethod('sessionDiagnostics', (options = {}) => this.diagnostics(options));
    this._defineAppMethod('sessionStats', () => this.manager().stats());
    this._defineAppMethod('sessionPrometheus', (prefix) => this.manager().prometheus(prefix));
    this._defineAppMethod('sessionCapabilities', (name = 'default') => this.storeManager().capabilities(name));
    this._defineAppMethod('csrf', () => safeResolve(app, 'session.csrf.middleware'));
  }

  _installViewIntegration() {
    const view = safeResolve(this.app, 'view');
    if (!view || typeof view.helper !== 'function') return false;
    const request = () => safeResolve(this.app, 'request') || safeResolve(this.app, 'http.request');
    const field = this.config().csrf?.field || '_token';

    this._installViewHelper(view, 'csrf_token', (intent = 'default') => request()?.session?.csrfToken?.(intent) || '');
    this._installViewHelper(view, 'csrf_field', (intent = 'default', name = field) => csrfField(request(), intent, name));
    this._installViewHelper(view, 'csrf_meta', (intent = 'default') => csrfMeta(request(), intent));
    this._installViewHelper(view, 'csrf_header', (intent = 'default', name = 'x-csrf-token') => csrfHeader(request(), intent, name));
    this._installViewHelper(view, 'session', (key = null, fallback = null) => {
      const session = request()?.session;
      if (!session) return key == null ? null : fallback;
      if (key == null) return session;
      return typeof session.get === 'function' ? session.get(key, fallback) : (session[key] ?? fallback);
    });
    this._installViewHelper(view, 'session_id', () => request()?.session?.id || request()?.sessionId || request()?.sessionID || null);
    this._installViewHelper(view, 'old', (key = null, fallback = null) => request()?.session?.old?.(key, fallback) ?? fallback);
    this._installViewHelper(view, 'flash', (key = null, fallback = null) => {
      const session = request()?.session;
      if (!session?.flash) return key == null ? Object.create(null) : fallback;
      const value = key == null ? session.flashAll?.() ?? session.flash() : session.flash(key);
      return value === undefined ? fallback : value;
    });
    this._installViewHelper(view, 'errors', (bag = 'default') => request()?.session?.errors?.(bag) || Object.create(null));
    this._installViewHelper(view, 'has_errors', (bag = 'default') => request()?.session?.hasErrors?.(bag) === true);

    this._installDirective(view, 'csrf', (args) => compileDirectiveCall('csrf_field', args));
    this._installDirective(view, 'csrfMeta', (args) => compileDirectiveCall('csrf_meta', args));
    this._installDirective(view, 'method', (args) => {
      const expression = String(args || '').trim() || "'POST'";
      return `_out += '<input type="hidden" name="_method" value="' + String(${expression}).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">';`;
    });
    return true;
  }

  async _syncConsoleRegistry() {
    const registry = safeResolve(this.app, 'console.registry') || safeResolve(this.app, 'command.registry');
    if (registry?.syncFromContainer) await registry.syncFromContainer(this.app);
  }

  _installViewHelper(view, name, callback) {
    const helpers = view.helpers && typeof view.helpers === 'object' ? view.helpers : null;
    const previous = helpers ? Object.getOwnPropertyDescriptor(helpers, name) : null;
    view.helper(name, callback);
    this._installedViewHelpers.push({ view, helpers, name, callback, previous });
  }

  _installDirective(view, name, callback) {
    if (this._installedDirectives.has(name)) return;
    view.directive?.(name, callback);
    this._installedDirectives.add(name);
  }

  _restoreViewHelpers() {
    for (let index = this._installedViewHelpers.length - 1; index >= 0; index--) {
      const record = this._installedViewHelpers[index];
      if (!record.helpers || record.helpers[record.name] !== record.callback) continue;
      try {
        if (record.previous) Object.defineProperty(record.helpers, record.name, record.previous);
        else delete record.helpers[record.name];
      } catch {}
    }
    this._installedViewHelpers.length = 0;
  }

  /* ---------------------------------------------------------------------- */
  /* Resource resolution                                                     */
  /* ---------------------------------------------------------------------- */

  _runtimeConfigurationForStores() {
    if (this._runtimeStoreConfig) return this._runtimeStoreConfig;
    const config = this.config();
    const runtime = deepMerge(config);

    const cache = this._resolveNativeCache(config.native || {});
    if (cache) {
      runtime.cache = cache;
      runtime.native = { ...(runtime.native || {}), cache, owned: false };
    }

    const redis = this._resolveRedisClient(config.redis || {}, 'store');
    if (redis) runtime.redis = { ...(runtime.redis || {}), client: redis, owned: false };

    const mongo = this._resolveMongo(config.mongo || {});
    if (mongo) runtime.mongo = { ...(runtime.mongo || {}), client: mongo, owned: false };

    const stores = {};
    for (const [name, definition] of Object.entries(isPlain(runtime.stores) ? runtime.stores : {})) {
      const entry = deepMerge(definition);
      const driver = normalizeDriver(entry.driver || runtime.driver);
      if (driver === 'native') {
        const namedCache = this._resolveNativeCache(entry.native || entry);
        if (namedCache) entry.cache = namedCache;
      } else if (driver === 'redis') {
        const namedRedis = this._resolveRedisClient(entry.redis || entry, `store:${name}`);
        if (namedRedis) entry.redis = { ...(entry.redis || {}), client: namedRedis, owned: false };
      } else if (driver === 'mongo') {
        const namedMongo = this._resolveMongo(entry.mongo || entry);
        if (namedMongo) entry.mongo = { ...(entry.mongo || {}), client: namedMongo, owned: false };
      }
      stores[name] = entry;
    }
    runtime.stores = stores;

    this._runtimeStoreConfig = runtime;
    return runtime;
  }

  _resolveNativeCache(config = {}) {
    if (config.cache && typeof config.cache === 'object') return config.cache;
    const bindings = unique([
      config.binding,
      'cache.store.sessions',
      'cache.sessions',
      'cache.session',
      'cache.default',
      'cache',
    ]);
    for (const binding of bindings) {
      const value = safeResolve(this.app, binding);
      if (looksLikeCache(value)) return value;
    }

    const manager = safeResolve(this.app, 'cache.manager');
    try {
      const value = manager?.store?.('sessions');
      if (looksLikeCache(value)) return value;
    } catch {}
    try {
      const value = this.app?.cacheStore?.('sessions');
      if (looksLikeCache(value)) return value;
    } catch {}
    return null;
  }

  _resolveRedisClient(config = {}, role = 'default') {
    if (looksLikeRedis(config.client)) return config.client;
    const roleBinding = role === 'publisher' ? config.publisherBinding
      : role === 'subscriber' ? config.subscriberBinding
        : role === 'stream' ? config.streamBinding
          : config.binding;
    for (const key of unique([
      roleBinding,
      role === 'publisher' ? 'redis.publisher' : null,
      role === 'subscriber' ? 'redis.subscriber' : null,
      role === 'registry' ? 'redis.session.registry' : null,
      role === 'revocation' ? 'redis.session.revocation' : null,
      role.startsWith('store') ? 'redis.sessions' : null,
      'session.redis',
      'redis.sessions',
      'redis.client',
      'redis',
    ])) {
      const value = safeResolve(this.app, key);
      const client = unwrapRedis(value, config.connection);
      if (client) return client;
    }

    const manager = safeResolve(this.app, 'redis.manager');
    const client = unwrapRedis(manager, config.connection);
    return client || null;
  }

  _resolveMongo(config = {}) {
    if (looksLikeMongoTable(config.client)) return config.client;
    if (looksLikeMongoTable(config.mongo)) return config.mongo;
    for (const key of unique([
      config.binding,
      'session.mongo',
      'database',
      'db',
      'mongo.db',
      'rawmongo.db',
      'mongo',
      'rawmongo',
      'mongo.client',
      'rawmongo.client',
    ])) {
      const value = safeResolve(this.app, key);
      const tableClient = unwrapMongo(value, config.connection || config.database);
      if (tableClient) return tableClient;
    }
    return null;
  }

  _resolveInvalidationRole(role, config, base) {
    const direct = role === 'publisher' ? config.pub : config.sub;
    if (direct) return { client: direct, owned: false };
    const binding = role === 'publisher' ? config.publisherBinding : config.subscriberBinding;
    const bound = binding ? safeResolve(this.app, binding) : safeResolve(this.app, `redis.${role}`);
    if (bound) return { client: bound, owned: false };
    const duplicate = duplicateRedis(base, `session-invalidation-${role}`);
    if (duplicate) return { client: duplicate, owned: true };
    if (base && config.allowSharedClient === true) return { client: base, owned: false };
    return { client: null, owned: false };
  }

  _distributedDriver(configured, storeDriver) {
    const driver = normalizeDriver(configured || 'memory');
    if (driver !== 'auto') return driver;
    const store = normalizeDriver(storeDriver);
    if (store === 'redis' && this._resolveRedisClient({}, 'auto')) return 'redis';
    if (store === 'mongo' && this._resolveMongo({})) return 'mongo';
    if (this._resolveRedisClient({}, 'auto')) return 'redis';
    if (this._resolveMongo({})) return 'mongo';
    return 'memory';
  }

  _installStoreExtensions(manager, config) {
    for (const [driver, factory] of Object.entries(isPlain(config.drivers) ? config.drivers : {})) {
      if (typeof factory === 'function' && !BUILTIN_STORE_DRIVERS.has(normalizeDriver(driver))) manager.extend(driver, factory);
    }

    for (const extension of tagged(this.app, 'session.store.driver')) {
      const driver = extension?.driver || extension?.name;
      const factory = extension?.factory || (typeof extension === 'function' ? extension : null);
      if (!driver || typeof factory !== 'function') continue;
      manager.extend(driver, factory, { replace: extension?.replace === true });
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Validation                                                              */
  /* ---------------------------------------------------------------------- */

  _preflightConfiguration(config, provider, options = {}) {
    const errors = [];
    const warnings = [];
    const add = (target, code, message, details = {}) => target.push({ code, message, details });

    const secrets = normalizeKeyRing(config.keys || config.keyRing || config.secrets || config.secret);
    const secretReport = validateSessionSecrets(secrets, {
      production: config.production,
      strict: config.profile === 'strict',
    });
    for (const error of secretReport.errors) add(errors, error.code, error.message, safeDiagnostic(error));
    for (const warning of secretReport.warnings) add(warnings, warning.code, warning.message, safeDiagnostic(warning));

    for (const key of secrets) {
      const raw = typeof key.secret === 'string' ? key.secret : '';
      if (!raw || !PLACEHOLDER_SECRET.test(raw)) continue;
      const target = config.production && provider.strictSecretPlaceholders ? errors : warnings;
      add(target, 'SESSION_SECRET_PLACEHOLDER', `Session key '${key.id}' looks like a development placeholder.`, { keyId: key.id });
    }

    if (config.production && config.cookieOptions?.secure === false) {
      add(errors, 'SESSION_COOKIE_INSECURE_PRODUCTION', 'Production session cookies cannot explicitly disable Secure.');
    }
    if (config.production && Number(config.token?.writeVersion) < 3) {
      add(errors, 'SESSION_TOKEN_V3_REQUIRED', 'Production sessions must write purpose-bound token envelope v3.');
    }
    if (provider.requireDurableStore && !isStateless(config.driver) && !STATEFUL_DURABLE_DRIVERS.has(normalizeDriver(config.driver))) {
      add(errors, 'SESSION_DURABLE_STORE_REQUIRED', 'The active deployment policy requires Redis or Mongo session storage.', { driver: config.driver });
    }

    const registryDriver = this._distributedDriver(config.registry?.driver, config.driver);
    if (provider.requireDistributedRegistry && config.registry?.enabled !== false && !DISTRIBUTED_DRIVERS.has(registryDriver)) {
      add(errors, 'SESSION_DISTRIBUTED_REGISTRY_REQUIRED', 'The active deployment policy requires a Redis or Mongo session registry.', { driver: registryDriver });
    }

    const revocationDriver = this._distributedDriver(config.revocation?.driver, config.driver);
    if (provider.requireDistributedRevocation && config.revocation?.enabled === true && !DISTRIBUTED_DRIVERS.has(revocationDriver)) {
      add(errors, 'SESSION_DISTRIBUTED_REVOCATION_REQUIRED', 'The active deployment policy requires Redis or Mongo revocation epochs.', { driver: revocationDriver });
    }

    if (config.invalidation?.required === true && config.invalidation?.enabled !== true) {
      add(errors, 'SESSION_INVALIDATION_REQUIRED_DISABLED', 'Session invalidation is marked required but is disabled.');
    }

    if (normalizeDriver(config.driver) === 'native' && !this._resolveNativeCache(config.native || {})) {
      add(warnings, 'SESSION_NATIVE_CACHE_LOCAL_FALLBACK', 'No RawNode Cache sessions binding was found; NativeStore will use its bounded local adapter.');
    }

    if (options.manager) {
      const capabilities = storeCapabilities(options.manager.store);
      if (config.conflict !== 'last-write-wins' && !capabilities.atomicCompareAndSwap) {
        add(errors, 'SESSION_ATOMIC_CAS_REQUIRED', 'The selected conflict policy requires atomic compare-and-swap.', { conflict: config.conflict, capabilities });
      }
      if (provider.requireDurableStore && options.manager.store && capabilities.durable !== true) {
        add(errors, 'SESSION_STORE_NOT_DURABLE', 'The resolved session store is not durable.', { capabilities });
      }
    }

    if (errors.length && options.throwOnPolicyFailure) {
      throw new SessionConfigurationError('Session provider policy validation failed.', {
        code: 'SESSION_PROVIDER_POLICY_FAILED',
        details: { failed: errors.map((item) => item.code) },
      });
    }
    return { ok: errors.length === 0, errors, warnings };
  }

  /* ---------------------------------------------------------------------- */
  /* Binding helpers                                                         */
  /* ---------------------------------------------------------------------- */

  _collisionPolicy() { return this.providerOptions().bindingCollision; }

  _prepareBinding(key) {
    if (!has(this.app, key)) return true;
    const policy = this._collisionPolicy();
    if (policy === 'preserve') return false;
    if (policy === 'error') {
      throw new SessionConfigurationError(`Session binding '${key}' already exists.`, {
        code: 'SESSION_BINDING_COLLISION',
        details: { key },
      });
    }
    forget(this.app, key);
    return true;
  }

  _bindValue(key, value) {
    if (!this._prepareBinding(key)) return false;
    bindValue(this.app, key, value);
    this._boundKeys.add(key);
    return true;
  }

  _bindSingleton(key, factory) {
    if (!this._prepareBinding(key)) return false;
    singleton(this.app, key, factory);
    this._boundKeys.add(key);
    return true;
  }

  _bindRequestScope(key, factory) {
    if (!this._prepareBinding(key)) return false;
    requestScope(this.app, key, factory);
    this._boundKeys.add(key);
    return true;
  }

  _alias(name, target) {
    if (has(this.app, name)) {
      const policy = this._collisionPolicy();
      if (policy === 'preserve') return false;
      if (policy === 'error') {
        throw new SessionConfigurationError(`Session alias '${name}' already exists.`, {
          code: 'SESSION_ALIAS_COLLISION',
          details: { name, target },
        });
      }
      forget(this.app, name);
      unalias(this.app, name);
    }
    alias(this.app, name, target);
    this._boundKeys.add(name);
    return true;
  }

  _tag(key, ...values) { tag(this.app, key, ...values); }

  _defineAppMethod(name, callback) {
    if (!this.app || name in this.app) return false;
    const previous = Object.getOwnPropertyDescriptor(this.app, name) || null;
    Object.defineProperty(this.app, name, {
      configurable: true,
      enumerable: false,
      writable: true,
      value: callback,
    });
    this._ownedAppMethods.set(name, { callback, previous });
    return true;
  }

  _restoreApplicationHelpers() {
    for (const [name, record] of this._ownedAppMethods) {
      if (this.app[name] !== record.callback) continue;
      try {
        if (record.previous) Object.defineProperty(this.app, name, record.previous);
        else delete this.app[name];
      } catch {}
    }
    this._ownedAppMethods.clear();
  }
}

/* -------------------------------------------------------------------------- */
/* Utility functions                                                          */
/* -------------------------------------------------------------------------- */

function isPlain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepMerge(...values) {
  const output = {};
  for (const value of values) {
    if (!isPlain(value)) continue;
    for (const [key, child] of Object.entries(value)) {
      output[key] = isPlain(child) && isPlain(output[key])
        ? deepMerge(output[key], child)
        : cloneConfigurationValue(child);
    }
  }
  return output;
}

function cloneConfigurationValue(value) {
  if (Array.isArray(value)) return value.map(cloneConfigurationValue);
  if (!isPlain(value)) return value;
  const output = {};
  for (const [key, child] of Object.entries(value)) output[key] = cloneConfigurationValue(child);
  return output;
}

function configGet(config, key, fallback) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    let cursor = config;
    for (const part of String(key || '').split('.').filter(Boolean)) cursor = cursor?.[part];
    return cursor === undefined ? fallback : cursor;
  } catch { return fallback; }
}

function safeResolve(app, key, fallback = null) {
  if (!key) return fallback;
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

function resolveLogger(app) {
  return safeResolve(app, 'logger') || safeResolve(app, 'log') || console;
}

function has(app, key) {
  try { return app?.container?.has?.(key) || app?.has?.(key) || false; }
  catch { return false; }
}

function forget(app, key) {
  try { return app?.container?.forget?.(key, { dispose: false }) || false; }
  catch { return false; }
}

function unalias(app, key) {
  try { return app?.container?.unalias?.(key) || false; }
  catch { return false; }
}

function bindValue(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.bindValue === 'function') return app.container.bindValue(key, value);
  if (typeof app?.singleton === 'function') return app.singleton(key, () => value);
  if (typeof app?.bind === 'function') return app.bind(key, () => value, { singleton: true });
  throw new Error(`Application cannot bind '${key}'.`);
}

function singleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true });
  throw new Error(`Application cannot bind singleton '${key}'.`);
}

function requestScope(app, key, factory) {
  if (typeof app?.container?.requestScope === 'function') return app.container.requestScope(key, factory);
  if (typeof app?.requestScope === 'function') return app.requestScope(key, factory);
  return singleton(app, key, factory);
}

function alias(app, name, target) {
  if (typeof app?.container?.alias === 'function') return app.container.alias(name, target);
  return singleton(app, name, () => safeResolve(app, target));
}

function tag(app, key, ...values) {
  try { app?.container?.tag?.(key, ...values.flat().filter(Boolean)); }
  catch {}
}

function tagged(app, name) {
  try {
    const value = app?.container?.tagged?.(name) ?? app?.tagged?.(name);
    return Array.isArray(value) ? value : value ? [...value] : [];
  } catch { return []; }
}

function normalizeDriver(value) {
  const driver = String(value || '').trim().toLowerCase();
  if (driver === 'mongodb') return 'mongo';
  if (driver === 'cookie' || driver === 'cookies') return 'stateless';
  return driver || 'native';
}

function isStateless(value) { return normalizeDriver(value) === 'stateless'; }

function looksLikeCache(value) {
  return !!value && typeof value === 'object'
    && (typeof value.set === 'function' || typeof value.put === 'function')
    && (typeof value.get === 'function' || typeof value.getOrFetch === 'function');
}

function looksLikeRedis(value) {
  return !!value && typeof value === 'object'
    && typeof value.get === 'function'
    && typeof value.set === 'function';
}

function unwrapRedis(value, connection = null) {
  if (looksLikeRedis(value)) return value;
  try {
    const selected = value?.connection?.(connection || undefined);
    if (looksLikeRedis(selected)) return selected;
  } catch {}
  try {
    const selected = value?.default?.();
    if (looksLikeRedis(selected)) return selected;
  } catch {}
  try {
    const selected = value?.client?.(connection || undefined);
    if (looksLikeRedis(selected)) return selected;
  } catch {}
  return null;
}

function looksLikeMongoTable(value) { return !!value && typeof value === 'object' && typeof value.table === 'function'; }

function unwrapMongo(value, connection = null) {
  if (looksLikeMongoTable(value)) return value;
  try {
    const db = value?.db?.(connection || undefined);
    if (looksLikeMongoTable(db)) return db;
  } catch {}
  try {
    const selected = value?.connection?.(connection || undefined);
    if (looksLikeMongoTable(selected)) return selected;
    const db = selected?.db?.();
    if (looksLikeMongoTable(db)) return db;
  } catch {}
  try {
    const client = value?.client?.(connection || undefined);
    const db = client?.db?.(connection || undefined);
    if (looksLikeMongoTable(db)) return db;
  } catch {}
  return null;
}

function duplicateRedis(client, name) {
  if (!client) return null;
  try { return client.duplicate?.({ role: name, name }) || client.duplicate?.() || null; }
  catch { return null; }
}

async function ensureClientReady(client, timeoutMs, signal) {
  if (!client || client.isReady?.() === true || client.ready === true) return client;
  if (signal?.aborted) throw abortError(signal.reason);
  if (typeof client.connectAsync === 'function') {
    await client.connectAsync({ timeoutMs, signal });
    return client;
  }
  if (typeof client.ready === 'function') {
    await withTimeout(client.ready({ timeoutMs, signal }), timeoutMs, 'Redis client readiness', signal);
    return client;
  }
  if (typeof client.connect === 'function') {
    const result = client.connect();
    if (result && typeof result.then === 'function') await withTimeout(result, timeoutMs, 'Redis client connection', signal);
  }
  return client;
}

function primarySecret(config) {
  if (config.secret) return config.secret;
  const ring = normalizeKeyRing(config.keys || config.keyRing || config.secrets);
  return ring[0]?.secret || null;
}

function compileDirectiveCall(helper, args) {
  const raw = String(args || '').trim();
  return raw ? `_out += ${helper}(${raw});` : `_out += ${helper}();`;
}

function unique(values) { return [...new Set(values.filter(Boolean).map(String))]; }
function enumValue(value, allowed, fallback) { const normalized = String(value || '').trim(); return allowed.includes(normalized) ? normalized : fallback; }
function positiveInteger(value, fallback) { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : fallback; }
function roundMs(value) { return Math.round(Number(value || 0) * 100) / 100; }

function safeDiagnostic(value = {}) {
  const output = {};
  for (const key of ['code', 'keyId', 'bytes', 'minBytes', 'message']) if (value[key] !== undefined) output[key] = value[key];
  return output;
}

function redact(value, key = '') {
  if (Array.isArray(value)) {
    if (key === 'keys' || key === 'keyRing') return value.map((entry) => ({ id: entry?.id || entry?.kid || '[key]', secret: '[redacted]' }));
    return value.map((entry) => redact(entry));
  }
  if (!value || typeof value !== 'object') {
    if (['secret', 'secrets', 'password', 'passphrase'].includes(key)) return value == null ? value : '[redacted]';
    return value;
  }
  const output = {};
  for (const [childKey, child] of Object.entries(value)) {
    if (['secret', 'secrets', 'password', 'passphrase'].includes(childKey)) output[childKey] = child == null ? child : '[redacted]';
    else if (childKey === 'keys' || childKey === 'keyRing') output[childKey] = Array.isArray(child)
      ? child.map((entry) => ({ id: entry?.id || entry?.kid || '[key]', secret: '[redacted]' }))
      : '[redacted]';
    else output[childKey] = redact(child, childKey);
  }
  return output;
}

function safeError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code || null,
    message: error?.message || String(error),
    retryable: error?.retryable === true,
  };
}

function log(logger, level, ...args) {
  const method = logger?.[level] || logger?.log || console.log;
  try { method.call(logger, ...args); }
  catch { try { console.log(...args); } catch {} }
}

function dispatch(app, event, payload) {
  const events = safeResolve(app, 'events');
  try {
    if (events?.dispatch) return events.dispatch(event, payload);
    if (events?.emit) return events.emit(event, payload);
  } catch {}
  return undefined;
}

function abortError(reason) {
  if (reason instanceof Error) return reason;
  const error = new Error('Operation aborted.');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

function withTimeout(promise, timeoutMs, label, signal = null) {
  const deadline = Number(timeoutMs) || 0;
  if (!deadline && !signal) return Promise.resolve(promise);
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      callback(value);
    };
    const onAbort = () => finish(reject, abortError(signal?.reason));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (deadline > 0) {
      timer = setTimeout(() => {
        const error = new Error(`${label} timed out after ${deadline}ms.`);
        error.code = 'SESSION_PROVIDER_TIMEOUT';
        finish(reject, error);
      }, deadline);
      timer.unref?.();
    }
    Promise.resolve(promise).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error),
    );
  });
}

export { SESSION_COMMANDS };
export default SessionServiceProvider;
