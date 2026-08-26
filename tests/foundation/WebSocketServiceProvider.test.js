'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';

import ServiceContainer from '../../../src/foundation/ServiceContainer.js';
import {
  WebSocketServiceProvider,
  WebSocketProviderError,
} from '../../../src/foundation/providers/WebSocketServiceProvider.js';
import { RedisClusterAdapter } from '#ws';
import { FakeRedisClient } from '../../support/FakeRedisClient.js';

class Config {
  constructor(value) { this.value = value; }
  get(key, fallback = undefined) {
    if (key === 'ws' || key === 'websocket') return this.value;
    if (key === 'app.env') return this.value?.env || fallback;
    if (key === 'cache.redis') return this.value?.cluster?.redis || fallback;
    return fallback;
  }
}

function makeApp(wsConfig = {}) {
  const container = new ServiceContainer((key) => key);
  const app = {
    container,
    rootPath: process.cwd(),
    singleton: (key, factory) => container.singleton(key, factory),
    instance: (key, value) => container.instance(key, value),
    resolve: (key) => container.resolve(key),
    has: (key) => container.has(key),
    tag: (key, ...tags) => container.tag(key, ...tags),
  };

  const events = new EventEmitter();
  events.dispatch = (name, ...args) => events.emit(name, ...args);
  const logger = { info() {}, warn() {}, error() {}, debug() {}, log() {} };
  const health = { checks: new Map(), register(name, fn, options) { this.checks.set(name, { fn, options }); return this; } };

  app.instance('app', app);
  app.instance('config', new Config(wsConfig));
  app.instance('events', events);
  app.instance('logger', logger);
  app.instance('http.health', health);

  return { app, container, events, health };
}

function registerProvider(wsConfig = {}) {
  const context = makeApp(wsConfig);
  const provider = new WebSocketServiceProvider(context.app);
  provider.register();
  return { ...context, provider };
}

test('preserves primary bindings and aliases as one singleton', async () => {
  const { app, provider } = registerProvider({
    enabled: true,
    eager: false,
    failFast: true,
    observability: { bootSummary: false },
    lifecycle: { autoAttachHttp: false, waitForDependencies: false },
    webrtc: { enabled: false },
    stun: { enabled: false },
  });

  const ws = app.resolve('ws');
  assert.equal(app.resolve('io'), ws);
  assert.equal(app.resolve('websocket'), ws);
  assert.equal(app.resolve('ws.engine'), ws.io);
  assert.equal(app.resolve('ws.signaling'), ws.signaling);
  assert.equal(app.resolve('ws.stun'), ws.stun);
  assert.equal(app.ws(), ws);
  assert.equal(app.io(), ws);
  assert.equal(app.websocket(), ws);

  await provider.boot();
  assert.equal((await app.resolve('ws.ready')()).state, 'ready');
  await provider.teardown();
});

test('applies production profile defaults without breaking explicit options', async () => {
  const previous = process.env.WS_PROFILE;
  process.env.WS_PROFILE = 'production';
  try {
    const { app, provider } = registerProvider({
      failFast: false,
      allowedOrigins: ['https://example.test'],
      dynamicNamespaces: true,
      lifecycle: { autoAttachHttp: false, waitForDependencies: false },
      observability: { bootSummary: false },
      webrtc: { enabled: false },
    });

    const settings = app.resolve('ws.config');
    assert.equal(settings.profile, 'production');
    assert.equal(settings.engine.dynamicNamespaces, true, 'explicit compatibility setting remains honored');
    assert.equal(settings.engine.maxConnections, 100_000);
    assert.deepEqual(settings.engine.allowedOrigins, ['https://example.test']);

    const doctor = app.resolve('ws.doctor')({ includeRuntime: false });
    assert.ok(doctor.warnings.some((entry) => entry.code === 'WS_DYNAMIC_NAMESPACES_PRODUCTION'));
    await provider.teardown();
  } finally {
    if (previous === undefined) delete process.env.WS_PROFILE;
    else process.env.WS_PROFILE = previous;
  }
});

test('cluster plugin patches existing and dynamically-created namespaces', async () => {
  const { app, provider } = registerProvider({
    failFast: true,
    eager: true,
    allowedOrigins: ['https://example.test'],
    cluster: {
      enabled: true,
      required: true,
      prefix: 'test:',
      redis: { host: '127.0.0.1', port: 6379 },
      publisher: new FakeRedisClient(),
      subscriber: new FakeRedisClient(),
      readyTimeoutMs: 500,
    },
    lifecycle: { autoAttachHttp: false, waitForDependencies: true, readyTimeoutMs: 500 },
    observability: { bootSummary: false },
    webrtc: { enabled: false },
  });

  const ws = app.resolve('ws');
  const root = ws.of('/');
  assert.ok(root.rooms instanceof RedisClusterAdapter);

  const dynamic = ws.of('/tenant-acme');
  assert.ok(dynamic.rooms instanceof RedisClusterAdapter);
  assert.equal(dynamic.rooms.namespace, '/tenant-acme');
  assert.equal(app.resolve('ws.cluster').adapters.size, 2);

  await provider.boot();
  assert.equal(app.resolve('ws.health')().cluster.ok, true);
  await provider.teardown();
});

test('presence and RTC directory bindings create the engine before singleton caching', async () => {
  const { app, provider } = registerProvider({
    failFast: true,
    eager: false,
    allowedOrigins: ['https://example.test'],
    presence: {
      enabled: true,
      required: true,
      heartbeatMs: 50,
      nodeTtlMs: 200,
      cleanupIntervalMs: 200,
      redis: {},
      client: new FakeRedisClient(),
    },
    rtcDirectory: {
      enabled: true,
      required: true,
      heartbeatMs: 50,
      nodeTtlMs: 200,
      peerTtlMs: 500,
      cleanupIntervalMs: 200,
      redis: {},
      client: new FakeRedisClient(),
      pub: new FakeRedisClient(),
      sub: new FakeRedisClient(),
    },
    lifecycle: { autoAttachHttp: false, waitForDependencies: true, readyTimeoutMs: 500 },
    observability: { bootSummary: false },
    webrtc: { enabled: true },
  });

  const presence = app.resolve('ws.presence');
  const directory = app.resolve('ws.rtcDirectory');
  assert.ok(presence);
  assert.ok(directory);
  assert.equal(app.resolve('ws.presence'), presence);
  assert.equal(app.resolve('ws.rtcDirectory'), directory);

  await provider.boot();
  const health = app.resolve('ws.health')();
  assert.equal(health.presence.ok, true);
  assert.equal(health.rtcDirectory.ok, true);
  await provider.teardown();
});

test('HTTP attachment is idempotent and teardown removes upgrade listeners', async () => {
  const { app, provider } = registerProvider({
    failFast: true,
    lifecycle: { autoAttachHttp: false, waitForDependencies: false },
    observability: { bootSummary: false },
    webrtc: { enabled: false },
  });

  const server = http.createServer((_req, res) => res.end('ok'));
  const attach = app.resolve('ws.attach');
  const first = attach(server);
  const second = attach(server);
  assert.equal(first, second);
  assert.equal(server.listenerCount('upgrade'), 1);
  assert.equal(app.resolve('ws.manager').stats.attachments, 1);

  await provider.teardown();
  assert.equal(server.listenerCount('upgrade'), 0);
  server.close();
});

test('settings snapshots redact secrets and doctor rejects missing signing material', async () => {
  const { app, provider } = registerProvider({
    profile: 'strict',
    failFast: false,
    allowedOrigins: ['https://example.test'],
    cluster: {
      enabled: true,
      requireSignedPackets: true,
      clusterSecret: null,
      redis: { password: 'super-secret-value' },
    },
    lifecycle: { autoAttachHttp: false, waitForDependencies: false },
    observability: { bootSummary: false },
    webrtc: { enabled: false },
  });

  const safe = app.resolve('ws.settings');
  assert.equal(safe.cluster.redis.password, '[redacted]');
  const doctor = app.resolve('ws.doctor')({ includeRuntime: false });
  assert.equal(doctor.ok, false);
  assert.ok(doctor.errors.some((entry) => entry.code === 'WS_CLUSTER_SECRET_REQUIRED'));

  await provider.boot();
  assert.equal(app.resolve('ws.manager').state, 'degraded');
  await provider.teardown();
});

test('health checks and operational commands are registered', async () => {
  const { app, provider, health, container } = registerProvider({
    failFast: true,
    lifecycle: { autoAttachHttp: false, waitForDependencies: false },
    observability: { bootSummary: false, health: true },
    diagnostics: { registerCommands: true },
    webrtc: { enabled: false },
  });

  await provider.boot();
  assert.ok(health.checks.has('websocket.provider'));
  assert.ok(health.checks.has('websocket.dependencies'));
  assert.ok(container.keysTagged('console.command').includes('command.ws.doctor'));
  assert.equal(typeof app.resolve('command.ws.doctor').handle, 'function');
  assert.match(app.resolve('ws.prometheus')(), /rawnode_ws_provider_ready/);
  await provider.teardown();
});

test('invalid profile fails deterministically during registration', () => {
  const previous = process.env.WS_PROFILE;
  process.env.WS_PROFILE = 'not-a-real-profile';
  try {
    assert.throws(() => registerProvider({}), WebSocketProviderError);
  } finally {
    if (previous === undefined) delete process.env.WS_PROFILE;
    else process.env.WS_PROFILE = previous;
  }
});

test('real RFC6455 upgrade honors configured origin policy', async () => {
  const net = await import('node:net');
  const crypto = await import('node:crypto');
  const { app, provider } = registerProvider({
    path: '/socket',
    allowedOrigins: ['https://allowed.example.test'],
    allowMissingOrigin: false,
    failFast: true,
    lifecycle: { autoAttachHttp: false, waitForDependencies: false },
    observability: { bootSummary: false },
    webrtc: { enabled: false },
  });

  const server = http.createServer((_req, res) => res.end('ok'));
  app.resolve('ws.attach')(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  async function upgrade(origin) {
    return await new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1');
      let data = '';
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error('upgrade response timeout'));
      }, 1_000);

      socket.setEncoding('utf8');
      socket.on('connect', () => {
        const key = crypto.randomBytes(16).toString('base64');
        socket.write([
          'GET /socket HTTP/1.1',
          `Host: 127.0.0.1:${port}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          `Origin: ${origin}`,
          '',
          '',
        ].join('\r\n'));
      });
      socket.on('data', (chunk) => {
        data += chunk;
        if (!data.includes('\r\n\r\n')) return;
        clearTimeout(timer);
        resolve({ data, socket });
      });
      socket.on('error', reject);
      socket.on('close', () => {
        if (data && data.includes('\r\n\r\n')) return;
      });
    });
  }

  const accepted = await upgrade('https://allowed.example.test');
  assert.match(accepted.data, /^HTTP\/1\.1 101 Switching Protocols/m);
  accepted.socket.destroy();

  const rejected = await upgrade('https://denied.example.test');
  assert.match(rejected.data, /^HTTP\/1\.1 403 /m);
  rejected.socket.destroy();

  await provider.teardown();
  await new Promise((resolve) => server.close(resolve));
});

test('Redis cluster fanout reaches a remote namespace member exactly once', async () => {
  const common = {
    failFast: true,
    allowedOrigins: ['https://example.test'],
    roomManager: { skipClosedSockets: false },
    cluster: {
      enabled: true,
      required: true,
      prefix: 'fanout:',
      redis: {},
      readyTimeoutMs: 500,
      channelPerNamespace: true,
    },
    lifecycle: { autoAttachHttp: false, waitForDependencies: true, readyTimeoutMs: 500 },
    observability: { bootSummary: false },
    webrtc: { enabled: false },
  };

  const one = registerProvider({
    ...common,
    nodeId: 'node-one',
    cluster: {
      ...common.cluster,
      publisher: new FakeRedisClient(),
      subscriber: new FakeRedisClient(),
    },
  });
  const two = registerProvider({
    ...common,
    nodeId: 'node-two',
    cluster: {
      ...common.cluster,
      publisher: new FakeRedisClient(),
      subscriber: new FakeRedisClient(),
    },
  });
  const nsOne = one.app.resolve('ws').of('/chat');
  const nsTwo = two.app.resolve('ws').of('/chat');
  await Promise.all([one.provider.boot(), two.provider.boot()]);

  const received = [];
  const remoteSocket = { id: 'remote-1', rawSend(value) { received.push(value); } };
  nsTwo.rooms.join('general', remoteSocket);

  nsOne.rooms.broadcast('general', '["chat:message",{"ok":true}]');
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.deepEqual(received, ['["chat:message",{"ok":true}]']);

  await Promise.all([one.provider.teardown(), two.provider.teardown()]);
});