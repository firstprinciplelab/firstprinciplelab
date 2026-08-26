'use strict';

// src/foundation/providers/HashServiceProvider.js

import { timingSafeEqual } from 'node:crypto';
import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';

import { Hash, HashManager } from '#hash/hash/index.js';
import { AuthHasherAdapter } from '#hash/integrations/AuthHasherAdapter.js';
import { assertHashConfig } from '#hash/config/validate.js';
import {
  HashDoctorCommand,
  HashCapabilitiesCommand,
  HashSelfTestCommand,
  HashPolicyCommand,
  HashInspectCommand,
  HashCalibrateCommand,
  HashBenchmarkCommand,
  HashMigrationPlanCommand,
} from '#hash/console/index.js';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const COMMAND_TAG = 'console.command';
const HASH_PLUGIN_TAG = 'hash.plugin';
const COMPATIBILITY_PROFILES = new Set(['focused-v1', 'core-v1', 'app-v1']);
const PRODUCTION_PROFILES_REQUIRING_PEPPER = new Set(['balanced', 'hardened', 'argon2id', 'fips']);
const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;
const SECRET_PLACEHOLDER = /(?:change[_-]?me|replace[_-]?me|your[_-].*(?:secret|pepper)|example|super[_-]?secret|secret[_-]?pepper|rawnode[_-]?dev|development[_-]?only|test[_-]?(?:secret|pepper))/i;

const PROVIDER_ONLY_KEYS = new Set([
  'enabled',
  'failFast',
  'validateOnBoot',
  'healthCheckOnBoot',
  'selfTestOnBoot',
  'bootSummary',
  'eagerInitialize',
  'lazy',
  'shutdownTimeoutMs',
  'drainOnShutdown',
  'requirePepper',
  'minPepperBytes',
  'emitEvents',
  'emitOperationEvents',
  'exposeAppHelpers',
  'pepperResolverBinding',
  'provider',
  'health',
  'shutdown',
]);

const COMMANDS = Object.freeze({
  'command.hash.doctor': HashDoctorCommand,
  'command.hash.capabilities': HashCapabilitiesCommand,
  'command.hash.self-test': HashSelfTestCommand,
  'command.hash.policy': HashPolicyCommand,
  'command.hash.inspect': HashInspectCommand,
  'command.hash.calibrate': HashCalibrateCommand,
  'command.hash.bench': HashBenchmarkCommand,
  'command.hash.migrate-plan': HashMigrationPlanCommand,
});

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class RawNodeHashProviderError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'RawNodeHashProviderError';
    this.code = options.code || 'HASH_PROVIDER_ERROR';
    this.details = options.details || null;
  }
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * RawNode enterprise Hash provider.
 *
 * Lifecycle contract:
 * - register(): synchronous bindings only
 * - init(): constructs the application-scoped runtime and installs plugins
 * - boot(): validates runtime capabilities, policy, keyring, and self-tests
 * - teardown(): drains KDF work, closes workers, and zeroizes retained keys
 */
export class HashServiceProvider {
  static dependencies = ['app'];

  // AuthServiceProvider currently registers at priority 8. Registering Hash at
  // 9 intentionally replaces Auth's legacy auth.hasher factory after all Auth
  // bindings exist, while still doing so before any provider boot method runs.
  static priority = 9;
  static deferred = false;

  static provides = Object.freeze([
    'hash',
    'hash.manager',
    'hash.runtime',
    'hash.auth',
    'auth.hasher',
    'hash.password',
    'hash.digest',
    'hash.hmac',
    'hash.mac',
    'hash.metrics',
    'hash.health',
    'hash.diagnostics',
    'hash.audit',
    'hash.keyring',
    'hash.scheduler',
    'hash.workers',
    'hash.plugins',
    'hash.hooks',
    'hash.scope',
    'hash.config',
    'hash.validation',
    'hash.capabilities',
    'hash.prometheus',
    'hash.stats',
    'hash.doctor',
    'Hash',
    'HashManager',
    ...Object.keys(COMMANDS),
  ]);

  constructor(app) {
    this.app = app;
    this._settings = null;
    this._manager = null;
    this._validation = null;
    this._bootReport = null;
    this._registered = false;
    this._initialized = false;
    this._booted = false;
    this._closing = null;
    this._installedPlugins = new Set();
  }

  register() {
    if (this._registered) return;

    const app = this.app;
    const config = safeResolve(app, 'config', null);
    const logger = resolveLogger(app);

    this._settings = normalizeHashSettings(app, config, logger);
    this._validation = this._settings.validation;

    for (const finding of this._settings.findings) {
      const level = finding.severity === 'error' ? 'error' : 'warn';
      log(logger, level, '[HashServiceProvider] configuration finding', finding);
    }

    this._registerBindings();
    this._registerCommands();
    this._installRequestScope();
    this._installAppHelpers();

    this._registered = true;

    dispatch(resolveEvents(app), 'hash:provider:registered', {
      profile: this._settings.profile,
      production: this._settings.production,
      executionMode: this._settings.public.runtime.execution?.mode || 'native',
      validation: publicValidation(this._validation),
    });

    if (this._settings.provider.bootSummary) {
      log(logger, 'debug', '[HashServiceProvider] bindings registered', {
        profile: this._settings.profile,
        production: this._settings.production,
        authBridge: true,
        commandCount: Object.keys(COMMANDS).length,
      });
    }
  }

  async init() {
    if (this._initialized) return;
    this._initialized = true;

    // All provider register() methods have completed before init() runs. This
    // makes tagged plugins and an external pepper resolver safely discoverable
    // before AuthServiceProvider boot resolves the canonical auth.hasher.
    const shouldWarm =
      this._settings.provider.eagerInitialize ||
      hasBinding(this.app, 'auth') ||
      safeTaggedKeys(this.app, HASH_PLUGIN_TAG).length > 0;

    if (!shouldWarm) return;

    const manager = this.app.resolve('hash.manager');
    await this._installTaggedPlugins(manager);
  }

  async boot(context = {}) {
    if (this._booted) return;

    const app = this.app;
    const logger = resolveLogger(app);
    const events = resolveEvents(app);
    const settings = this._settings;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(app);
    const selfTestOnBoot = startBackground && settings.provider.selfTestOnBoot;

    dispatch(events, 'hash:provider:booting', {
      profile: settings.profile,
      production: settings.production,
      validateOnBoot: settings.provider.validateOnBoot,
      selfTestOnBoot,
    });

    try {
      const manager = this._manager || app.resolve('hash.manager');
      await this._installTaggedPlugins(manager);

      let report = manager.health();

      if (settings.provider.validateOnBoot || settings.provider.healthCheckOnBoot) {
        report = await withTimeout(
          manager.doctor({ selfTest: selfTestOnBoot }),
          settings.provider.bootTimeoutMs,
          'RawNode Hash boot validation',
        );
      } else if (selfTestOnBoot) {
        const selfTest = await withTimeout(
          manager.healthService.selfTest(),
          settings.provider.bootTimeoutMs,
          'RawNode Hash self-test',
        );
        report = Object.freeze({ ...manager.health(), selfTest });
      }

      this._bootReport = report;

      if (report?.ok === false) {
        const error = new RawNodeHashProviderError(
          'RawNode Hash failed its boot health validation.',
          {
            code: 'HASH_BOOT_VALIDATION_FAILED',
            details: safeHealthSummary(report),
          },
        );

        if (settings.provider.failFast) throw error;
        log(logger, 'error', '[HashServiceProvider] boot health validation failed', error.details);
      }

      this._booted = true;

      if (settings.provider.bootSummary) {
        const health = manager.health();
        log(logger, 'info', '[HashServiceProvider] Ready', {
          profile: manager.profileName,
          passwordAlgorithms: health.capabilities?.algorithms?.password || [],
          digestAlgorithms: health.capabilities?.algorithms?.hash || [],
          executionMode: settings.public.runtime.execution?.mode || 'native',
          pepperConfigured: health.pepper?.configured === true,
          primaryPepperId: health.pepper?.primaryId || null,
          runtimeFips: health.fips?.runtime === true,
          workerPoolSize: health.workerPool?.size ?? 0,
          schedulerConcurrency: health.scheduler?.concurrency ?? null,
        });
      }

      dispatch(events, 'hash:provider:ready', {
        profile: manager.profileName,
        health: safeHealthSummary(report),
      });
    } catch (error) {
      this._booted = false;
      log(logger, 'error', '[HashServiceProvider] Boot failed', safeError(error));
      dispatch(events, 'hash:provider:failed', { error: safeError(error) });
      if (settings.provider.failFast) throw error;
    }
  }

  async teardown() {
    if (this._closing) return this._closing;
    if (!this._manager) return;

    const manager = this._manager;
    const logger = resolveLogger(this.app);
    const events = resolveEvents(this.app);
    const settings = this._settings;

    this._closing = (async () => {
      dispatch(events, 'hash:provider:tearing-down', {
        profile: manager.profileName,
        scheduler: manager.scheduler?.snapshot?.() || null,
      });

      try {
        await withTimeout(
          manager.dispose({
            drain: settings.provider.drainOnShutdown,
            timeoutMs: settings.provider.shutdownTimeoutMs,
          }),
          settings.provider.shutdownTimeoutMs,
          'RawNode Hash shutdown',
        );

        dispatch(events, 'hash:provider:stopped', {
          profile: manager.profileName,
          drained: settings.provider.drainOnShutdown,
        });
      } catch (error) {
        log(logger, 'warn', '[HashServiceProvider] graceful shutdown failed', safeError(error));
        dispatch(events, 'hash:provider:teardown-failed', { error: safeError(error) });
      } finally {
        this._booted = false;
        this._initialized = false;
      }
    })();

    try {
      await this._closing;
    } finally {
      this._closing = null;
    }
  }

  // Compatibility with alternate framework lifecycle spellings.
  async tearDown() { return this.teardown(); }
  async shutdown() { return this.teardown(); }
  async terminate() { return this.teardown(); }

  _registerBindings() {
    const app = this.app;

    bindSingleton(app, 'hash.config', () => this._settings.public);
    bindSingleton(app, 'hash.validation', () => publicValidation(this._validation));

    bindSingleton(app, 'hash.manager', () => this._createManager());
    bindSingleton(app, 'hash', () => app.resolve('hash.manager'));
    alias(app, 'hash.runtime', 'hash.manager');
    alias(app, 'hashing', 'hash.manager');

    bindSingleton(app, 'hash.password', () => app.resolve('hash.manager').passwordService);
    bindSingleton(app, 'hash.digest', () => app.resolve('hash.manager').digestService);
    bindSingleton(app, 'hash.hmac', () => app.resolve('hash.manager').macService);
    alias(app, 'hash.mac', 'hash.hmac');

    bindSingleton(app, 'hash.metrics', () => app.resolve('hash.manager').metrics);
    bindSingleton(app, 'hash.health', () => app.resolve('hash.manager').healthService);
    bindSingleton(app, 'hash.diagnostics', () => app.resolve('hash.manager').diagnostics);
    bindSingleton(app, 'hash.audit', () => app.resolve('hash.manager').audit);
    bindSingleton(app, 'hash.keyring', () => app.resolve('hash.manager').keyring);
    bindSingleton(app, 'hash.scheduler', () => app.resolve('hash.manager').scheduler);
    bindSingleton(app, 'hash.workers', () => app.resolve('hash.manager').workerPool);
    bindSingleton(app, 'hash.plugins', () => app.resolve('hash.manager').pluginManager);
    bindSingleton(app, 'hash.hooks', () => app.resolve('hash.manager').hookBus);

    bindSingleton(app, 'hash.capabilities', () => () => app.resolve('hash.manager').capabilities());
    bindSingleton(app, 'hash.prometheus', () => () => app.resolve('hash.manager').prometheus());
    bindSingleton(app, 'hash.stats', () => () => app.resolve('hash.manager').enterpriseStats());
    bindSingleton(app, 'hash.doctor', () => (options = {}) => app.resolve('hash.manager').doctor(options));

    bindSingleton(app, 'hash.auth', () => {
      const authConfig = safeResolve(app, 'auth.config', null);
      const hashing = isPlainObject(authConfig?.hashing) ? authConfig.hashing : {};

      return new AuthHasherAdapter(app.resolve('hash.manager'), {
        universal: true,
        secret: firstDefined(
          hashing.secret,
          process.env.AUTH_TOKEN_SECRET,
          process.env.APP_KEY,
          process.env.RAWNODE_APP_KEY,
        ),
        tokenHash: firstDefined(
          hashing.tokenHash,
          process.env.AUTH_TOKEN_HASH,
          'hmac-sha256',
        ),
        tokenEncoding: firstDefined(
          hashing.tokenEncoding,
          process.env.AUTH_TOKEN_ENCODING,
          'hex',
        ),
      });
    });

    // This intentionally replaces AuthServiceProvider's legacy AuthCrypto
    // binding. Existing password formats remain accepted by universal verify.
    bindSingleton(app, 'auth.hasher', () => app.resolve('hash.auth'));
    alias(app, 'hasher', 'hash.auth');

    bindSingleton(app, 'Hash', () => Hash);
    bindSingleton(app, 'HashManager', () => HashManager);

    tag(app, 'hash.manager', 'hash', 'security', 'cryptography');
    tag(app, 'hash.auth', 'hash', 'auth', 'security');
    tag(app, 'hash.metrics', 'hash', 'observability');
    tag(app, 'hash.health', 'hash', 'observability');
    tag(app, 'hash.diagnostics', 'hash', 'observability');
  }

  _registerCommands() {
    for (const [binding, Command] of Object.entries(COMMANDS)) {
      bindSingleton(this.app, binding, () => new Command(this.app));
      tag(this.app, binding, COMMAND_TAG, 'hash.command');
    }
  }

  _installRequestScope() {
    const container = this.app?.container;
    if (!container || typeof container.requestScope !== 'function' || container.has?.('hash.scope')) return;

    container.requestScope('hash.scope', () => {
      const request = safeResolve(this.app, 'request', null);
      const tenant = safeResolve(this.app, 'tenant', null);
      const context = compactObject({
        requestId: firstDefined(
          request?.id,
          request?.requestId,
          request?.context?.requestId,
        ),
        correlationId: firstDefined(
          request?.correlationId,
          request?.context?.correlationId,
        ),
        tenantId: firstDefined(
          tenant?.id,
          tenant?._id,
          request?.tenant?.id,
          request?.tenant?._id,
          request?.tenantId,
        ),
      });

      return this.app.resolve('hash.manager').with(context);
    });
  }

  _installAppHelpers() {
    if (!this._settings.provider.exposeAppHelpers) return;

    const app = this.app;

    if (typeof app.hash !== 'function') {
      app.hash = (options = null) => {
        const manager = app.resolve('hash.manager');
        return options && typeof options === 'object' ? manager.with(options) : manager;
      };
    }

    if (typeof app.hasher !== 'function') {
      app.hasher = () => app.resolve('hash.auth');
    }

    if (typeof app.hashForTenant !== 'function') {
      app.hashForTenant = (tenantId) => app.resolve('hash.manager').forTenant(tenantId);
    }

    if (typeof app.hashScope !== 'function') {
      app.hashScope = () => app.resolve('hash.scope');
    }

    if (typeof app.hashHealth !== 'function') {
      app.hashHealth = () => app.resolve('hash.manager').health();
    }

    if (typeof app.hashMetrics !== 'function') {
      app.hashMetrics = () => app.resolve('hash.manager').enterpriseStats();
    }

    if (typeof app.hashPrometheus !== 'function') {
      app.hashPrometheus = () => app.resolve('hash.manager').prometheus();
    }
  }

  _createManager() {
    if (this._manager) return this._manager;

    const runtimeOptions = mergeObjects(this._settings.runtime);
    const resolverBinding = this._settings.provider.pepperResolverBinding;

    if (!runtimeOptions.pepperResolver && resolverBinding) {
      const resolver = safeResolve(this.app, resolverBinding, null);
      if (resolver && (typeof resolver === 'function' || typeof resolver.resolve === 'function')) {
        runtimeOptions.pepperResolver = resolver;
      }
    }

    const Engine = COMPATIBILITY_PROFILES.has(this._settings.profile) ? Hash : HashManager;
    const manager = new Engine(runtimeOptions);

    this._manager = manager;
    this._wireManagerEvents(manager);
    return manager;
  }

  _wireManagerEvents(manager) {
    if (!this._settings.provider.emitEvents) return;

    const events = resolveEvents(this.app);
    if (!events) return;

    manager.on('hash:error', (error, context) => {
      dispatch(events, 'hash:error', {
        error: safeError(error),
        context: safeDiagnosticValue(context),
      });
    });

    manager.on('close', () => {
      dispatch(events, 'hash:runtime:closed', { profile: manager.profileName });
    });

    if (this._settings.provider.emitOperationEvents) {
      manager.on('operation', (name, payload) => {
        dispatch(events, 'hash:operation', {
          name,
          payload: safeDiagnosticValue(payload),
        });
      });
    }
  }

  async _installTaggedPlugins(manager) {
    const tagged = safeTagged(this.app, HASH_PLUGIN_TAG);

    for (const candidate of tagged) {
      const plugin = candidate?.plugin || candidate;
      const options = candidate?.plugin ? (candidate.options || {}) : {};
      const name = String(options.name || plugin?.pluginName || plugin?.name || 'anonymous');
      const identity = `${name}:${options.version || plugin?.version || ''}`;
      if (this._installedPlugins.has(identity)) continue;

      await manager.useAsync(plugin, options);
      this._installedPlugins.add(identity);

      dispatch(resolveEvents(this.app), 'hash:plugin:installed', {
        name,
        version: options.version || plugin?.version || null,
      });
    }
  }
}

export default HashServiceProvider;

/* -------------------------------------------------------------------------- */
/* Configuration normalization                                                */
/* -------------------------------------------------------------------------- */

function normalizeHashSettings(app, config, logger) {
  const legacy = asPlainObject(configGet(config, 'hashing', {}));
  const current = asPlainObject(configGet(config, 'hash', {}));
  const raw = mergeObjects(legacy, current);

  const environment = String(firstDefined(
    envString('APP_ENV'),
    envString('NODE_ENV'),
    raw.env,
    'development',
  )).toLowerCase();

  const production = firstDefined(
    envBool('HASH_PRODUCTION'),
    normalizeBool(raw.production, undefined),
    environment === 'production',
  ) === true;

  const explicitlyConfigured =
    Object.keys(raw).length > 0 ||
    envString('HASH_PROFILE') !== undefined;

  const profile = String(firstDefined(
    envString('HASH_PROFILE'),
    raw.profile,
    explicitlyConfigured ? 'balanced' : 'focused-v1',
  ));

  const providerRaw = asPlainObject(raw.provider);
  const healthRaw = asPlainObject(raw.health);
  const shutdownRaw = asPlainObject(raw.shutdown);

  const validateOnBoot = firstDefined(
    envBool('HASH_VALIDATE_ON_BOOT'),
    normalizeBool(raw.validateOnBoot, undefined),
    normalizeBool(healthRaw.validateOnBoot, undefined),
    production,
  ) === true;

  const provider = Object.freeze({
    failFast: firstDefined(
      envBool('HASH_FAIL_FAST'),
      normalizeBool(raw.failFast, undefined),
      normalizeBool(providerRaw.failFast, undefined),
      production,
    ) === true,

    validateOnBoot,

    healthCheckOnBoot: firstDefined(
      envBool('HASH_HEALTH_CHECK_ON_BOOT'),
      normalizeBool(raw.healthCheckOnBoot, undefined),
      normalizeBool(healthRaw.onBoot, undefined),
      validateOnBoot,
    ) === true,

    selfTestOnBoot: firstDefined(
      envBool('HASH_SELF_TEST_ON_BOOT'),
      normalizeBool(raw.selfTestOnBoot, undefined),
      normalizeBool(healthRaw.selfTest, undefined),
      validateOnBoot,
    ) === true,

    bootSummary: firstDefined(
      envBool('HASH_BOOT_SUMMARY'),
      normalizeBool(raw.bootSummary, undefined),
      normalizeBool(providerRaw.bootSummary, undefined),
      true,
    ) === true,

    eagerInitialize: firstDefined(
      envBool('HASH_EAGER_INITIALIZE'),
      envBool('HASH_EAGER_INIT'),
      raw.lazy == null ? undefined : !normalizeBool(raw.lazy, false),
      normalizeBool(raw.eagerInitialize, undefined),
      normalizeBool(providerRaw.eagerInitialize, undefined),
      true,
    ) === true,

    bootTimeoutMs: positiveInt(firstDefined(
      envInt('HASH_BOOT_TIMEOUT_MS'),
      raw.bootTimeoutMs,
      healthRaw.timeoutMs,
      30_000,
    ), 30_000),

    shutdownTimeoutMs: positiveInt(firstDefined(
      envInt('HASH_SHUTDOWN_TIMEOUT_MS'),
      raw.shutdownTimeoutMs,
      shutdownRaw.timeoutMs,
      30_000,
    ), 30_000),

    drainOnShutdown: firstDefined(
      envBool('HASH_DRAIN_ON_SHUTDOWN'),
      normalizeBool(raw.drainOnShutdown, undefined),
      normalizeBool(shutdownRaw.drain, undefined),
      true,
    ) === true,

    requirePepper: firstDefined(
      envBool('HASH_REQUIRE_PEPPER'),
      normalizeBool(raw.requirePepper, undefined),
      normalizeBool(providerRaw.requirePepper, undefined),
      production && PRODUCTION_PROFILES_REQUIRING_PEPPER.has(profile),
    ) === true,

    minPepperBytes: positiveInt(firstDefined(
      envInt('HASH_MIN_PEPPER_BYTES'),
      raw.minPepperBytes,
      providerRaw.minPepperBytes,
      production ? 32 : 16,
    ), production ? 32 : 16),

    emitEvents: firstDefined(
      envBool('HASH_EMIT_EVENTS'),
      normalizeBool(raw.emitEvents, undefined),
      normalizeBool(raw.events?.enabled, undefined),
      true,
    ) === true,

    emitOperationEvents: firstDefined(
      envBool('HASH_EMIT_OPERATION_EVENTS'),
      normalizeBool(raw.emitOperationEvents, undefined),
      normalizeBool(raw.events?.operations, undefined),
      false,
    ) === true,

    exposeAppHelpers: firstDefined(
      envBool('HASH_APP_HELPERS'),
      normalizeBool(raw.exposeAppHelpers, undefined),
      normalizeBool(providerRaw.exposeAppHelpers, undefined),
      true,
    ) === true,

    pepperResolverBinding: String(firstDefined(
      envString('HASH_PEPPER_RESOLVER_BINDING'),
      raw.pepperResolverBinding,
      providerRaw.pepperResolverBinding,
      'hash.pepperResolver',
    )),
  });

  const runtime = mergeObjects(raw);
  for (const key of PROVIDER_ONLY_KEYS) delete runtime[key];

  runtime.profile = profile;
  runtime.production = production;
  runtime.logger = logger;

  applyDefined(runtime, {
    fipsOnly: firstDefined(envBool('HASH_FIPS_ONLY'), normalizeBool(raw.fipsOnly, undefined)),
    enforceRuntimeFips: firstDefined(
      envBool('HASH_ENFORCE_RUNTIME_FIPS'),
      normalizeBool(raw.enforceRuntimeFips, undefined),
    ),
    canonicalVersion: firstDefined(envString('HASH_CANONICAL_VERSION'), raw.canonicalVersion),
  });

  const normalizedPolicy = normalizeLegacyPolicyConfig(raw);
  if (normalizedPolicy) runtime.policy = normalizedPolicy;

  runtime.execution = mergeObjects(raw.execution, {
    mode: firstDefined(envString('HASH_EXECUTION_MODE'), raw.execution?.mode),
    scheduler: compactObject({
      concurrency: firstDefined(envInt('HASH_CONCURRENCY'), raw.execution?.scheduler?.concurrency),
      maxQueue: firstDefined(envInt('HASH_MAX_QUEUE'), raw.execution?.scheduler?.maxQueue),
      maxQueuedBytes: firstDefined(envInt('HASH_MAX_QUEUED_BYTES'), raw.execution?.scheduler?.maxQueuedBytes),
      maxActivePerTenant: firstDefined(envInt('HASH_MAX_ACTIVE_PER_TENANT'), raw.execution?.scheduler?.maxActivePerTenant),
      queueTimeoutMs: firstDefined(envInt('HASH_QUEUE_TIMEOUT_MS'), raw.execution?.scheduler?.queueTimeoutMs),
      operationTimeoutMs: firstDefined(envInt('HASH_OPERATION_TIMEOUT_MS'), raw.execution?.scheduler?.operationTimeoutMs),
    }),
    worker: compactObject({
      size: firstDefined(envInt('HASH_WORKERS'), raw.execution?.worker?.size),
      maxPending: firstDefined(envInt('HASH_WORKER_MAX_PENDING'), raw.execution?.worker?.maxPending),
      autoStart: allowsBackgroundAutoStart(app)
        ? firstDefined(envBool('HASH_WORKER_AUTOSTART'), normalizeBool(raw.execution?.worker?.autoStart, undefined))
        : false,
    }),
  });

  runtime.digest = mergeObjects(raw.digest, compactObject({
    maxBytes: firstDefined(envInt('HASH_DIGEST_MAX_BYTES'), raw.digest?.maxBytes),
    streamMaxBytes: firstDefined(envInt('HASH_DIGEST_STREAM_MAX_BYTES'), raw.digest?.streamMaxBytes),
    timeoutMs: firstDefined(envInt('HASH_DIGEST_TIMEOUT_MS'), raw.digest?.timeoutMs),
  }));

  runtime.mac = mergeObjects(raw.mac, compactObject({
    streamMaxBytes: firstDefined(envInt('HASH_MAC_STREAM_MAX_BYTES'), raw.mac?.streamMaxBytes),
    timeoutMs: firstDefined(envInt('HASH_MAC_TIMEOUT_MS'), raw.mac?.timeoutMs),
  }));

  runtime.hooks = mergeObjects(raw.hooks, compactObject({
    errorPolicy: firstDefined(envString('HASH_HOOK_ERROR_POLICY'), raw.hooks?.errorPolicy),
    timeoutMs: firstDefined(envInt('HASH_HOOK_TIMEOUT_MS'), raw.hooks?.timeoutMs),
    maxDepth: firstDefined(envInt('HASH_HOOK_MAX_DEPTH'), raw.hooks?.maxDepth),
  }));

  runtime.plugins = mergeObjects(raw.plugins, compactObject({
    duplicate: firstDefined(envString('HASH_PLUGIN_DUPLICATE'), raw.plugins?.duplicate),
  }));

  runtime.metrics = mergeObjects(raw.metrics, compactObject({
    enabled: firstDefined(envBool('HASH_METRICS'), normalizeBool(raw.metrics?.enabled, undefined)),
    prefix: firstDefined(envString('HASH_METRICS_PREFIX'), raw.metrics?.prefix),
    maxSeries: firstDefined(envInt('HASH_METRICS_MAX_SERIES'), raw.metrics?.maxSeries),
  }));

  runtime.audit = mergeObjects(raw.audit, compactObject({
    enabled: firstDefined(envBool('HASH_AUDIT'), normalizeBool(raw.audit?.enabled, undefined)),
  }));

  const authHashing = asPlainObject(configGet(config, 'auth.hashing', {}));
  runtime.legacyAuthScrypt = mergeObjects(raw.legacyAuthScrypt, compactObject({
    N: firstDefined(envInt('AUTH_SCRYPT_N'), authHashing.cost, authHashing.N),
    r: firstDefined(envInt('AUTH_SCRYPT_R'), authHashing.blockSize, authHashing.r),
    p: firstDefined(envInt('AUTH_SCRYPT_P'), authHashing.parallelization, authHashing.p),
  }));

  configurePepperKeyring(runtime, raw, config);

  if (!runtime.pepperResolver && provider.pepperResolverBinding) {
    const resolver = safeResolve(app, provider.pepperResolverBinding, null);
    if (resolver && (typeof resolver === 'function' || typeof resolver.resolve === 'function')) {
      runtime.pepperResolver = resolver;
    }
  }

  const validation = assertHashConfig(runtime, { production });
  const findings = inspectSecretConfiguration(runtime, provider, production);
  const errors = findings.filter((finding) => finding.severity === 'error');

  if (errors.length) {
    throw new RawNodeHashProviderError(
      `RawNode Hash provider configuration failed: ${errors.map((entry) => entry.code).join(', ')}`,
      {
        code: 'HASH_PROVIDER_CONFIGURATION_INVALID',
        details: Object.freeze({
          findings: Object.freeze(findings),
          validation: publicValidation(validation),
        }),
      },
    );
  }

  const publicSettings = Object.freeze({
    profile,
    production,
    provider,
    runtime: validation.safeConfig,
    findings: Object.freeze(findings),
  });

  return Object.freeze({
    profile,
    production,
    provider,
    runtime,
    validation,
    findings: Object.freeze(findings),
    public: publicSettings,
  });
}

function normalizeLegacyPolicyConfig(raw) {
  const source = firstDefined(
    isPlainObject(raw.policy) ? raw.policy : undefined,
    isPlainObject(raw.passwordHash?.policy) ? raw.passwordHash.policy : undefined,
    isPlainObject(raw.passwordHashPolicy) ? raw.passwordHashPolicy : undefined,
    isPlainObject(raw.passwordHash) ? raw.passwordHash : undefined,
    raw.algorithm ? { algorithm: raw.algorithm } : undefined,
  );

  if (!source) return null;

  const policy = mergeObjects(source);
  const algorithm = String(firstDefined(policy.algorithm, policy.default, policy.algo, '')).toLowerCase();
  if (algorithm) policy.algorithm = algorithm === 'pbkdf2-sha256' ? 'pbkdf2' : algorithm === 'argon2' ? 'argon2id' : algorithm;

  if (policy.algorithm === 'scrypt' || policy.scrypt || policy.N || policy.cost) {
    const N = firstDefined(policy.N, policy.cost);
    let ln = firstDefined(policy.ln, policy.scrypt?.ln);
    if (ln == null && Number.isSafeInteger(Number(N)) && Number(N) > 0) {
      const candidate = Math.log2(Number(N));
      if (Number.isInteger(candidate)) ln = candidate;
    }
    policy.scrypt = mergeObjects(policy.scrypt, compactObject({
      ln,
      r: firstDefined(policy.r, policy.blockSize, policy.scrypt?.r),
      p: firstDefined(policy.p, policy.parallelization, policy.scrypt?.p),
      dkLen: firstDefined(policy.dkLen, policy.keyLen, policy.scrypt?.dkLen),
      saltLen: firstDefined(policy.saltLen, policy.saltLength, policy.scrypt?.saltLen),
    }));
  }

  if (policy.algorithm === 'pbkdf2' || policy.pbkdf2 || policy.iterations || policy.iter) {
    policy.pbkdf2 = mergeObjects(policy.pbkdf2, compactObject({
      iter: firstDefined(policy.iter, policy.iterations, policy.pbkdf2?.iter),
      dkLen: firstDefined(policy.dkLen, policy.keyLen, policy.pbkdf2?.dkLen),
      saltLen: firstDefined(policy.saltLen, policy.saltLength, policy.pbkdf2?.saltLen),
      digest: firstDefined(policy.digest, policy.pbkdf2?.digest),
    }));
  }

  if (policy.algorithm === 'argon2id' || policy.argon2id || policy.argon2 || policy.memoryCost) {
    policy.argon2id = mergeObjects(policy.argon2id, policy.argon2, compactObject({
      memory: firstDefined(policy.memory, policy.memoryCost, policy.argon2id?.memory, policy.argon2?.memory),
      passes: firstDefined(policy.passes, policy.timeCost, policy.argon2id?.passes, policy.argon2?.passes),
      parallelism: firstDefined(policy.parallelism, policy.argon2id?.parallelism, policy.argon2?.parallelism),
      tagLength: firstDefined(policy.tagLength, policy.dkLen, policy.keyLen, policy.argon2id?.tagLength, policy.argon2?.tagLength),
      saltLen: firstDefined(policy.saltLen, policy.saltLength, policy.argon2id?.saltLen, policy.argon2?.saltLen),
    }));
  }

  for (const key of [
    'algo', 'N', 'cost', 'ln', 'r', 'p', 'blockSize', 'parallelization',
    'iterations', 'iter', 'memory', 'memoryCost', 'passes', 'timeCost',
    'parallelism', 'dkLen', 'keyLen', 'saltLen', 'saltLength', 'tagLength',
    'argon2',
  ]) delete policy[key];

  return policy;
}

function configurePepperKeyring(runtime, raw, config) {
  const configuredKeys = Array.isArray(raw.keys)
    ? raw.keys
    : Array.isArray(raw.peppers?.keys)
      ? raw.peppers.keys
      : [];

  const entries = configuredKeys
    .filter((entry) => entry != null)
    .map((entry, index) => normalizePepperEntry(entry, index));

  const seenIds = new Set();
  for (const entry of entries) {
    if (!KEY_ID.test(String(entry.id))) {
      throw new RawNodeHashProviderError(`Invalid pepper key id: ${String(entry.id)}`, {
        code: 'HASH_PEPPER_ID_INVALID',
      });
    }
    if (entry.secret == null || entry.secret === '') {
      throw new RawNodeHashProviderError(`Pepper key '${String(entry.id)}' has no secret.`, {
        code: 'HASH_PEPPER_SECRET_MISSING',
      });
    }
    if (seenIds.has(String(entry.id))) {
      throw new RawNodeHashProviderError(`Duplicate pepper key id: ${String(entry.id)}`, {
        code: 'HASH_PEPPER_ID_DUPLICATE',
      });
    }
    seenIds.add(String(entry.id));
  }

  const primarySecret = firstDefined(
    envSecret('HASH_PEPPER'),
    raw.pepperEnv ? envSecret(String(raw.pepperEnv)) : undefined,
    raw.pepper,
    raw.peppers?.pepper,
  );

  const requestedPrimaryId = String(firstDefined(
    envString('HASH_PEPPER_ID'),
    envString('HASH_PRIMARY_KEY_ID'),
    raw.pepperId,
    raw.primaryId,
    raw.peppers?.primaryId,
    'primary',
  ));

  if (!KEY_ID.test(requestedPrimaryId)) {
    throw new RawNodeHashProviderError(`Invalid HASH pepper key id: ${requestedPrimaryId}`, {
      code: 'HASH_PEPPER_ID_INVALID',
    });
  }

  let primaryId = firstDefined(
    envString('HASH_PRIMARY_KEY_ID'),
    raw.primaryId,
    raw.peppers?.primaryId,
    entries.find((entry) => entry.primary)?.id,
    entries[0]?.id,
    null,
  );

  if (primarySecret != null && primarySecret !== '') {
    for (const entry of entries) entry.primary = false;
    const existingIndex = entries.findIndex((entry) => entry.id === requestedPrimaryId);
    const next = {
      id: requestedPrimaryId,
      secret: primarySecret,
      sourceType: typeof primarySecret === 'string' ? 'string' : 'bytes',
      primary: true,
    };
    if (existingIndex >= 0) entries.splice(existingIndex, 1);
    entries.unshift(next);
    primaryId = requestedPrimaryId;
  }

  const legacyAuthPepper = firstDefined(
    envSecret('AUTH_PASSWORD_PEPPER'),
    configGet(config, 'auth.hashing.pepper', undefined),
  );

  if (
    legacyAuthPepper != null &&
    legacyAuthPepper !== '' &&
    !entries.some((entry) => sameSecret(entry.secret, legacyAuthPepper))
  ) {
    const legacyId = uniqueKeyId(entries, 'auth-legacy-v1');
    entries.push({
      id: legacyId,
      secret: legacyAuthPepper,
      sourceType: typeof legacyAuthPepper === 'string' ? 'string' : 'bytes',
      primary: false,
    });
  }

  if (entries.length > 0) {
    if (!primaryId) primaryId = entries[0].id;
    if (!entries.some((entry) => entry.id === String(primaryId))) {
      throw new RawNodeHashProviderError(`Configured primary pepper key does not exist: ${primaryId}`, {
        code: 'HASH_PRIMARY_PEPPER_MISSING',
      });
    }

    for (const entry of entries) entry.primary = entry.id === String(primaryId);
    runtime.keys = entries;
    runtime.primaryId = String(primaryId);
    runtime.maxLegacyPepperCandidates = Math.max(
      Number(runtime.maxLegacyPepperCandidates) || 0,
      Math.min(16, entries.length),
    );
    delete runtime.pepper;
    delete runtime.pepperId;
  } else if (primarySecret != null && primarySecret !== '') {
    // Defensive fallback. In practice primarySecret is converted into entries.
    runtime.pepper = primarySecret;
    runtime.pepperId = requestedPrimaryId;
    delete runtime.keys;
  } else {
    // Critical compatibility fix: an empty keys array is truthy and would make
    // PepperKeyring ignore runtime.pepper. Remove it when no keys exist.
    delete runtime.keys;
    if (runtime.pepper == null || runtime.pepper === '') delete runtime.pepper;
  }
}

function inspectSecretConfiguration(runtime, provider, production) {
  const findings = [];
  const entries = Array.isArray(runtime.keys) ? runtime.keys : [];
  const resolverConfigured = Boolean(
    runtime.pepperResolver ||
    runtime.peppers?.resolver,
  );
  const primary = entries.find((entry) => entry.primary) || entries[0] || (
    runtime.pepper != null ? { id: runtime.pepperId || 'legacy', secret: runtime.pepper, primary: true } : null
  );

  if (provider.requirePepper && !primary && !resolverConfigured) {
    findings.push(Object.freeze({
      severity: 'error',
      code: 'HASH_PEPPER_REQUIRED',
      message: 'The selected production hash profile requires a pepper or external pepper resolver.',
      path: 'pepper',
    }));
  } else if (!primary && !resolverConfigured) {
    findings.push(Object.freeze({
      severity: 'warning',
      code: 'HASH_PEPPER_NOT_CONFIGURED',
      message: 'No password pepper is configured. Existing unpeppered hashes remain supported.',
      path: 'pepper',
    }));
  }

  if (primary?.secret != null) {
    const length = secretByteLength(primary.secret);
    if (length < provider.minPepperBytes) {
      findings.push(Object.freeze({
        severity: production ? 'error' : 'warning',
        code: 'HASH_PEPPER_TOO_SHORT',
        message: `The primary pepper must contain at least ${provider.minPepperBytes} bytes in this environment.`,
        path: 'pepper',
      }));
    }

    if (looksLikePlaceholder(primary.secret)) {
      findings.push(Object.freeze({
        severity: production ? 'error' : 'warning',
        code: 'HASH_PEPPER_PLACEHOLDER',
        message: 'The configured primary pepper appears to be a development placeholder and must be rotated before production.',
        path: 'pepper',
      }));
    }
  }

  for (const entry of entries) {
    if (!KEY_ID.test(String(entry.id))) {
      findings.push(Object.freeze({
        severity: 'error',
        code: 'HASH_PEPPER_ID_INVALID',
        message: `Pepper key id '${String(entry.id)}' is invalid.`,
        path: 'keys',
      }));
    }
  }

  if (entries.length > 1) {
    findings.push(Object.freeze({
      severity: 'info',
      code: 'HASH_LEGACY_PEPPER_KEYS_ACTIVE',
      message: `${entries.length - 1} previous pepper key(s) are available for compatibility verification.`,
      path: 'keys',
    }));
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* Container, lifecycle, and safety helpers                                   */
/* -------------------------------------------------------------------------- */

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new RawNodeHashProviderError(`Application container cannot bind singleton '${key}'.`, {
    code: 'HASH_CONTAINER_BIND_UNAVAILABLE',
  });
}

function alias(app, aliasKey, targetKey) {
  try {
    if (typeof app?.alias === 'function') return app.alias(aliasKey, targetKey);
    if (typeof app?.container?.alias === 'function') return app.container.alias(aliasKey, targetKey);
  } catch {}
  return app;
}

function tag(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags);
  } catch {}
  return app;
}

function hasBinding(app, key) {
  try {
    if (typeof app?.has === 'function') return app.has(key);
    if (typeof app?.container?.has === 'function') return app.container.has(key);
  } catch {}
  return false;
}

function safeResolve(app, key, fallback = null) {
  try {
    const has =
      typeof app?.has === 'function'
        ? app.has(key)
        : typeof app?.container?.has === 'function'
          ? app.container.has(key)
          : true;
    if (!has) return fallback;
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function resolveEvents(app) {
  const events = safeResolve(app, 'events', null);
  if (!events) return null;
  if (typeof events.dispatch === 'function' || typeof events.emit === 'function') return events;
  return null;
}

function dispatch(events, name, payload) {
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(name, payload)
      : events.emit(name, payload);
    result?.catch?.(() => {});
  } catch {
    // Observability must never break the cryptographic lifecycle.
  }
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console[level] || console.log;
  try { fn.call(logger, ...args); }
  catch { console.log(...args); }
}

function safeTaggedKeys(app, tagName) {
  try {
    if (typeof app?.keysTagged === 'function') return app.keysTagged(tagName) || [];
    if (typeof app?.container?.keysTagged === 'function') return app.container.keysTagged(tagName) || [];
  } catch {}
  return [];
}

function safeTagged(app, tagName) {
  try {
    if (typeof app?.tagged === 'function') return app.tagged(tagName) || [];
    if (typeof app?.container?.tagged === 'function') return app.container.tagged(tagName) || [];
  } catch {}

  const output = [];
  for (const key of safeTaggedKeys(app, tagName)) {
    const value = safeResolve(app, key, null);
    if (value != null) output.push(value);
  }
  return output;
}

function withTimeout(promise, timeoutMs, label) {
  const ms = positiveInt(timeoutMs, 0);
  if (!ms) return Promise.resolve(promise);

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new RawNodeHashProviderError(
      `${label} timed out after ${ms}ms.`,
      { code: 'HASH_PROVIDER_TIMEOUT' },
    )), ms);
    timer.unref?.();
  });

  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

/* -------------------------------------------------------------------------- */
/* Generic data helpers                                                       */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function asPlainObject(value) {
  return isPlainObject(value) ? value : {};
}

function mergeObjects(...sources) {
  const output = Object.create(null);
  for (const source of sources) mergeInto(output, source);
  return output;
}

function mergeInto(target, source) {
  if (!isPlainObject(source)) return target;
  for (const [key, value] of Object.entries(source)) {
    if (BLOCKED_KEYS.has(key)) continue;
    if (isPlainObject(value)) {
      target[key] = mergeInto(isPlainObject(target[key]) ? target[key] : Object.create(null), value);
    } else if (Array.isArray(value)) {
      target[key] = value.map((entry) => cloneValue(entry));
    } else {
      target[key] = cloneValue(value);
    }
  }
  return target;
}

function cloneValue(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (ArrayBuffer.isView(value)) return Buffer.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  if (Array.isArray(value)) return value.map((entry) => cloneValue(entry));
  if (isPlainObject(value)) return mergeObjects(value);
  return value;
}

function applyDefined(target, values) {
  for (const [key, value] of Object.entries(values || {})) {
    if (value !== undefined) target[key] = value;
  }
  return target;
}

function compactObject(value) {
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value || {})) {
    if (entry !== undefined) output[key] = entry;
  }
  return output;
}

function deepGet(object, path, fallback = undefined) {
  if (!object || !path) return fallback;
  let current = object;
  for (const part of String(path).split('.')) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return deepGet(config, key, fallback);
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function normalizeBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function positiveInt(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

function envString(name) {
  const value = process.env[name];
  if (value == null) return undefined;
  const normalized = String(value).trim();
  return normalized || undefined;
}

function envSecret(name) {
  const value = process.env[name];
  return value == null || value === '' ? undefined : value;
}

function envBool(name) {
  const value = process.env[name];
  return value == null || value === '' ? undefined : normalizeBool(value, undefined);
}

function envInt(name) {
  const value = process.env[name];
  if (value == null || value === '') return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}

function normalizePepperEntry(entry, index) {
  if (
    typeof entry === 'string' ||
    Buffer.isBuffer(entry) ||
    entry instanceof ArrayBuffer ||
    ArrayBuffer.isView(entry)
  ) {
    return {
      id: index === 0 ? 'legacy' : `legacy-${index}`,
      secret: entry,
      primary: index === 0,
      sourceType: typeof entry === 'string' ? 'string' : 'bytes',
    };
  }

  if (!isPlainObject(entry)) {
    throw new RawNodeHashProviderError('Pepper key entries must be secret values or objects.', {
      code: 'HASH_PEPPER_ENTRY_INVALID',
    });
  }

  return {
    ...entry,
    id: String(entry.id || (index === 0 ? 'legacy' : `legacy-${index}`)),
    primary: entry.primary === true,
  };
}

function uniqueKeyId(entries, preferred) {
  if (!entries.some((entry) => entry.id === preferred)) return preferred;
  for (let index = 2; index <= 99; index++) {
    const candidate = `${preferred}-${index}`;
    if (!entries.some((entry) => entry.id === candidate)) return candidate;
  }
  throw new RawNodeHashProviderError('Unable to allocate a unique legacy pepper key id.', {
    code: 'HASH_PEPPER_ID_EXHAUSTED',
  });
}

function secretToBuffer(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof ArrayBuffer) return Buffer.from(value.slice(0));
  if (ArrayBuffer.isView(value)) return Buffer.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  return Buffer.from(String(value), 'utf8');
}

function sameSecret(left, right) {
  if (left == null || right == null) return left === right;
  const a = secretToBuffer(left);
  const b = secretToBuffer(right);
  try {
    return a.length === b.length && timingSafeEqual(a, b);
  } finally {
    a.fill(0);
    b.fill(0);
  }
}

function secretByteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  return Buffer.byteLength(String(value), 'utf8');
}

function looksLikePlaceholder(value) {
  if (typeof value !== 'string') return false;
  return SECRET_PLACEHOLDER.test(value.trim());
}

function publicValidation(validation) {
  if (!validation) return null;
  return Object.freeze({
    ok: validation.ok,
    production: validation.production,
    errors: validation.errors,
    warnings: validation.warnings,
    safeConfig: validation.safeConfig,
  });
}

function safeError(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    message: error.message || String(error),
    code: error.code || null,
  });
}

function safeHealthSummary(report) {
  if (!report || typeof report !== 'object') return report;
  return Object.freeze({
    ok: report.ok !== false,
    profile: report.profile || null,
    findings: Array.isArray(report.findings)
      ? Object.freeze(report.findings.map((entry) => safeDiagnosticValue(entry)))
      : undefined,
    problems: Array.isArray(report.problems)
      ? Object.freeze(report.problems.map((entry) => safeDiagnosticValue(entry)))
      : undefined,
    selfTest: report.selfTest
      ? Object.freeze({
          ok: report.selfTest.ok,
          durationMs: report.selfTest.durationMs,
          failures: report.selfTest.failures,
        })
      : null,
    keyring: safeDiagnosticValue(report.keyring || report.pepper),
    scheduler: safeDiagnosticValue(report.scheduler),
    workerPool: safeDiagnosticValue(report.workerPool),
    timestamp: report.timestamp || new Date().toISOString(),
  });
}

function safeDiagnosticValue(value, depth = 0, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (depth >= 12) return '[max-depth]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return Object.freeze(value.map((entry) => safeDiagnosticValue(entry, depth + 1, seen)));
  }

  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value)) {
    if (/(?:secret|pepper|password|token|private[_-]?key|credential|authorization)/i.test(key)) {
      output[key] = entry == null || entry === '' ? entry : '[redacted]';
    } else {
      output[key] = safeDiagnosticValue(entry, depth + 1, seen);
    }
  }
  return Object.freeze(output);
}
