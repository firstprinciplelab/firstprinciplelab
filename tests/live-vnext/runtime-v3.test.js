'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import LiveServiceProvider from '../../src/live/src/LiveServiceProvider.js';

class FakeConnection {
  constructor(id, userId = null, protocolVersion = 3) {
    this._id = id;
    this.userId = userId;
    this.sent = [];
    this.rooms = new Set();
    this.transport = 'test';
    this.meta = { protocolVersion, capabilities: new Set() };
    this.clientSequence = 0;
    this.serverSequence = 0;
  }
  send(event, data) { this.serverSequence++; this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(room); }
  leave(room) { this.rooms.delete(room); }
  id() { return this._id; }
}

class Counter extends LiveComponent {
  static actions = ['increment'];
  async mount(props = {}) { await super.mount({ count: 0, ...props }); }
  increment(by = 1) { this.state.count += by; }
  async renderInner() { return `<button rn-click="increment">${this.state.count}</button>`; }
}

function app() {
  return {
    resolve(key) {
      if (key === 'config') return { get(name) { return name === 'live' ? { secret: 'test-secret', actions: { explicit: true } } : undefined; } };
      if (key === 'view') return null;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      return null;
    },
  };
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

test('v3 emits queued and accepted ACKs, commits a canonical result, and replays duplicates', async () => {
  const runtime = new LiveRuntime(app(), {
    secret: 'test-secret',
    identityResolver: ({ connection }) => ({ userId: connection?.userId || null }),
  });
  runtime.register('counter', Counter);
  const html = await runtime.renderComponent('counter', { count: 1 }, { cid: 'c1' });
  const wire = componentWire(html);
  const connection = new FakeConnection('conn-1', 'user-1', 3);
  await runtime.handleHello(connection, { supportedVersions: [3, 2, 1], capabilities: ['delivery-states', 'resume'] });
  connection.sent.length = 0;

  const payload = {
    ...wire,
    name: 'counter',
    cid: 'c1',
    operationId: 'op-user-1-counter-0001',
    actionId: 'op-user-1-counter-0001',
    action: 'increment',
    params: [2],
    renderId: 'r1',
    baseRevision: wire.snapshot.rev,
  };
  assert.equal(await runtime.handleLiveAction(connection, payload), true);
  assert.deepEqual(connection.sent.slice(0, 2).map(([, data]) => data.status), ['queued', 'accepted']);
  const response = connection.sent.find(([event]) => event === 'live_response')[1];
  assert.equal(response.data.count, 3);
  assert.equal(runtime.operationLedger.get(payload.operationId).state, 'acknowledged');

  connection.sent.length = 0;
  assert.equal(await runtime.handleLiveAction(connection, payload), true);
  assert.equal(connection.sent[0][1].duplicate, true);
  assert.equal(connection.sent.find(([event]) => event === 'live_response')[1].data.count, 3);
  await runtime.close();
});

test('operation status is identity scoped', async () => {
  const runtime = new LiveRuntime(app(), {
    secret: 'test-secret',
    identityResolver: ({ connection }) => ({ userId: connection?.userId || null }),
  });
  runtime.register('counter', Counter);
  const html = await runtime.renderComponent('counter', {}, { cid: 'c1' });
  const wire = componentWire(html);
  const owner = new FakeConnection('conn-owner', 'owner', 3);
  await runtime.handleLiveAction(owner, {
    ...wire,
    name: 'counter', cid: 'c1', action: 'increment', params: [1],
    operationId: 'op-owner-counter-0001', renderId: 'r-owner', baseRevision: wire.snapshot.rev,
  });

  const attacker = new FakeConnection('conn-attacker', 'attacker', 3);
  await runtime.handleActionStatus(attacker, { operationId: 'op-owner-counter-0001', includeResult: true });
  const status = attacker.sent.at(-1)[1];
  assert.equal(status.found, false);
  assert.equal(status.operation, null);
  await runtime.close();
});

test('default identity resolution ignores client-supplied RawSocket auth objects', async () => {
  const runtime = new LiveRuntime(app(), { secret: 'test-secret' });
  const untrusted = new FakeConnection('untrusted-identity');
  untrusted.socket = {
    auth: {
      user: { id: 'client-forged-user' },
      tenant: { id: 'client-forged-tenant' },
    },
  };
  const ignored = await runtime._resolveIdentity(untrusted, {});
  assert.equal(ignored.userHash, null);
  assert.equal(ignored.tenantId, null);

  const trusted = new FakeConnection('trusted-identity');
  trusted.socket = {
    user: { id: 'server-user' },
    tenant: { id: 'server-tenant' },
    auth: { user: { id: 'ignored-user' }, tenant: { id: 'ignored-tenant' } },
  };
  const accepted = await runtime._resolveIdentity(trusted, {});
  assert.equal(accepted.tenantId, 'server-tenant');
  assert.notEqual(accepted.userHash, null);
  await runtime.close();
});

test('protocol v2 preserves the legacy acknowledgement and response shape', async () => {
  const runtime = new LiveRuntime(app(), {
    secret: 'test-secret',
    identityResolver: ({ connection }) => ({ userId: connection?.userId || null }),
  });
  runtime.register('counter', Counter);
  const html = await runtime.renderComponent('counter', { count: 4 }, { cid: 'legacy-c1' });
  const wire = componentWire(html);
  const connection = new FakeConnection('legacy-conn', 'legacy-user', 2);

  const payload = {
    ...wire,
    name: 'counter',
    cid: 'legacy-c1',
    action: 'increment',
    params: [1],
    renderId: 'legacy-render-1',
    baseRevision: wire.snapshot.rev,
  };

  assert.equal(await runtime.handleLiveAction(connection, payload), true);
  const ack = connection.sent.find(([event]) => event === 'ack')[1];
  assert.deepEqual(ack, { renderId: 'legacy-render-1', status: 'accepted' });
  const response = connection.sent.find(([event]) => event === 'live_response')[1];
  assert.equal(response.data.count, 5);
  assert.equal('protocolVersion' in response, false);
  assert.equal('operationId' in response, false);
  assert.equal('deliveryState' in response, false);

  connection.sent.length = 0;
  assert.equal(await runtime.handleLiveAction(connection, payload), true);
  assert.deepEqual(connection.sent[0], ['ack', { renderId: 'legacy-render-1', duplicate: true }]);
  const duplicate = connection.sent.find(([event]) => event === 'live_response')[1];
  assert.equal(duplicate.data.count, 5);
  assert.equal('duplicate' in duplicate, false);
  await runtime.close();
});

test('canonical LiveServiceProvider preserves Live Pages lifecycle behavior while wiring v3 delivery services', async () => {
  const factories = new Map();
  const instances = new Map();
  const tags = new Map();
  const config = {
    get(key) {
      if (key === 'live') {
        return {
          secret: 'provider-test-secret',
          trace: false,
          pages: { client: {} },
          components: { autoRegister: false },
          transports: { ws: false, tcp: false },
        };
      }
      if (key === 'ws.path') return '/realtime';
      if (key === 'app.env') return 'test';
      return undefined;
    },
  };
  const app = {
    rootPath: process.cwd(),
    container: {
      has(key) {
        return factories.has(key) || instances.has(key) || key === 'config' || key === 'logger';
      },
    },
    singleton(key, factory) { factories.set(key, factory); return this; },
    tag(key, tag) {
      const entries = tags.get(tag) || new Set();
      entries.add(key);
      tags.set(tag, entries);
      return this;
    },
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

  const provider = new LiveServiceProvider(app);
  provider.register();

  for (const binding of ['live.operations', 'live.scheduler', 'live.resume', 'live.cluster', 'live.pages', 'live.props', 'live.treeRegistry']) {
    assert.equal(factories.has(binding), true, `missing provider binding ${binding}`);
  }
  assert.equal(tags.get('console.command').has('command.live.doctor'), true);
  assert.equal(typeof app.livePages, 'function');
  assert.equal(typeof app.livePage, 'function');
  assert.equal(typeof app.liveComponent, 'function');

  const liveConfig = app.resolve('live.config');
  assert.equal(liveConfig.pages.client.wsPath, '/realtime');

  const runtime = app.resolve('live');
  assert.equal(runtime.provider, provider);
  assert.equal(runtime.operationLedger, app.resolve('live.operations'));
  assert.equal(runtime.scheduler, app.resolve('live.scheduler'));
  assert.equal(runtime.resumeRegistry, app.resolve('live.resume'));
  assert.equal(runtime.propsResolver, app.resolve('live.props'));
  assert.equal(runtime.treeRegistry, app.resolve('live.treeRegistry'));
  assert.equal(typeof runtime.onNavigate, 'function');

  await provider.teardown();
  assert.equal(runtime.health().closed, true);
});

