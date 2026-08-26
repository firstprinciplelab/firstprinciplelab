'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LoggerServiceProvider } from '../src/foundation/providers/LoggerServiceProvider.js';
import { SwappableLogger } from '#logger';

class FakeContainer {
  constructor() {
    this.bindings = new Map();
    this.aliases = new Map();
    this.tags = new Map();
  }
  instance(key, value) { this.bindings.set(key, value); return value; }
  singleton(key, factory) { const value = factory(this); this.bindings.set(key, value); return value; }
  alias(alias, target) { this.aliases.set(alias, target); return this; }
  has(key) { return this.bindings.has(key) || this.aliases.has(key); }
  resolve(key) { return this.bindings.get(this.aliases.get(key) || key); }
  tag(key, ...tags) {
    for (const tag of tags.flat()) {
      const list = this.tags.get(tag) || [];
      list.push(this.resolve(key));
      this.tags.set(tag, list);
    }
  }
  tagged(tag) { return this.tags.get(tag) || []; }
}

class FakeApp {
  constructor(config) {
    this.container = new FakeContainer();
    this.rootPath = process.cwd();
    this.instance('app', this);
    this.instance('config', config);
  }
  instance(key, value) { return this.container.instance(key, value); }
  singleton(key, factory) { return this.container.singleton(key, factory); }
  resolve(key) { return this.container.resolve(key); }
}

function createConfig(loggerConfig, app = {}) {
  return {
    get(key) {
      if (key === 'logger') return loggerConfig;
      if (key === 'logging') return null;
      if (key === 'app') return { name: 'Provider Test', env: 'development', ...app };
      if (key === 'app.name') return app.name || 'Provider Test';
      if (key === 'app.env') return app.env || 'development';
      return undefined;
    },
  };
}

function memoryRecords(logger) {
  const runtime = logger.runtime || logger;
  const adapter = runtime.dispatcher.adapters.find((item) => typeof item.transport?.all === 'function');
  return adapter?.transport?.all?.() || [];
}

const originalEnv = { ...process.env };
const originalLogger = globalThis.logger;
const originalLog = globalThis.log;

function resetEnvironment() {
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  if (originalLogger === undefined) delete globalThis.logger;
  else globalThis.logger = originalLogger;
  if (originalLog === undefined) delete globalThis.log;
  else globalThis.log = originalLog;
}

test.afterEach(resetEnvironment);

test('enterprise provider preserves bootstrap compatibility and exposes management services', async () => {
  process.env.APP_ENV = 'development';
  process.env.NODE_ENV = 'development';
  process.env.LOG_GLOBALS = 'true';
  process.env.LOG_PROCESS_ERRORS = 'false';

  const app = new FakeApp(createConfig({
    profile: 'production',
    level: 'debug',
    channel: 'stack',
    service: 'provider-test',
    provider: {
      strictConfig: true,
      failFast: true,
      healthCheckOnBoot: true,
      bootSummary: false,
      globals: true,
    },
    processErrors: { enabled: false },
    http: { enabled: true, logRequest: true, logResponse: true },
    channels: {
      memory: { driver: 'memory', maxItems: 100 },
      stack: { driver: 'stack', channels: ['memory'] },
    },
  }));
  const events = new EventEmitter();
  events.dispatch = events.emit.bind(events);
  app.instance('events', events);

  const provider = new LoggerServiceProvider(app);
  provider.register();

  const stable = app.resolve('logger');
  assert.ok(stable instanceof SwappableLogger);
  assert.equal(typeof stable.setTarget, 'function');
  assert.equal(typeof stable.getTarget, 'function');
  assert.equal(typeof stable.trace, 'function');
  assert.equal(app.resolve('log'), stable);
  assert.equal(app.resolve('Logger'), stable);
  assert.equal(globalThis.logger, stable);

  stable.info('bootstrap-visible');
  await provider.init();
  await provider.boot();

  stable.info('provider-log', { value: 1 });
  await stable.flush();

  const manager = app.resolve('logger.manager');
  const records = memoryRecords(manager.channel('memory'));
  assert.equal(records.some((record) => record.message === 'provider-log'), true);
  assert.equal(app.resolve('logger.health').isHealthy(), true);
  assert.equal(app.resolve('logger.configuration').get('service'), 'provider-test');
  assert.equal(typeof app.resolve('logger.inspect'), 'function');
  assert.equal(typeof app.resolve('logger.doctor'), 'function');
  assert.equal(typeof app.resolve('logger.ready'), 'function');
  assert.equal(typeof app.resolve('logger.shutdown'), 'function');
  assert.equal(typeof app.resolve('logger.forRequest'), 'function');
  assert.equal(typeof app.resolve('logger.forJob'), 'function');
  assert.equal(typeof app.resolve('logger.withContext'), 'function');
  assert.equal(typeof app.resolve('logger.prometheus'), 'function');
  assert.equal(app.logger(), stable);

  const report = await manager.inspect();
  assert.equal(report.health.status, 'healthy');
  assert.equal(report.configuration.service, 'provider-test');

  const middleware = app.resolve('logger.http.middleware');
  const req = { method: 'GET', url: '/health', headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const res = new EventEmitter();
  res.statusCode = 204;
  res.setHeader = () => {};
  await middleware(req, res, async () => { res.emit('finish'); });
  await stable.flush();
  const messages = memoryRecords(manager.channel('memory')).map((record) => record.message);
  assert.ok(messages.includes('HTTP request received'));
  assert.ok(messages.includes('HTTP request completed'));

  await provider.teardown();
  assert.equal(provider.state, 'closed');
  assert.equal(stable.getTarget().health().status, 'bootstrap');
  assert.equal(Object.prototype.hasOwnProperty.call(app, 'logger'), false);
});

test('reload atomically swaps channels while preserving stable and child logger references', async () => {
  process.env.APP_ENV = 'development';
  process.env.LOG_PROCESS_ERRORS = 'false';
  process.env.LOG_GLOBALS = 'false';

  const app = new FakeApp(createConfig({
    profile: 'production',
    level: 'debug',
    channel: 'memoryA',
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
    processErrors: { enabled: false },
    channels: { memoryA: { driver: 'memory' } },
  }));

  const provider = new LoggerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();

  const logger = app.resolve('logger');
  const child = logger.child({ component: 'reload-test' });
  const first = app.resolve('logger.manager').channel('memoryA');
  logger.info('before-reload');
  await logger.flush();
  assert.equal(memoryRecords(first)[0].message, 'before-reload');

  await provider.reload({
    channel: 'memoryB',
    channels: { memoryB: { driver: 'memory' } },
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
  });

  assert.equal(app.resolve('logger'), logger);
  logger.info('after-reload');
  child.info('child-after-reload');
  await logger.flush();
  const second = app.resolve('logger.manager').channel('memoryB');
  assert.equal(memoryRecords(second).some((record) => record.message === 'after-reload'), true);
  assert.equal(memoryRecords(second).some((record) => record.message === 'child-after-reload'), true);
  assert.equal(app.resolve('logger.configuration').get('channel'), 'memoryB');

  await provider.teardown();
});

test('legacy console/file configuration is translated without requiring an app migration', async () => {
  process.env.APP_ENV = 'development';
  process.env.LOG_PROCESS_ERRORS = 'false';
  process.env.LOG_GLOBALS = 'false';
  delete process.env.LOG_FILE;
  delete process.env.LOG_FILE_ENABLED;
  delete process.env.LOG_CONSOLE;
  delete process.env.LOG_CONSOLE_ENABLED;

  const app = new FakeApp(createConfig({
    level: 'debug',
    mode: 'json',
    console: { enabled: false, prefix: '[LEGACY] ' },
    file: { enabled: false },
    captureProcessErrors: false,
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
  }));

  const provider = new LoggerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();

  const config = app.resolve('logger.configuration');
  assert.equal(config.get('channel'), 'stack');
  assert.deepEqual(config.get('channels.stack.channels'), ['null']);
  assert.equal(config.get('processErrors.enabled'), false);
  app.resolve('logger').info('discarded-but-safe');
  await app.resolve('logger').flush();
  assert.equal(provider.health().status, 'healthy');

  await provider.teardown();
});

test('process error handlers are explicitly owned and removed during teardown', async () => {
  process.env.APP_ENV = 'development';
  process.env.LOG_GLOBALS = 'false';
  delete process.env.LOG_PROCESS_ERRORS;

  const before = process.listenerCount('warning');
  const app = new FakeApp(createConfig({
    profile: 'production',
    level: 'debug',
    channel: 'memory',
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
    processErrors: { enabled: true, uncaughtException: false, unhandledRejection: false, warning: true },
    channels: { memory: { driver: 'memory' } },
  }));

  const provider = new LoggerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();
  assert.equal(process.listenerCount('warning'), before + 1);
  assert.equal(app.resolve('logger.processErrors') != null, true);

  await provider.teardown();
  assert.equal(process.listenerCount('warning'), before);
});

test('disabled configuration swaps to a complete NullLogger without breaking bindings', async () => {
  process.env.APP_ENV = 'development';
  process.env.LOG_GLOBALS = 'false';
  process.env.LOG_ENABLED = 'false';

  const app = new FakeApp(createConfig({
    enabled: false,
    profile: 'production',
    level: 'info',
    channel: 'console',
    provider: { strictConfig: true, failFast: true, bootSummary: false, globals: false },
    channels: { console: { driver: 'console' } },
  }));
  const provider = new LoggerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();

  const logger = app.resolve('logger');
  assert.equal(logger.info('ignored'), false);
  assert.equal(logger.health().status, 'disabled');
  assert.equal(provider.state, 'disabled');
  assert.equal(app.resolve('logger.manager') != null, true);

  await provider.teardown();
});

test('production policy rejects an active audit channel using a placeholder key', async () => {
  process.env.APP_ENV = 'production';
  process.env.NODE_ENV = 'production';
  process.env.APP_KEY = 'change_me_to_a_long_random_secure_string';
  process.env.LOG_GLOBALS = 'false';
  process.env.LOG_PROCESS_ERRORS = 'false';

  const app = new FakeApp(createConfig({
    profile: 'production',
    level: 'info',
    channel: 'audit',
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
    processErrors: { enabled: false },
    channels: {
      audit: {
        driver: 'audit',
        directory: 'storage/logs/audit',
        filename: 'audit.ndjson',
        secret: process.env.APP_KEY,
      },
    },
  }, { env: 'production' }));

  const provider = new LoggerServiceProvider(app);
  provider.register();
  await assert.rejects(
    () => provider.init(),
    (error) => error.code === 'LOGGER_PRODUCTION_POLICY_FAILED'
      && error.diagnostics.some((item) => item.code === 'LOGGER_AUDIT_KEY_PLACEHOLDER'),
  );
  await provider.teardown();
});

test('file channel is readied, flushed, and closed through the provider lifecycle', async () => {
  process.env.APP_ENV = 'development';
  process.env.LOG_GLOBALS = 'false';
  process.env.LOG_PROCESS_ERRORS = 'false';
  const directory = await mkdtemp(path.join(tmpdir(), 'rawnode-provider-file-'));

  const app = new FakeApp(createConfig({
    profile: 'production',
    level: 'debug',
    channel: 'daily',
    provider: { strictConfig: true, failFast: true, healthCheckOnBoot: true, bootSummary: false, globals: false },
    processErrors: { enabled: false },
    channels: {
      daily: {
        driver: 'file',
        directory,
        filename: 'application.log',
        maxBytes: 1024 * 1024,
        rotateIntervalMs: 0,
        compress: false,
      },
    },
  }));

  const provider = new LoggerServiceProvider(app);
  try {
    provider.register();
    await provider.init();
    await provider.boot();
    app.resolve('logger').info('persisted-record', { id: 42 });
    await app.resolve('logger.flush')();
    const contents = await readFile(path.join(directory, 'application.log'), 'utf8');
    assert.match(contents, /persisted-record/);
    assert.match(contents, /42/);
  } finally {
    await provider.teardown();
    await rm(directory, { recursive: true, force: true });
  }
});