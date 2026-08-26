'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import ServiceContainer from '../src/foundation/ServiceContainer.js';
import {
  ColorServiceProvider,
  normalizeColorsProviderSettings,
} from '../src/foundation/providers/ColorServiceProvider.js';
import { MemoryTTY } from '#colors';

class FakeConfig {
  constructor(values = {}) { this.values = values; }
  get(path, fallback = undefined) {
    let cursor = this.values;
    for (const part of String(path).split('.')) {
      if (!cursor || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }
}

class FakeEvents {
  constructor() { this.history = []; }
  async dispatch(name, payload) {
    this.history.push({ name, payload });
    return true;
  }
}

class FakeCommandRegistry {
  constructor() { this.commands = new Map(); }
  add(command) {
    const name = String(command.signature).trim().split(/\s+/)[0];
    this.commands.set(name, command);
    return this;
  }
  has(name) { return this.commands.has(String(name)); }
  remove(name) { return this.commands.delete(String(name)); }
}

class FakeLogger {
  constructor() { this.entries = []; this.formatter = null; }
  info(...args) { this.entries.push(['info', args]); }
  warn(...args) { this.entries.push(['warn', args]); }
  error(...args) { this.entries.push(['error', args]); }
  setFormatter(formatter) { this.formatter = formatter; }
  getFormatter() { return this.formatter; }
}

class FakeApp {
  constructor(config = {}) {
    this.rootPath = process.cwd();
    this.container = new ServiceContainer();
    this.container.instance('app', this);
    this.container.instance('config', new FakeConfig({ colors: config }));
    this.container.instance('events', new FakeEvents());
    this.container.instance('logger', new FakeLogger());
    this.container.instance('console.registry', new FakeCommandRegistry());
  }
  singleton(key, value) { this.container.singleton(key, value); return this; }
  instance(key, value) { this.container.instance(key, value); return this; }
  resolve(key) { return this.container.resolve(key); }
  basePath() { return this.rootPath; }
}

function tick() {
  return new Promise((resolve) => setImmediate(resolve));
}

test('enterprise provider preserves compatibility and exposes the managed runtime', { concurrency: false }, async () => {
  const stream = new MemoryTTY({ isTTY: true, colorDepth: 24, columns: 120, rows: 40 });
  let pluginRegistered = 0;
  let pluginDisposed = 0;

  const app = new FakeApp({
    enabled: true,
    profile: 'safe',
    stream,
    forcedLevel: 1,
    legacy: true,
    aliases: {
      danger: ['bold', 'red'],
    },
    themes: {
      definitions: {
        brand: {
          extends: 'default',
          roles: {
            accent: ['bold', 'magenta'],
            success: ['bold', 'green'],
          },
        },
      },
    },
    theme: { active: 'brand' },
    plugins: {
      duplicate: 'reject',
      items: [{
        name: 'provider-test-plugin',
        register() { pluginRegistered++; },
        dispose() { pluginDisposed++; },
      }],
    },
    logger: {
      enabled: true,
      autoInstall: true,
      mode: 'json',
      timestamp: false,
    },
    provider: {
      eager: true,
      failFast: true,
      strictConfig: true,
      bootSummary: false,
      exposeGlobal: true,
      exposeColorGlobal: false,
      overwriteGlobals: false,
      registerCommands: true,
      events: true,
      forwardHooks: true,
      healthCheckOnBoot: true,
      failOnUnhealthy: true,
      shutdownTimeoutMs: 5000,
    },
  });

  const previousGlobal = Object.getOwnPropertyDescriptor(globalThis, 'colors');
  const provider = new ColorServiceProvider(app);

  try {
    assert.equal(provider.register(), provider);
    assert.equal(app.resolve('colors.provider'), provider);

    await provider.init();
    await provider.boot();
    await tick();

    const colors = app.resolve('colors');
    assert.equal(typeof colors, 'function');
    assert.equal(app.resolve('color'), colors);
    assert.equal(app.resolve('Colors'), colors);
    assert.equal(app.resolve('colors.stdout'), colors);
    assert.equal(app.resolve('colors.runtime'), colors.runtime);
    assert.equal(app.resolve('colors.metrics'), colors.runtime.metrics);
    assert.equal(app.resolve('colors.security'), colors.runtime.security);
    assert.equal(app.resolve('colors.themes'), colors.runtime.themes);
    assert.equal(app.resolve('colors.plugins'), colors.runtime.plugins);
    assert.equal(app.resolve('colors.dataSources'), colors.runtime.dataSources);

    assert.equal(app.colors(), colors);
    assert.equal(app.color(), colors);
    assert.equal(globalThis.colors, colors);

    assert.equal(colors.profile, 'safe');
    assert.equal(colors.level(), 1);
    assert.equal(colors.detectColorLevel(), 1);
    assert.equal(colors.setColorLevel(2), 2);
    assert.equal(colors.level(), 2);
    assert.equal(colors.setColorLevel(1), 1);
    assert.equal(typeof colors.supportsHyperlinks(stream), 'boolean');

    assert.equal(colors.strip(colors.danger('danger')), 'danger');
    assert.equal(colors.runtime.themes.active, 'brand');
    assert.equal(colors.runtime.plugins.has('provider-test-plugin'), true);
    assert.equal(pluginRegistered, 1);

    const formatter = app.resolve('colors.logger.formatter');
    const formatted = formatter.format({ level: 'error', message: 'failed', token: 'secret-value' });
    assert.equal(JSON.parse(formatted).token, '[redacted]');
    assert.equal(app.resolve('logger').formatter instanceof Function, true);

    const health = app.resolve('colors.health')();
    assert.equal(health.ok, true);
    assert.equal(health.providerState, 'ready');
    assert.match(app.resolve('colors.prometheus')(), /rawnode_colors_/);
    assert.equal(app.resolve('colors.snapshot')().state, 'ready');
    assert.equal(app.resolve('colors.doctor')().provider, 'ColorServiceProvider');

    const tagged = app.container.keysTagged('console.command');
    assert.deepEqual(tagged, [
      'command.colors.doctor',
      'command.colors.capabilities',
      'command.colors.demo',
      'command.colors.inspect',
      'command.colors.theme.validate',
      'command.colors.benchmark',
    ]);
    assert.equal(app.resolve('console.registry').commands.size, 6);

    const stderr = app.resolve('colors.stderr');
    assert.notEqual(stderr, colors);
    assert.equal(stderr.runtime.config.get('stream'), process.stderr);

    const eventNames = app.resolve('events').history.map((entry) => entry.name);
    assert.ok(eventNames.includes('internal:colors:ready'));
    assert.ok(eventNames.includes('colors:provider:ready'));
    assert.ok(eventNames.includes('colors:plugin:registered'));
  } finally {
    const colors = app.container.has('colors') ? app.resolve('colors') : null;
    await provider.teardown();
    assert.equal(colors?.runtime?.disposed, true);
    assert.equal(pluginDisposed, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(app, 'colors'), false);
    assert.equal(app.resolve('console.registry').commands.size, 0);

    const currentGlobal = Object.getOwnPropertyDescriptor(globalThis, 'colors');
    if (previousGlobal) assert.deepEqual(currentGlobal, previousGlobal);
    else assert.equal(currentGlobal, undefined);
  }
});

test('legacy enabled/level configuration remains supported without removing the API', { concurrency: false }, async () => {
  const stream = new MemoryTTY({ isTTY: true, colorDepth: 24 });
  const app = new FakeApp({
    enabled: false,
    level: 'truecolor',
    stream,
    provider: {
      exposeGlobal: false,
      installExtraHelpers: false,
      registerCommands: false,
      events: false,
      failFast: true,
    },
  });

  const provider = new ColorServiceProvider(app).register();
  try {
    await provider.init();
    await provider.boot();
    const colors = app.resolve('colors');
    assert.equal(typeof colors.red, 'function');
    assert.equal(colors.red('plain'), 'plain');
    assert.equal(colors.level(), 0);
    assert.equal(app.resolve('colors.enabled'), false);
    assert.ok(app.resolve('colors.settings').diagnostics.some((entry) => entry.code === 'COLORS_PROVIDER_LEGACY_LEVEL'));
  } finally {
    await provider.teardown();
  }
});

test('strict provider configuration rejects invalid enum values deterministically', { concurrency: false }, () => {
  const app = new FakeApp({
    profile: 'not-a-profile',
    provider: {
      strictConfig: true,
      exposeGlobal: false,
      installExtraHelpers: false,
      registerCommands: false,
      events: false,
    },
  });

  assert.throws(
    () => new ColorServiceProvider(app).register(),
    (error) => error?.code === 'COLORS_PROVIDER_INVALID_OPTION' && /profile/.test(error.message),
  );
});

test('normalizer accepts the current minimal config shape', () => {
  const app = new FakeApp({ enabled: true, level: 'auto' });
  const settings = normalizeColorsProviderSettings(app);
  assert.equal(settings.enabled, true);
  assert.equal(settings.runtime.forcedLevel, undefined);
  assert.equal(settings.runtime.legacy, true);
});