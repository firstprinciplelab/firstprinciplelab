'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import RouteServerServiceProvider, {
  RouteServerProviderError,
} from '../../src/foundation/providers/RouteServerServiceProvider.js';
import LegacyRouteServiceProvider from '../../src/foundation/providers/RouteServiceProvider.js';
import ProtocolRouteManager from '../../src/routes/ProtocolRouteManager.js';

class TestContainer {
  constructor(seed = {}) {
    this.factories = new Map();
    this.instances = new Map(Object.entries(seed));
    this.aliases = new Map();
    this.tags = new Map();
  }
  singleton(key, factory) { this.factories.set(key, factory); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  instance(key, value) { this.instances.set(key, value); return this; }
  alias(target, alias) { this.aliases.set(alias, target); return this; }
  has(key) { return this.instances.has(key) || this.factories.has(key) || this.aliases.has(key); }
  tag(key, name) { const entries = this.tags.get(name) || new Set(); entries.add(key); this.tags.set(name, entries); return this; }
  resolve(key) {
    const canonical = this.aliases.get(key) || key;
    if (this.instances.has(canonical)) return this.instances.get(canonical);
    if (!this.factories.has(canonical)) throw new Error(`Service not bound: ${canonical}`);
    const value = this.factories.get(canonical)(this);
    this.instances.set(canonical, value);
    return value;
  }
  async runInMessageScope(_message, callback) { return await callback(); }
}

class ReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, callback, options = {}) { this.checks.set(name, { callback, options }); return this; }
  unregister(name) { this.checks.delete(name); return this; }
}

class FakeNamespace extends EventEmitter {}
class FakeWsRuntime {
  constructor() { this.namespaces = new Map(); this.transportCloses = 0; }
  of(name = '/') {
    if (!this.namespaces.has(name)) this.namespaces.set(name, new FakeNamespace());
    return this.namespaces.get(name);
  }
  close() { this.transportCloses++; }
}

function createApp(seed = {}, rootPath = process.cwd()) {
  const container = new TestContainer(seed);
  const app = new EventEmitter();
  app.rootPath = rootPath;
  app.environment = 'test';
  app.container = container;
  app.singleton = (key, factory) => { container.singleton(key, () => factory(app)); return app; };
  app.bind = (key, factory) => { container.bind(key, () => factory(app)); return app; };
  app.instance = (key, value) => { container.instance(key, value); return app; };
  app.alias = (target, alias) => { container.alias(target, alias); return app; };
  app.has = (key) => container.has(key);
  app.resolve = (key) => container.resolve(key);
  app.tag = (key, name) => { container.tag(key, name); return app; };
  container.instance('app', app);
  return app;
}

function routeConfig(overrides = {}) {
  return {
    enabled: true,
    required: true,
    environment: 'test',
    profile: 'test',
    failFast: true,
    strictConfig: true,
    freeze: false,
    bootSummary: false,
    protocols: { http: false, ws: false, tcp: false, udp: false },
    bootstrapFiles: [],
    files: {
      http: { file: 'routes/web.js', required: false, managed: true },
      ws: { file: 'routes/ws.js', required: false, managed: true },
      tcp: { file: 'routes/tcp.js', required: false, managed: true },
      udp: { file: 'routes/udp.js', required: false, managed: true },
    },
    provider: {
      doctorOnBoot: true,
      doctorDeepOnBoot: true,
      doctorFailFast: true,
      rollbackOnBootFailure: true,
    },
    readiness: {
      enabled: true,
      critical: true,
      timeoutMs: 1_000,
      name: 'protocol.routes',
      liveness: true,
      livenessName: 'protocol.routes.liveness',
    },
    lifecycle: {
      bootTimeoutMs: 5_000,
      reloadTimeoutMs: 5_000,
      rollbackTimeoutMs: 2_000,
      idleTimeoutMs: 2_000,
      shutdownTimeoutMs: 2_000,
    },
    security: {
      enforceRoot: true,
      allowAbsolutePaths: false,
      allowedExtensions: ['.js', '.mjs'],
      maxPathBytes: 4_096,
      maxRouteFiles: 16,
    },
    development: { reload: true },
    commands: { enabled: false },
    ...overrides,
  };
}

function configService(routes) {
  return { get: (key) => key === 'routes' ? routes : undefined };
}

function quietLogger() {
  return { info() {}, warn() {}, error() {}, debug() {} };
}

async function makeRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-route-provider-'));
  await mkdir(path.join(root, 'routes'), { recursive: true });
  return root;
}

test('canonical provider preserves the RouteServiceProvider compatibility entry point', () => {
  assert.equal(LegacyRouteServiceProvider, RouteServerServiceProvider);
  assert.equal(RouteServerServiceProvider.providerId, 'rawnode.routes.server');
  assert.equal(RouteServerServiceProvider.priority, 85);
  assert.ok(RouteServerServiceProvider.before.includes('UnifiedServerServiceProvider'));
  assert.ok(RouteServerServiceProvider.provides.includes('routes.manager'));
  assert.ok(RouteServerProviderError.prototype instanceof Error);
});

test('provider boots one route graph, reuses the exact runtime and registers readiness', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'ws.js'), `
      export default function register(manager) {
        manager.ws.event('echo', async (request) => request.payload)
          .name('ws.echo')
          .ack('required');
      }
    `);

    const ws = new FakeWsRuntime();
    const readiness = new ReadinessRegistry();
    const routes = routeConfig({
      protocols: { http: false, ws: true, tcp: false, udp: false },
      files: {
        http: { file: 'routes/web.js', required: false, managed: true },
        ws: { file: 'routes/ws.js', required: true, managed: true },
        tcp: { file: 'routes/tcp.js', required: false, managed: true },
        udp: { file: 'routes/udp.js', required: false, managed: true },
      },
    });
    const app = createApp({
      config: configService(routes),
      ws,
      'app.readiness': readiness,
      logger: quietLogger(),
      events: new EventEmitter(),
    }, root);

    const provider = new RouteServerServiceProvider(app);
    provider.register();
    provider.init();

    assert.equal(app.resolve('routes.provider'), provider);
    assert.equal(app.resolve('routes.server.provider'), provider);
    assert.equal(app.resolve('routes.ws'), provider.manager().ws);
    assert.equal(app.resolve('router.ws'), provider.manager().ws);

    const first = provider.boot();
    const second = provider.boot();
    assert.equal(first, second, 'concurrent boot calls must share one promise');
    const manager = await first;

    assert.equal(manager.runtimes.ws, ws);
    assert.equal(provider.health().ready, true);
    assert.equal(provider.readiness().ok, true);
    assert.equal(provider.liveness().ok, true);
    assert.equal(provider.manager().list({ protocol: 'ws' })[0].name, 'ws.echo');
    assert.match(provider.manager().fingerprint(), /^[a-f0-9]{64}$/);
    assert.equal(readiness.checks.size, 2);
    assert.equal((await readiness.checks.get('protocol.routes').callback()).ok, true);

    const readyResponse = responseRecorder();
    await app.resolve('routes.ready.handler')({}, readyResponse);
    assert.equal(readyResponse.statusCode, 200);
    assert.equal(readyResponse.payload.ok, true);

    const metricsResponse = responseRecorder();
    await app.resolve('routes.metrics.handler')({}, metricsResponse);
    assert.equal(metricsResponse.statusCode, 200);
    assert.match(String(metricsResponse.body), /rawnode_routes_registered/);

    const closeOne = provider.close();
    const closeTwo = provider.close();
    assert.equal(closeOne, closeTwo, 'concurrent close calls must share one promise');
    await closeOne;

    assert.equal(provider.providerState().state, 'closed');
    assert.equal(readiness.checks.size, 0);
    assert.equal(ws.transportCloses, 0, 'route provider must not close an externally owned transport runtime');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('disabled provider remains live without reporting route readiness', async () => {
  const routes = routeConfig({
    enabled: false,
    required: false,
    readiness: { enabled: false },
  });
  const app = createApp({ config: configService(routes), logger: quietLogger() });
  const provider = new RouteServerServiceProvider(app);
  provider.register();
  provider.init();
  await provider.boot();

  assert.equal(provider.health().ok, true);
  assert.equal(provider.health().ready, false);
  assert.equal(provider.providerState().state, 'disabled');
  await provider.close();
});

test('required runtime failures are rejected during provider preflight', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'ws.js'), 'export default () => {};\n');
    const routes = routeConfig({
      protocols: { http: false, ws: true, tcp: false, udp: false },
      files: {
        http: { file: 'routes/web.js', required: false, managed: true },
        ws: { file: 'routes/ws.js', required: true, managed: true },
        tcp: { file: 'routes/tcp.js', required: false, managed: true },
        udp: { file: 'routes/udp.js', required: false, managed: true },
      },
    });
    const app = createApp({ config: configService(routes), logger: quietLogger() }, root);
    const provider = new RouteServerServiceProvider(app);
    provider.register();
    provider.init();

    await assert.rejects(
      provider.boot(),
      (error) => error?.code === 'ROUTE_PROVIDER_PREFLIGHT_FAILED'
        && error?.details?.diagnostics?.some((item) => item.code === 'ROUTE_RUNTIME_MISSING'),
    );
    assert.equal(provider.providerState().state, 'failed');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the loader enforces the application root even when the optional doctor is disabled', async () => {
  const root = await makeRoot();
  const outside = await makeRoot();
  try {
    const outsideRoute = path.join(outside, 'routes', 'outside.mjs');
    await writeFile(outsideRoute, 'export default () => {};\n');

    const routes = routeConfig({
      production: true,
      environment: 'production',
      profile: 'production',
      provider: {
        doctorOnBoot: false,
        doctorDeepOnBoot: false,
        doctorFailFast: false,
        rollbackOnBootFailure: true,
      },
      protocols: { http: true, ws: false, tcp: false, udp: false },
      files: {
        http: { file: outsideRoute, required: true, managed: true },
        ws: { file: 'routes/ws.js', required: false, managed: true },
        tcp: { file: 'routes/tcp.js', required: false, managed: true },
        udp: { file: 'routes/udp.js', required: false, managed: true },
      },
      security: {
        enforceRoot: true,
        allowAbsolutePaths: true,
        allowedExtensions: ['.js', '.mjs'],
        maxPathBytes: 4_096,
        maxRouteFiles: 16,
      },
      development: { reload: false },
      readiness: { enabled: false },
    });

    const app = createApp({
      config: configService(routes),
      logger: quietLogger(),
      router: { list: () => [] },
    }, root);
    const provider = new RouteServerServiceProvider(app);
    provider.register();
    provider.init();

    await assert.rejects(
      provider.boot(),
      (error) => error?.code === 'ROUTE_FILE_OUTSIDE_ROOT',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});


test('bootstrap route files load before the canonical HTTP route file', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'docs.js'), `
      export default function register(manager) { manager.app.routeOrder.push('docs'); }
    `);
    await writeFile(path.join(root, 'routes', 'web.js'), `
      export default function register(manager) { manager.app.routeOrder.push('web'); }
    `);

    const httpRouter = { list: () => [] };
    const routes = routeConfig({
      protocols: { http: true, ws: false, tcp: false, udp: false },
      bootstrapFiles: [
        { protocol: 'http', file: 'routes/docs.js', required: true, enabled: true },
      ],
      files: {
        http: { file: 'routes/web.js', required: true, managed: true },
        ws: { file: 'routes/ws.js', required: false, managed: true },
        tcp: { file: 'routes/tcp.js', required: false, managed: true },
        udp: { file: 'routes/udp.js', required: false, managed: true },
      },
    });
    const app = createApp({
      config: configService(routes),
      router: httpRouter,
      logger: quietLogger(),
    }, root);
    app.routeOrder = [];

    const provider = new RouteServerServiceProvider(app);
    provider.register();
    provider.init();
    await provider.boot();

    assert.deepEqual(app.routeOrder, ['docs', 'web']);
    assert.equal(provider.manager().httpRouter, httpRouter);
    assert.equal(provider.health().ready, true);
    await provider.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('required HTTP routes cannot become ready without the real HTTP router', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'web.js'), 'export default () => {};\n');
    const routes = routeConfig({
      provider: {
        doctorOnBoot: false,
        doctorDeepOnBoot: false,
        doctorFailFast: false,
        rollbackOnBootFailure: true,
      },
      protocols: { http: true, ws: false, tcp: false, udp: false },
      files: {
        http: { file: 'routes/web.js', required: true, managed: true },
        ws: { file: 'routes/ws.js', required: false, managed: true },
        tcp: { file: 'routes/tcp.js', required: false, managed: true },
        udp: { file: 'routes/udp.js', required: false, managed: true },
      },
      readiness: { enabled: false },
    });
    const app = createApp({ config: configService(routes), logger: quietLogger() }, root);
    const provider = new RouteServerServiceProvider(app);
    provider.register();
    provider.init();

    await assert.rejects(
      provider.boot(),
      (error) => error?.code === 'HTTP_ROUTE_REGISTRY_UNAVAILABLE',
    );
    assert.equal(provider.health().ready, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test('development reload keeps the registered-route gauge synchronized', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'ws.js'), `
      export default function register(manager) {
        manager.ws.event('reload:echo', async (request) => request.payload)
          .name('ws.reload.echo')
          .ack('required');
      }
    `);
    const app = createApp({}, root);
    const manager = new ProtocolRouteManager({
      app,
      container: app.container,
      ws: new FakeWsRuntime(),
      config: {
        enabled: true,
        required: true,
        production: false,
        failFast: true,
        freeze: false,
        protocols: { http: false, ws: true, tcp: false, udp: false },
        files: {
          http: { file: 'routes/web.js', required: false, managed: false },
          ws: { file: 'routes/ws.js', required: true, managed: true },
          tcp: { file: 'routes/tcp.js', required: false, managed: true },
          udp: { file: 'routes/udp.js', required: false, managed: true },
        },
        development: { reload: true },
        security: {
          enforceRoot: true,
          allowAbsolutePaths: false,
          allowedExtensions: ['.js', '.mjs'],
          maxPathBytes: 4_096,
          maxRouteFiles: 16,
        },
      },
    });

    await manager.boot();
    assert.equal(manager.metrics().global.registered, 1);
    await manager.reload();
    assert.equal(manager.metrics().global.registered, 1);
    assert.equal(manager.reloadCount, 1);
    await manager.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('disabled protocols may compile without attaching when policy is compile', async () => {
  const root = await makeRoot();
  try {
    await writeFile(path.join(root, 'routes', 'ws.js'), `
      export default function register(manager) {
        manager.ws.event('offline:compiled', async () => true)
          .name('ws.offline.compiled');
      }
    `);
    const app = createApp({}, root);
    const manager = new ProtocolRouteManager({
      app,
      container: app.container,
      config: {
        enabled: true,
        required: false,
        production: false,
        failFast: true,
        freeze: false,
        disabledProtocolPolicy: 'compile',
        protocols: { http: false, ws: false, tcp: false, udp: false },
        files: {
          http: { file: 'routes/web.js', required: false, managed: false },
          ws: { file: 'routes/ws.js', required: false, managed: true },
          tcp: { file: 'routes/tcp.js', required: false, managed: true },
          udp: { file: 'routes/udp.js', required: false, managed: true },
        },
        development: { reload: true },
        security: {
          enforceRoot: true,
          allowAbsolutePaths: false,
          allowedExtensions: ['.js', '.mjs'],
          maxPathBytes: 4_096,
          maxRouteFiles: 16,
        },
      },
    });

    await manager.boot();
    assert.equal(manager.health().ready, true);
    assert.equal(manager.list({ protocol: 'ws' })[0].name, 'ws.offline.compiled');
    assert.equal(manager.ws.attached, false);
    await manager.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function responseRecorder() {
  return {
    statusCode: 0,
    headers: Object.create(null),
    payload: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; return this; },
    type(value) { this.headers['content-type'] = value; return this; },
    json(value) { this.payload = value; this.body = JSON.stringify(value); return value; },
    send(value) { this.body = value; return value; },
    end(value) { this.body = value; return value; },
  };
}
