'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  UnifiedServerServiceProvider,
  normalizeUnifiedProviderSettings,
  prepareUnifiedProviderSettings,
  publicUnifiedProviderSettings,
} from '../../src/foundation/providers/UnifiedServerServiceProvider.js';

class ConfigRepository {
  constructor(values = {}) { this.values = values; }
  get(pathName) {
    let current = this.values;
    for (const part of String(pathName).split('.')) current = current?.[part];
    return current;
  }
}

class TestApplication extends EventEmitter {
  constructor(config = {}) {
    super();
    this.container = this;
    this.bindings = new Map();
    this.aliases = new Map();
    this.tags = new Map();
    this.rootPath = process.cwd();
    this.environment = 'development';
    this.singleton('config', () => new ConfigRepository(config));
    this.singleton('logger', () => ({ debug() {}, info() {}, warn() {}, error() {} }));
  }

  singleton(key, factory) {
    this.bindings.set(key, { factory, singleton: true, resolved: false, value: undefined });
    return this;
  }

  transient(key, factory) {
    this.bindings.set(key, { factory, singleton: false, resolved: false, value: undefined });
    return this;
  }

  bind(key, factory) { return this.transient(key, factory); }

  instance(key, value) {
    this.bindings.set(key, { singleton: true, resolved: true, value });
    return this;
  }

  alias(alias, original) {
    this.aliases.set(alias, original);
    return this;
  }

  bound(key) { return this.has(key); }

  has(key) {
    return this.bindings.has(key) || this.aliases.has(key);
  }

  tag(key, ...names) {
    for (const name of names) {
      const list = this.tags.get(name) || [];
      if (!list.includes(key)) list.push(key);
      this.tags.set(name, list);
    }
    return this;
  }

  resolve(key) {
    if (this.aliases.has(key)) return this.resolve(this.aliases.get(key));
    const entry = this.bindings.get(key);
    if (!entry) throw new Error(`missing binding: ${key}`);
    if (entry.singleton && entry.resolved) return entry.value;
    const value = entry.factory ? entry.factory(this) : entry.value;
    if (entry.singleton) {
      entry.value = value;
      entry.resolved = true;
    }
    return value;
  }
}

function createHttpRuntime() {
  function runtime() {}
  runtime.createServer = () => ({})
  runtime.ready = async () => runtime;
  runtime.health = () => ({ ok: true, ready: true });
  return runtime;
}

function createWebSocketRuntime() {
  const runtime = new EventEmitter();
  runtime.attachUpgradeRegistry = () => runtime;
  runtime.detachUpgradeRegistry = () => runtime;
  return runtime;
}

function createTcpRuntime() {
  const runtime = new EventEmitter();
  runtime.handle = () => runtime;
  return runtime;
}

function createUdpRuntime() {
  const runtime = new EventEmitter();
  runtime.listen = async () => runtime;
  return runtime;
}

function installProtocolRuntimes(app) {
  const runtimes = {
    http: createHttpRuntime(),
    websocket: createWebSocketRuntime(),
    tcp: createTcpRuntime(),
    udp: createUdpRuntime(),
  };
  app.instance('http.server.runtime', runtimes.http);
  app.instance('ws', runtimes.websocket);
  app.instance('tcp', runtimes.tcp);
  app.instance('udp', runtimes.udp);
  return runtimes;
}

function baseConfig(overrides = {}) {
  return {
    unified: {
      enabled: true,
      required: false,
      autoStart: false,
      profile: 'enterprise',
      failFast: true,
      bootSummary: false,
      listen: { host: '127.0.0.1', port: 0, backlog: 511 },
      protocols: { http: true, websocket: true, tcp: true, udp: true },
      startup: { atomic: true, ephemeralPortRetries: 5, optionalProtocols: [] },
      classification: { maxBytes: 64, timeoutMs: 300, ambiguous: 'reject' },
      lifecycle: {
        startupTimeoutMs: 1_000,
        shutdownTimeoutMs: 500,
        forceCloseTimeoutMs: 25,
        throwOnShutdownError: true,
        closeExternal: false,
      },
      observability: { enabled: true, prefix: 'rawnode_unified' },
      integration: {
        reuseHttpRuntime: true,
        reuseWebSocketRuntime: true,
        reuseTcpRuntime: true,
        reuseUdpRuntime: true,
        requireExistingRuntimes: false,
        requireHttpRuntime: true,
        rejectStandaloneListeners: true,
        enforceSameNumericPort: true,
      },
      readiness: { enabled: true, requireListening: false },
      signals: { enabled: false },
      diagnostics: { enabled: true, strictProduction: false },
      ...overrides,
    },
  };
}

function preserveEnv(names) {
  const saved = new Map(names.map((name) => [name, process.env[name]]));
  return () => {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

test('settings normalize once, freeze after preparation, and never expose TLS secrets', async () => {
  const config = new ConfigRepository(baseConfig({
    tls: {
      enabled: true,
      key: '-----BEGIN PRIVATE KEY-----\nPRIVATE\n-----END PRIVATE KEY-----',
      cert: '-----BEGIN CERTIFICATE-----\nCERTIFICATE\n-----END CERTIFICATE-----',
      passphrase: 'do-not-expose',
      alpnProtocols: ['http/1.1', 'rawnode-tcp/1'],
    },
  }));

  const normalized = normalizeUnifiedProviderSettings(config, { environment: 'development' });
  const settings = await prepareUnifiedProviderSettings(normalized, { rootPath: process.cwd() });
  const publicSettings = publicUnifiedProviderSettings(settings);

  assert.equal(settings.profile, 'enterprise');
  assert.equal(settings.runtime.start.classification.ambiguous, 'reject');
  assert.equal(settings.runtime.start.startup.atomic, true);
  assert.equal(settings.runtime.start.port, 0);
  assert.equal(Object.isFrozen(settings), true);
  assert.equal(Object.isFrozen(settings.runtime.start), true);
  assert.equal(publicSettings.tls.enabled, true);
  assert.equal(publicSettings.tls.keyConfigured, true);
  assert.equal(publicSettings.tls.certificateConfigured, true);
  assert.equal(JSON.stringify(publicSettings).includes('PRIVATE'), false);
  assert.equal(JSON.stringify(publicSettings).includes('do-not-expose'), false);
});


test('explicit legacy top-level listen aliases still override imported defaults', async () => {
  const config = new ConfigRepository(baseConfig({
    listen: undefined,
    host: '127.0.0.1',
    port: 43210,
    backlog: 123,
  }));
  const normalized = normalizeUnifiedProviderSettings(config, { environment: 'development' });
  const settings = await prepareUnifiedProviderSettings(normalized, { rootPath: process.cwd() });
  assert.equal(settings.runtime.start.host, '127.0.0.1');
  assert.equal(settings.runtime.start.port, 43210);
  assert.equal(settings.runtime.start.backlog, 123);
});

test('Proxy Protocol trust normalizes boolean-like strings instead of treating them as host rules', async () => {
  const config = new ConfigRepository(baseConfig({
    proxyProtocol: {
      enabled: true,
      required: false,
      trusted: 'false',
    },
  }));
  const normalized = normalizeUnifiedProviderSettings(config, { environment: 'development' });
  const settings = await prepareUnifiedProviderSettings(normalized, { rootPath: process.cwd() });
  assert.equal(settings.runtime.start.proxyProtocol.enabled, true);
  assert.equal(settings.runtime.start.proxyProtocol.trusted, false);
});

test('provider reuses the exact first-party protocol runtimes and exposes enterprise bindings', async () => {
  const app = new TestApplication(baseConfig());
  const runtimes = installProtocolRuntimes(app);

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();

  const unifiedApp = app.resolve('unified.app');
  const manager = app.resolve('unified.manager');

  assert.equal(unifiedApp.http, runtimes.http);
  assert.equal(unifiedApp.ws, runtimes.websocket);
  assert.equal(unifiedApp.tcp, runtimes.tcp);
  assert.equal(unifiedApp.udp, runtimes.udp);
  assert.equal(manager.options.httpApp, runtimes.http);
  assert.equal(manager.options.wsApp, runtimes.websocket);
  assert.equal(manager.options.tcpApp, runtimes.tcp);
  assert.equal(manager.options.udpApp, runtimes.udp);
  assert.equal(app.resolve('unified'), unifiedApp);
  assert.equal(app.resolve('unified.server'), manager);
  assert.equal(typeof app.resolve('unified.health'), 'function');
  assert.equal(typeof app.resolve('unified.prometheus'), 'function');
  assert.equal(app.tags.get('console.command').length, 4);

  await provider.teardown();
  assert.equal(manager.closeCalls.length, 1);
});

test('auto-start shares one promise, registers readiness, and installs one signal manager', async () => {
  const app = new TestApplication(baseConfig({
    autoStart: true,
    readiness: {
      enabled: true,
      critical: true,
      requireListening: true,
      liveness: true,
      timeoutMs: 250,
    },
    signals: {
      enabled: true,
      signals: ['SIGTERM'],
      timeoutMs: 250,
      setExitCode: true,
      force: true,
      exit: true,
    },
  }));
  installProtocolRuntimes(app);

  const readinessChecks = new Map();
  app.instance('app.readiness', {
    register(name, fn, options) { readinessChecks.set(name, { fn, options }); },
    unregister(name) { readinessChecks.delete(name); },
  });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();

  const first = provider.start();
  const second = provider.start();
  assert.equal(first, second);
  await first;

  await provider.boot();
  const manager = app.resolve('unified.manager');
  assert.equal(manager.startCalls.length, 1);
  assert.equal(manager.signalManagers.length, 1);
  assert.equal(manager.signalManagers[0].options.forceExit, true);
  assert.equal(manager.signalManagers[0].options.close.force, true);
  assert.equal(manager.signalManagers[0].options.close.timeoutMs, 500);
  assert.equal(readinessChecks.has('unified.transport'), true);
  assert.equal(readinessChecks.has('unified.liveness'), true);

  const ready = await readinessChecks.get('unified.transport').fn();
  assert.equal(ready.ok, true);
  assert.equal(ready.ready, true);

  await Promise.all([provider.teardown(), provider.teardown()]);
  assert.equal(manager.closeCalls.length, 1);
  assert.equal(manager.signalManagers[0].uninstalled, true);
  assert.equal(readinessChecks.size, 0);
});

test('doctor rejects an already-listening standalone TCP manager before Unified binds', async () => {
  const app = new TestApplication(baseConfig());
  installProtocolRuntimes(app);
  app.instance('tcp.manager', {
    health() {
      return {
        connections: {
          default: {
            state: 'listening',
            listening: true,
            address: { address: '127.0.0.1', port: 7070, family: 'IPv4' },
          },
        },
      };
    },
  });

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  const report = await app.resolve('unified.doctor').run({
    resolveDependencies: true,
    inspectConflicts: true,
  });

  assert.equal(report.ok, false);
  assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_STANDALONE_LISTENER_CONFLICT'));
});

test('TLS files are read asynchronously during init and passed as protected buffers to startup', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-unified-provider-'));
  const keyPath = path.join(root, 'key.pem');
  const certPath = path.join(root, 'cert.pem');
  await writeFile(keyPath, 'KEY', { mode: 0o600 });
  await writeFile(certPath, 'CERT', { mode: 0o600 });

  const app = new TestApplication(baseConfig({
    autoStart: true,
    tls: {
      enabled: true,
      keyPath,
      certPath,
      alpnProtocols: ['http/1.1', 'rawnode-tcp/1'],
      unknownAlpn: 'reject',
    },
  }));
  app.rootPath = root;
  installProtocolRuntimes(app);

  const provider = new UnifiedServerServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot();

  const manager = app.resolve('unified.manager');
  assert.equal(manager.startCalls.length, 1);
  assert.equal(Buffer.isBuffer(manager.startCalls[0].tls.options.key), true);
  assert.equal(Buffer.isBuffer(manager.startCalls[0].tls.options.cert), true);
  assert.equal(manager.startCalls[0].tls.options.key.toString(), 'KEY');
  assert.equal(manager.startCalls[0].tls.options.cert.toString(), 'CERT');

  await provider.teardown();
});

test('doctor rejects empty TLS key and certificate material before socket creation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-unified-empty-tls-'));
  try {
    const keyPath = path.join(root, 'key.pem');
    const certPath = path.join(root, 'cert.pem');
    await writeFile(keyPath, '', { mode: 0o600 });
    await writeFile(certPath, '', { mode: 0o600 });

    const app = new TestApplication(baseConfig({
      tls: {
        enabled: true,
        keyPath,
        certPath,
        alpnProtocols: ['http/1.1', 'rawnode-tcp/1'],
        unknownAlpn: 'reject',
      },
    }));
    app.rootPath = root;
    installProtocolRuntimes(app);
    const provider = new UnifiedServerServiceProvider(app);
    provider.register();
    await provider.init();
    const report = await app.resolve('unified.doctor').run();
    assert.equal(report.ok, false);
    assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_TLS_MATERIAL_INCOMPLETE'));
    await provider.teardown();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('production preflight rejects ambiguous TCP fallback', async () => {
  const restore = preserveEnv(['APP_ENV', 'NODE_ENV']);
  process.env.APP_ENV = 'production';
  try {
    const app = new TestApplication(baseConfig({
      profile: 'enterprise',
      classification: { maxBytes: 64, timeoutMs: 300, ambiguous: 'tcp' },
      diagnostics: { strictProduction: true },
    }));
    app.environment = 'production';
    installProtocolRuntimes(app);

    const provider = new UnifiedServerServiceProvider(app);
    provider.register();
    await provider.init();
    const report = await app.resolve('unified.doctor').run({ inspectConflicts: false });

    assert.equal(report.ok, false);
    assert.ok(report.errors.some((entry) => entry.code === 'UNIFIED_AMBIGUOUS_CLASSIFICATION_UNSAFE'));
  } finally {
    restore();
  }
});

test('teardown does not instantiate a lazy Unified runtime', async () => {
  const app = new TestApplication(baseConfig({ autoStart: false }));
  let factories = 0;
  globalThis.__RAWNODE_UNIFIED_MANAGER_FACTORY__ = (options) => {
    factories++;
    return {
      options,
      state: 'idle',
      start() { throw new Error('not expected'); },
      close() { throw new Error('not expected'); },
      on() {},
      off() {},
    };
  };

  try {
    const provider = new UnifiedServerServiceProvider(app);
    provider.register();
    await provider.init();
    await provider.teardown();
    assert.equal(factories, 0);
  } finally {
    delete globalThis.__RAWNODE_UNIFIED_MANAGER_FACTORY__;
  }
});
