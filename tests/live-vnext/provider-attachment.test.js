'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import LiveServiceProvider from '../../src/live/src/LiveServiceProvider.js';
import FoundationLiveServiceProvider from '../../src/foundation/providers/LiveServiceProvider.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';

class Counter extends LiveComponent {
  static actions = ['increment'];
  async mount(props = {}) { await super.mount({ count: 0, ...props }); }
  increment(by = 1) { this.state.count += Number(by) || 1; }
  async renderInner() { return `<button rn-click="increment">${this.state.count}</button>`; }
}

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.id = 'serve-socket';
    this.sent = [];
    this.rooms = new Set();
  }
  rawSend(packet) { this.sent.push(JSON.parse(packet)); return true; }
  join(room) { this.rooms.add(String(room)); return true; }
  leave(room) { this.rooms.delete(String(room)); return true; }
}

function componentWire(html) {
  const decode = (value) => value.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return {
    data: JSON.parse(decode(html.match(/raw-data="([^"]+)"/)[1])),
    checksum: html.match(/raw-checksum="([^"]+)"/)[1],
    snapshot: JSON.parse(decode(html.match(/raw-snapshot="([^"]+)"/)[1])),
    signature: html.match(/raw-signature="([^"]+)"/)[1],
  };
}

function createApplication() {
  const factories = new Map();
  const instances = new Map();
  const manager = new EventEmitter();
  manager._engine = null;
  manager.peekEngine = () => manager._engine;
  instances.set('ws.manager', manager);
  instances.set('ws.runtime', manager);

  const config = {
    get(key) {
      if (key === 'live') {
        return {
          enabled: true,
          secret: 'provider-attachment-test-secret',
          components: { autoRegister: false },
          transports: { ws: true, tcp: false },
          rooms: { defaultAllow: true },
          actions: { explicit: true },
          pages: { client: { wsPath: '/' } },
          cluster: { enabled: false },
        };
      }
      if (key === 'app.env') return 'test';
      if (key === 'ws.path') return '/';
      return undefined;
    },
  };

  const app = {
    rootPath: process.cwd(),
    container: {
      has(key) { return factories.has(key) || instances.has(key) || key === 'config' || key === 'logger'; },
    },
    singleton(key, factory) { factories.set(key, factory); return this; },
    tag() { return this; },
    resolve(key) {
      if (key === 'config') return config;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      if (instances.has(key)) return instances.get(key);
      const factory = factories.get(key);
      if (!factory) return null;
      const value = factory();
      instances.set(key, value);
      return value;
    },
  };

  return { app, manager };
}

test('Foundation provider entrypoint resolves the canonical Live implementation', () => {
  assert.equal(FoundationLiveServiceProvider, LiveServiceProvider);
});

function serveEmbargoContext() {
  return {
    console: true,
    command: 'serve',
    profile: 'full',
    processMode: 'long-running',
    startTransports: false,
    startBackground: false,
    invocation: {
      kind: 'console',
      command: 'serve',
      profile: 'full',
      processMode: 'long-running',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      metadata: { applicationBootEmbargo: true, transportEmbargo: true },
    },
  };
}

test('serve boot embargo attaches Live when WebSocket manager creates the engine later', async () => {
  const { app, manager } = createApplication();
  const provider = new LiveServiceProvider(app);
  provider.register();

  await provider.boot(serveEmbargoContext());

  const router = app.resolve('live.router');
  assert.equal(router.snapshot().attachments.length, 0);
  assert.equal(manager.listenerCount('created'), 1);

  const endpoint = new EventEmitter();
  endpoint.to = () => ({ emit() { return true; } });
  manager._engine = endpoint;
  manager.emit('created', endpoint);

  assert.deepEqual(router.snapshot().attachments.map((entry) => entry.transport), ['ws']);
  assert.equal(endpoint.listenerCount('connection'), 1);

  const runtime = app.resolve('live');
  runtime.register('counter', Counter);
  const html = await runtime.renderComponent('counter', { count: 2 }, { cid: 'serve-counter' });
  const wire = componentWire(html);
  const socket = new FakeSocket();

  endpoint.emit('connection', socket);
  assert.ok(socket.listenerCount('live_action') > 0);

  socket.emit('live:hello', { supportedVersions: [3, 2, 1], capabilities: ['delivery-states'] });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(socket.sent.some(([event]) => event === 'live:hello_ack'));

  socket.emit('live_action', {
    ...wire,
    protocol: 3,
    protocolVersion: 3,
    name: 'counter',
    componentName: 'counter',
    cid: 'serve-counter',
    componentId: 'serve-counter',
    operationId: 'op-serve-counter-0001',
    actionId: 'op-serve-counter-0001',
    action: 'increment',
    params: [3],
    renderId: 'render-serve-counter-0001',
    baseRevision: wire.snapshot.rev,
  });
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));

  const actionEvents = socket.sent.filter(([event]) => event === 'ack' || event === 'live_response');
  assert.ok(actionEvents.some(([event, payload]) => event === 'ack' && payload.status === 'queued'));
  assert.ok(actionEvents.some(([event, payload]) => event === 'ack' && payload.status === 'accepted'));
  assert.equal(actionEvents.find(([event]) => event === 'live_response')?.[1]?.data?.count, 5);

  await provider.teardown();
  assert.equal(manager.listenerCount('created'), 0);
  assert.equal(endpoint.listenerCount('connection'), 0);
});

test('finite console commands do not install deferred transport observers', async () => {
  const { app, manager } = createApplication();
  const provider = new LiveServiceProvider(app);
  provider.register();

  await provider.boot({
    console: true,
    command: 'live:doctor',
    profile: 'application',
    processMode: 'finite',
    startTransports: false,
    startBackground: false,
    invocation: {
      kind: 'console',
      command: 'live:doctor',
      processMode: 'finite',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      metadata: { selective: true },
    },
  });

  assert.equal(manager.listenerCount('created'), 0);
  assert.equal(provider._attachedTransports.size, 0);
  await provider.teardown();
});

test('serve boot attaches an engine created earlier by background lifecycle work', async () => {
  const { app, manager } = createApplication();
  const endpoint = new EventEmitter();
  endpoint.to = () => ({ emit() { return true; } });
  manager._engine = endpoint;

  const provider = new LiveServiceProvider(app);
  provider.register();
  await provider.boot(serveEmbargoContext());

  const router = app.resolve('live.router');
  assert.deepEqual(router.snapshot().attachments.map((entry) => entry.transport), ['ws']);
  assert.equal(endpoint.listenerCount('connection'), 1);
  assert.equal(manager.listenerCount('created'), 1);

  await provider.teardown();
  assert.equal(endpoint.listenerCount('connection'), 0);
  assert.equal(manager.listenerCount('created'), 0);
});
