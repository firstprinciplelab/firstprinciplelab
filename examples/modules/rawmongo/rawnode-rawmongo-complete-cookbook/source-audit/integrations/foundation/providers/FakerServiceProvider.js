'use strict';

// src/foundation/providers/FakerServiceProvider.js

import {
  Faker,
  createFaker,
  FakerFacade,
  Fake,
  CacheUniqueAdapter,
  RedisUniqueAdapter,
  BloomUniqueAdapter,
  MemoryPersistenceAdapter,
  RawMongoPersistenceAdapter,
  FakerDoctorCommand,
  FakerPreviewCommand,
  FakerScenarioCommand,
  FakerSeedCommand,
  FakerExportCommand,
  FakerMetricsCommand,
  fakerConfig as defaultFakerConfig,
} from '#faker';

/* -------------------------------------------------------------------------- */
/* Tiny zero-dependency utilities                                              */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && (
    Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null
  );
}

function deepGet(obj, path, fallback = undefined) {
  if (!obj || typeof path !== 'string' || !path) return fallback;
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function deepMerge(...items) {
  const out = {};
  for (const item of items) {
    if (!isPlainObject(item)) continue;
    for (const [key, value] of Object.entries(item)) {
      if (isPlainObject(value) && isPlainObject(out[key])) {
        out[key] = deepMerge(out[key], value);
      } else if (Array.isArray(value)) {
        out[key] = value.slice();
      } else {
        out[key] = value;
      }
    }
  }
  return out;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;

  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  return deepGet(config, key, fallback);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const string = String(value).trim();
  return string === '' ? fallback : string;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;

  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = false) {
  const value = envString(name, undefined);
  return value === undefined ? fallback : parseBool(value, fallback);
}

function envInt(name, fallback = undefined) {
  const value = envString(name, undefined);
  if (value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function normalizeBindingName(value, fallback) {
  const string = value == null ? '' : String(value).trim();
  return string || fallback;
}

function appEnv() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
}

function safeHas(app, key) {
  try {
    return !!app?.container?.has?.(key);
  } catch {
    return false;
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (safeHas(app, key) || key === 'config' || key === 'app') {
      const resolved = app?.resolve?.(key);
      return resolved === undefined ? fallback : resolved;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function resolveLogger(app) {
  const logger = safeResolve(app, 'logger', null);
  if (logger && (
    typeof logger.info === 'function' ||
    typeof logger.warn === 'function' ||
    typeof logger.error === 'function' ||
    typeof logger.log === 'function'
  )) {
    return logger;
  }
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new Error(`[FakerServiceProvider] Cannot bind singleton [${key}].`);
}

function bindInstance(app, key, instance) {
  if (typeof app?.instance === 'function') return app.instance(key, instance);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, instance);
  return bindSingleton(app, key, () => instance);
}

function alias(app, aliasKey, targetKey) {
  try {
    app?.container?.alias?.(aliasKey, targetKey);
  } catch {
    // optional container feature
  }
}

function tag(app, key, ...tags) {
  try {
    app?.container?.tag?.(key, ...tags);
  } catch {
    // optional container feature
  }
}

async function dispatch(app, name, payload = {}) {
  try {
    const events = safeResolve(app, 'events', null);
    if (typeof events?.dispatch === 'function') return await events.dispatch(name, payload);
    if (typeof events?.emit === 'function') return events.emit(name, payload);
  } catch {
    // lifecycle events must never prevent provider boot/shutdown by default
  }
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* Config normalization                                                        */
/* -------------------------------------------------------------------------- */

function normalizeFakerSettings(app) {
  const config = safeResolve(app, 'config', {});
  const configured = configGet(config, 'faker', {}) || {};
  const env = appEnv();
  const production = env === 'production';

  const settings = deepMerge(defaultFakerConfig || {}, configured);

  // Direct .env overrides. These mirror config/faker.js but make the provider
  // resilient even when a minimal app has not published config/faker.js yet.
  settings.locale = envString('FAKER_LOCALE', settings.locale || 'en');
  settings.fallbackLocale = envString('FAKER_FALLBACK_LOCALE', settings.fallbackLocale || 'en');
  settings.seed = envString('FAKER_SEED', settings.seed);

  const explicitMode = envString('FAKER_MODE', configured.mode);
  settings.mode = explicitMode || (settings.seed !== undefined ? 'deterministic' : (settings.mode || 'secure'));
  settings.tenant = settings.tenant ?? null;

  settings.safety = deepMerge(settings.safety || {}, {
    allowSensitive: envBool('FAKER_ALLOW_SENSITIVE', deepGet(settings, 'safety.allowSensitive', false)),
    syntheticMarkers: parseBool(envString('FAKER_SYNTHETIC_MARKERS', String(deepGet(settings, 'safety.syntheticMarkers', true))), true),
  });

  settings.cache = deepMerge(settings.cache || {}, {
    maxItems: envInt('FAKER_CACHE_MAX_ITEMS', deepGet(settings, 'cache.maxItems', 1_000)),
    maxBytes: envInt('FAKER_CACHE_MAX_BYTES', deepGet(settings, 'cache.maxBytes', 16 * 1024 * 1024)),
    ttlMs: envInt('FAKER_CACHE_TTL_MS', deepGet(settings, 'cache.ttlMs', 0)),
  });

  settings.memo = deepMerge(settings.memo || {}, {
    prefix: envString('FAKER_MEMO_PREFIX', deepGet(settings, 'memo.prefix', 'rawnode:faker:memo:')),
  });

  settings.unique = deepMerge(settings.unique || {}, {
    driver: envString('FAKER_UNIQUE_DRIVER', deepGet(settings, 'unique.driver', 'memory')),
    binding: envString('FAKER_UNIQUE_BINDING', deepGet(settings, 'unique.binding', undefined)),
    prefix: envString('FAKER_UNIQUE_PREFIX', deepGet(settings, 'unique.prefix', 'rawnode:faker:unique:')),
    ttlMs: envInt('FAKER_UNIQUE_TTL_MS', deepGet(settings, 'unique.ttlMs', 24 * 60 * 60 * 1_000)),
    maxRetries: envInt('FAKER_UNIQUE_MAX_RETRIES', deepGet(settings, 'unique.maxRetries', 100)),
    maxItemsPerScope: envInt('FAKER_UNIQUE_MAX_ITEMS', deepGet(settings, 'unique.maxItemsPerScope', 1_000_000)),
  });

  settings.metrics = deepMerge(settings.metrics || {}, {
    enabled: envBool('FAKER_METRICS', deepGet(settings, 'metrics.enabled', true)),
    prefix: envString('FAKER_METRICS_PREFIX', deepGet(settings, 'metrics.prefix', 'rawnode_faker')),
    slowMs: envInt('FAKER_SLOW_MS', deepGet(settings, 'metrics.slowMs', 25)),
  });

  settings.stream = deepMerge(settings.stream || {}, {
    highWaterMark: envInt('FAKER_STREAM_HIGH_WATER_MARK', deepGet(settings, 'stream.highWaterMark', 16)),
    budgetMs: envInt('FAKER_STREAM_BUDGET_MS', deepGet(settings, 'stream.budgetMs', 4)),
    maxPerSlice: envInt('FAKER_STREAM_MAX_PER_SLICE', deepGet(settings, 'stream.maxPerSlice', 1_000)),
  });

  const configuredProvider = isPlainObject(configured.provider) ? configured.provider : {};
  settings.provider = deepMerge({
    enabled: true,
    failFast: production,
    registerCommands: true,
    registerFacade: true,
    registerAppHelper: true,
    exposeGlobal: false,
    runDoctorOnBoot: false,
    logReady: !production,
  }, configuredProvider, {
    enabled: envBool('FAKER_ENABLED', configuredProvider.enabled ?? true),
    failFast: envBool('FAKER_FAIL_FAST', configuredProvider.failFast ?? production),
    registerCommands: envBool('FAKER_REGISTER_COMMANDS', configuredProvider.registerCommands ?? true),
    registerFacade: envBool('FAKER_REGISTER_FACADE', configuredProvider.registerFacade ?? true),
    registerAppHelper: envBool('FAKER_APP_HELPER', configuredProvider.registerAppHelper ?? true),
    exposeGlobal: envBool('FAKER_GLOBAL', configuredProvider.exposeGlobal ?? false),
    runDoctorOnBoot: envBool('FAKER_DOCTOR_ON_BOOT', configuredProvider.runDoctorOnBoot ?? false),
    logReady: envBool('FAKER_LOG_READY', configuredProvider.logReady ?? !production),
  });

  // Optional persistence config. Accepts false, an adapter object, or:
  // { driver: 'auto'|'mongo'|'rawmongo'|'db'|'memory'|'none', binding, collection, chunkSize }
  const persistence = configured.persistence ?? settings.persistence ?? { driver: 'auto' };
  if (isPlainObject(persistence) && typeof persistence.persist !== 'function' && typeof persistence.persistMany !== 'function') {
    settings.persistence = deepMerge({
      driver: 'auto',
      binding: undefined,
      collection: undefined,
      chunkSize: 1_000,
    }, persistence, {
      driver: envString('FAKER_PERSISTENCE_DRIVER', persistence.driver || 'auto'),
      binding: envString('FAKER_PERSISTENCE_BINDING', persistence.binding),
      collection: envString('FAKER_PERSISTENCE_COLLECTION', persistence.collection),
      chunkSize: envInt('FAKER_PERSISTENCE_CHUNK_SIZE', persistence.chunkSize || 1_000),
    });
  } else {
    settings.persistence = persistence;
  }

  return settings;
}

/* -------------------------------------------------------------------------- */
/* Adapter resolution                                                          */
/* -------------------------------------------------------------------------- */

function resolveCache(app, settings) {
  if (settings.externalCache) return settings.externalCache;
  const binding = normalizeBindingName(settings.cache?.binding || settings.memo?.binding, 'cache');
  return safeResolve(app, binding, null);
}

function resolveEvents(app, settings) {
  if (settings.events?.external) return settings.events.external;
  const binding = normalizeBindingName(settings.events?.binding, 'events');
  return safeResolve(app, binding, null);
}

function resolveRedis(app, settings) {
  const binding = normalizeBindingName(settings.unique?.binding || settings.redisBinding, 'redis');
  return safeResolve(app, binding, null);
}

function resolveUniqueAdapter(app, settings) {
  const unique = settings.unique || {};
  if (unique.adapter) return unique.adapter;

  const driver = String(unique.driver || 'memory').toLowerCase();
  if (driver === 'memory' || driver === 'local' || driver === 'none' || driver === 'false') return null;

  if (driver === 'cache') {
    const cache = safeResolve(app, normalizeBindingName(unique.binding, 'cache'), null);
    return cache ? new CacheUniqueAdapter(cache, unique) : null;
  }

  if (driver === 'redis') {
    const redis = resolveRedis(app, settings);
    return redis ? new RedisUniqueAdapter(redis, unique) : null;
  }

  if (driver === 'bloom' || driver === 'probabilistic' || driver === 'approximate') {
    return new BloomUniqueAdapter(unique);
  }

  return null;
}

function collectionTarget(dbLike) {
  if (!dbLike || typeof dbLike.collection !== 'function') return null;
  return {
    table(collectionName) {
      return dbLike.collection(collectionName);
    },
  };
}

function managerTarget(manager) {
  if (!manager || typeof manager.db !== 'function') return null;
  return {
    table(collectionName) {
      const db = manager.db();
      if (!db || typeof db.collection !== 'function') {
        throw new Error('[FakerServiceProvider] Mongo manager db() does not expose collection(name).');
      }
      return db.collection(collectionName);
    },
  };
}

function normalizePersistenceTarget(target) {
  if (!target) return null;
  if (typeof target.persist === 'function' || typeof target.persistMany === 'function') return target;
  if (typeof target.create === 'function' || typeof target.insertOne === 'function') return target;
  if (typeof target.insert === 'function' || typeof target.save === 'function') return target;
  if (typeof target.table === 'function') return target;
  if (typeof target.db === 'function') return managerTarget(target);
  if (typeof target.collection === 'function') return collectionTarget(target);
  return target;
}

function resolvePersistenceAdapter(app, settings) {
  const cfg = settings.persistence;

  if (cfg === false || cfg === null) return null;
  if (typeof cfg === 'function') return { persist: cfg };
  if (cfg && (typeof cfg.persist === 'function' || typeof cfg.persistMany === 'function')) return cfg;
  if (cfg?.adapter) return cfg.adapter;

  const driver = String(cfg?.driver || 'auto').toLowerCase();
  if (driver === 'none' || driver === 'false' || driver === 'disabled') return null;
  if (driver === 'memory') return new MemoryPersistenceAdapter();

  let target = null;

  const explicitBinding = cfg?.binding;
  if (explicitBinding) target = safeResolve(app, explicitBinding, null);

  if (!target && (driver === 'auto' || driver === 'mongo' || driver === 'rawmongo')) {
    target = safeResolve(app, 'Mongo', null) || safeResolve(app, 'mongo', null) || safeResolve(app, 'rawmongo', null);
  }

  if (!target && (driver === 'auto' || driver === 'db' || driver === 'database')) {
    target = safeResolve(app, 'db', null);
  }

  target = normalizePersistenceTarget(target);
  if (!target) return null;

  return new RawMongoPersistenceAdapter(target, {
    collection: cfg?.collection,
    chunkSize: cfg?.chunkSize,
  });
}

/* -------------------------------------------------------------------------- */
/* Optional config-driven extension loading                                    */
/* -------------------------------------------------------------------------- */

function installConfiguredExtensions(faker, settings) {
  if (isPlainObject(settings.locales)) {
    for (const [locale, record] of Object.entries(settings.locales)) {
      faker.registerLocale(locale, record, { override: true });
    }
  }

  if (isPlainObject(settings.overlays)) {
    for (const [locale, overlay] of Object.entries(settings.overlays)) {
      faker.extendLocale(locale, overlay, { namespace: settings.tenant || 'app' });
    }
  }

  if (isPlainObject(settings.generators)) {
    for (const [name, generator] of Object.entries(settings.generators)) {
      if (typeof generator === 'function') faker.extend(name, generator, { override: true });
    }
  }

  if (isPlainObject(settings.domains)) {
    for (const [name, domain] of Object.entries(settings.domains)) {
      if (domain && (typeof domain === 'object' || typeof domain === 'function')) {
        faker.registerDomain(name, domain, { override: true });
      }
    }
  }

  if (isPlainObject(settings.schemas)) {
    for (const [name, schema] of Object.entries(settings.schemas)) {
      if (!schema) continue;
      if (typeof schema.generate === 'function' && typeof schema.validate === 'function') {
        faker.schema.register(name, schema, { override: true });
      } else {
        faker.schema.define(name, schema, { override: true });
      }
    }
  }

  if (isPlainObject(settings.factories)) {
    for (const [name, definition] of Object.entries(settings.factories)) {
      if (typeof definition === 'function' || isPlainObject(definition)) {
        const factoryDefinition = typeof definition === 'function' ? definition : definition.definition;
        const { definition: _definition, ...factoryOptions } = isPlainObject(definition) ? definition : {};
        if (factoryDefinition) faker.factory.define(name, factoryDefinition, { ...factoryOptions, override: true });
      }
    }
  }

  if (isPlainObject(settings.scenarios)) {
    for (const [name, scenario] of Object.entries(settings.scenarios)) {
      if (typeof scenario === 'function') faker.scenario.register(name, scenario, { override: true });
      else if (scenario && typeof scenario.handler === 'function') faker.scenario.register(name, scenario.handler, { ...scenario, override: true });
    }
  }
}

function makeFaker(app, provider, settings) {
  const events = resolveEvents(app, settings);
  const cache = resolveCache(app, settings);
  const uniqueAdapter = resolveUniqueAdapter(app, settings);
  const persistence = resolvePersistenceAdapter(app, settings);

  const {
    provider: _providerConfig,
    persistence: _persistenceConfig,
    ...engineSettings
  } = settings;

  const faker = createFaker({
    ...engineSettings,
    events: {
      ...(engineSettings.events || {}),
      external: engineSettings.events?.external || events || null,
    },
    unique: {
      ...(engineSettings.unique || {}),
      adapter: uniqueAdapter || engineSettings.unique?.adapter || null,
    },
    externalCache: engineSettings.externalCache || cache || null,
    memoPrefix: engineSettings.memoPrefix || engineSettings.memo?.prefix,
    persistence,
  });

  installConfiguredExtensions(faker, settings);

  Object.defineProperty(faker, 'integrations', {
    configurable: true,
    enumerable: false,
    value: Object.freeze({
      app,
      events,
      cache,
      redis: resolveRedis(app, settings),
      persistence,
      provider,
    }),
  });

  return faker;
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                    */
/* -------------------------------------------------------------------------- */

export class FakerServiceProvider {
  static dependencies = ['app'];
  static priority = 7;
  static deferred = false;
  static provides = [
    'faker',
    'fake',
    'faker.config',
    'faker.factory',
    'faker.schema',
    'faker.scenario',
    'faker.metrics',
    'faker.events',
    'faker.cache',
    'faker.unique',
    'faker.datasets',
    'faker.custom',
    'faker.random',
    'faker.health',
    'faker.settings',
    'faker.diagnostics',
    'command.faker.doctor',
    'command.faker.preview',
    'command.faker.scenario',
    'command.faker.seed',
    'command.faker.export',
    'command.faker.metrics',
  ];

  constructor(app) {
    this.app = app;
    this._instance = null;
    this._settings = null;
    this._booted = false;
    this._commandKeys = [
      'command.faker.doctor',
      'command.faker.preview',
      'command.faker.scenario',
      'command.faker.seed',
      'command.faker.export',
      'command.faker.metrics',
    ];
  }

  register() {
    const app = this.app;
    const settings = normalizeFakerSettings(app);
    const logger = resolveLogger(app);
    this._settings = settings;

    bindSingleton(app, 'faker.config', () => normalizeFakerSettings(app));

    if (settings.provider?.enabled === false) {
      bindSingleton(app, 'faker.enabled', () => false);
      log(logger, 'info', '[FakerServiceProvider] disabled by configuration.');
      return;
    }

    bindSingleton(app, 'faker', () => {
      if (this._instance && !this._instance.closed) return this._instance;
      const currentSettings = normalizeFakerSettings(app);
      this._settings = currentSettings;
      this._instance = makeFaker(app, this, currentSettings);
      return this._instance;
    });

    // Lowercase alias for developer joy.
    bindSingleton(app, 'fake', () => app.resolve('faker'));

    // Explicit sub-service bindings keep DI fast and discoverable.
    bindSingleton(app, 'faker.factory', () => app.resolve('faker').factory);
    bindSingleton(app, 'faker.schema', () => app.resolve('faker').schema);
    bindSingleton(app, 'faker.scenario', () => app.resolve('faker').scenario);
    bindSingleton(app, 'faker.metrics', () => app.resolve('faker').metrics);
    bindSingleton(app, 'faker.events', () => app.resolve('faker').events);
    bindSingleton(app, 'faker.cache', () => app.resolve('faker').cache);
    bindSingleton(app, 'faker.unique', () => app.resolve('faker').uniqueRegistry);
    bindSingleton(app, 'faker.datasets', () => app.resolve('faker').datasets);
    bindSingleton(app, 'faker.custom', () => app.resolve('faker').custom);
    bindSingleton(app, 'faker.random', () => app.resolve('faker').randomEngine);
    bindSingleton(app, 'faker.health', () => () => app.resolve('faker').health());
    bindSingleton(app, 'faker.settings', () => () => normalizeFakerSettings(app));

    bindSingleton(app, 'faker.class', () => Faker);
    bindSingleton(app, 'faker.facade', () => FakerFacade);
    bindSingleton(app, 'Fake', () => Fake);

    bindSingleton(app, 'faker.diagnostics', () => ({
      config: () => normalizeFakerSettings(app),
      health: () => app.resolve('faker').health(),
      doctor: () => app.resolve('faker').doctor(),
      metrics: () => app.resolve('faker').metrics.snapshot(),
      integrations: () => app.resolve('faker').integrations || {},
    }));

    if (settings.provider?.registerCommands !== false) {
      bindSingleton(app, 'command.faker.doctor', () => new FakerDoctorCommand(app));
      bindSingleton(app, 'command.faker.preview', () => new FakerPreviewCommand(app));
      bindSingleton(app, 'command.faker.scenario', () => new FakerScenarioCommand(app));
      bindSingleton(app, 'command.faker.seed', () => new FakerSeedCommand(app));
      bindSingleton(app, 'command.faker.export', () => new FakerExportCommand(app));
      bindSingleton(app, 'command.faker.metrics', () => new FakerMetricsCommand(app));
      bindSingleton(app, 'faker.commands', () => this._commandKeys.map((key) => app.resolve(key)));
    }

    if (settings.provider?.registerFacade !== false) {
      FakerFacade.setApplication(app);
    }

    if (settings.provider?.registerAppHelper !== false) {
      if (typeof app.faker !== 'function') {
        Object.defineProperty(app, 'faker', {
          configurable: true,
          enumerable: false,
          value: () => app.resolve('faker'),
        });
      }

      if (typeof app.fake !== 'function') {
        Object.defineProperty(app, 'fake', {
          configurable: true,
          enumerable: false,
          value: () => app.resolve('faker'),
        });
      }
    }

    if (settings.provider?.exposeGlobal === true) {
      Object.defineProperty(globalThis, 'faker', {
        configurable: true,
        enumerable: false,
        get: () => app.resolve('faker'),
      });
    }

    alias(app, 'faker.engine', 'faker');
    alias(app, 'faker.manager', 'faker');

    tag(app, 'faker', 'faker', 'testing', 'synthetic-data');
    tag(app, 'faker.metrics', 'faker', 'observability');
    tag(app, 'faker.factory', 'faker', 'database');
    tag(app, 'faker.schema', 'faker', 'validation');
    tag(app, 'faker.scenario', 'faker', 'fixtures');

    bindInstance(app, 'faker.provider', this);

    if (logger && logger !== console && typeof logger.debug === 'function') {
      log(logger, 'debug', '[FakerServiceProvider] bindings registered', {
        locale: settings.locale,
        mode: settings.mode,
        unique: settings.unique?.driver || 'memory',
        persistence: isPlainObject(settings.persistence) ? settings.persistence.driver : typeof settings.persistence,
      });
    }
  }

  async boot() {
    if (this._booted) return;
    this._booted = true;

    const app = this.app;
    const logger = resolveLogger(app);
    const settings = this._settings || normalizeFakerSettings(app);

    if (settings.provider?.enabled === false) return;

    let faker;
    try {
      faker = app.resolve('faker');
    } catch (error) {
      log(logger, 'error', '[FakerServiceProvider] Could not resolve faker:', error?.message || error);
      if (settings.provider?.failFast) throw error;
      return;
    }

    if (settings.provider?.registerCommands !== false) {
      this._registerWithConsoleKernel();
    }

    if (settings.provider?.runDoctorOnBoot === true) {
      const report = faker.doctor();
      if (!report.ok) {
        log(logger, settings.provider?.failFast ? 'error' : 'warn', '[FakerServiceProvider] doctor reported degraded status:', report);
        if (settings.provider?.failFast) {
          throw new Error('[FakerServiceProvider] faker doctor failed during boot.');
        }
      }
    }

    await dispatch(app, 'internal:faker:ready', {
      locale: faker.locale,
      mode: faker.randomEngine?.mode,
      tenant: faker.tenant,
      factories: faker.factory?.list?.().length ?? 0,
      schemas: faker.schema?.list?.().length ?? 0,
      scenarios: faker.scenario?.list?.().length ?? 0,
    });

    if (settings.provider?.logReady !== false) {
      log(logger, 'info', `[FakerServiceProvider] ready (locale=${faker.locale}, mode=${faker.randomEngine?.mode || 'unknown'}).`);
    }
  }

  async teardown() {
    const app = this.app;
    const logger = resolveLogger(app);

    if (!this._instance) return;

    try {
      await dispatch(app, 'internal:faker:closing', {
        locale: this._instance.locale,
        mode: this._instance.randomEngine?.mode,
        tenant: this._instance.tenant,
      });

      const result = this._instance.close?.();
      if (result && typeof result.then === 'function') await result;
    } catch (error) {
      log(logger, 'warn', '[FakerServiceProvider] close failed:', error?.message || error);
    } finally {
      this._instance = null;
      this._booted = false;
    }
  }

  _registerWithConsoleKernel() {
    const app = this.app;
    const logger = resolveLogger(app);

    const kernel =
      safeResolve(app, 'console', null) ||
      safeResolve(app, 'commands', null) ||
      safeResolve(app, 'artisan', null) ||
      safeResolve(app, 'command.kernel', null);

    if (!kernel) return;

    for (const key of this._commandKeys) {
      const command = safeResolve(app, key, null);
      if (!command) continue;

      try {
        if (typeof kernel.register === 'function') kernel.register(command);
        else if (typeof kernel.add === 'function') kernel.add(command);
        else if (typeof kernel.command === 'function') kernel.command(command.signature || key, command);
      } catch (error) {
        log(logger, 'warn', `[FakerServiceProvider] Could not register ${key} with console kernel:`, error?.message || error);
      }
    }
  }
}

export default FakerServiceProvider;
