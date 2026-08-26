'use strict';

import { createFaker } from '../core/Faker.js';
import { CacheUniqueAdapter, RedisUniqueAdapter } from '../core/UniqueAdapters.js';
import { FakerFacade } from './FakerFacade.js';
import {
  FakerDoctorCommand,
  FakerPreviewCommand,
  FakerScenarioCommand,
  FakerSeedCommand,
  FakerExportCommand,
  FakerMetricsCommand,
} from './commands.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function configGet(config, key, fallback) {
  try {
    if (config?.get) {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    const parts = key.split('.');
    let current = config;
    for (const part of parts) current = current?.[part];
    return current === undefined ? fallback : current;
  } catch { return fallback; }
}

function resolveUniqueAdapter(app, config = {}) {
  if (config.adapter) return config.adapter;
  const driver = String(config.driver || 'memory').toLowerCase();
  if (driver === 'memory' || driver === 'local' || driver === 'none') return null;

  if (driver === 'redis') {
    const redis = safeResolve(app, config.binding || 'redis');
    return redis ? new RedisUniqueAdapter(redis, config) : null;
  }

  if (driver === 'cache') {
    const cache = safeResolve(app, config.binding || 'cache');
    return cache ? new CacheUniqueAdapter(cache, config) : null;
  }

  return null;
}

export class FakerServiceProvider {
  static dependencies = ['app'];
  static priority = 6;
  static deferred = false;
  static provides = [
    'faker',
    'faker.factory',
    'faker.schema',
    'faker.scenario',
    'faker.metrics',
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
  }

  register() {
    const app = this.app;
    app.singleton('faker', () => {
      const config = safeResolve(app, 'config', {});
      const raw = configGet(config, 'faker', {}) || {};
      const events = safeResolve(app, 'events');
      const cache = safeResolve(app, 'cache');
      const uniqueAdapter = resolveUniqueAdapter(app, raw.unique || {});

      this._instance = createFaker({
        ...raw,
        events: { ...(raw.events || {}), external: raw.events?.external || events },
        unique: { ...(raw.unique || {}), adapter: uniqueAdapter || raw.unique?.adapter || null },
        externalCache: cache,
        memoPrefix: raw.memo?.prefix,
        persistence: raw.persistence || safeResolve(app, 'db') || safeResolve(app, 'rawmongo'),
      });

      this._instance.integrations = Object.freeze({
        app,
        events,
        cache,
        redis: safeResolve(app, 'redis'),
      });
      return this._instance;
    });

    app.singleton('faker.factory', () => app.resolve('faker').factory);
    app.singleton('faker.schema', () => app.resolve('faker').schema);
    app.singleton('faker.scenario', () => app.resolve('faker').scenario);
    app.singleton('faker.metrics', () => app.resolve('faker').metrics);

    app.singleton('command.faker.doctor', () => new FakerDoctorCommand(app));
    app.singleton('command.faker.preview', () => new FakerPreviewCommand(app));
    app.singleton('command.faker.scenario', () => new FakerScenarioCommand(app));
    app.singleton('command.faker.seed', () => new FakerSeedCommand(app));
    app.singleton('command.faker.export', () => new FakerExportCommand(app));
    app.singleton('command.faker.metrics', () => new FakerMetricsCommand(app));

    FakerFacade.setApplication(app);

    if (typeof app.faker !== 'function') {
      Object.defineProperty(app, 'faker', {
        configurable: true,
        value: () => app.resolve('faker'),
      });
    }
  }

  async boot() {
    const faker = this.app.resolve('faker');
    const events = safeResolve(this.app, 'events');
    await events?.dispatch?.('faker:ready', {
      locale: faker.locale,
      mode: faker.randomEngine.mode,
      factories: faker.factory.list().length,
      schemas: faker.schema.list().length,
      scenarios: faker.scenario.list().length,
    });
  }

  async teardown() {
    this._instance?.close?.();
    this._instance = null;
  }
}

export default FakerServiceProvider;
