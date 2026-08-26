'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { TcpManager } from '../integrations/TcpManager.js';
import { TcpServiceProvider } from '../integrations/TcpServiceProvider.js';
import { TcpEventsCommand, MakeTcpControllerCommand, MakeTcpPolicyCommand } from '../console/commands.js';

const fixture = (name) => path.resolve('tests/fixtures', name);

test('TcpManager loads TLS file material asynchronously and owns named secure server/client resources', async () => {
  const manager = new TcpManager({
    default: 'secure',
    connections: {
      secure: {
        profile: 'enterprise',
        type: 'secure',
        host: '127.0.0.1',
        port: 0,
        tls: { key: fixture('key.pem'), cert: fixture('cert.pem') },
        client: { type: 'secure', tls: { rejectUnauthorized: false } },
      },
    },
  });
  manager.skin('secure').handle('echo', async (_socket, value, ack) => ack?.(value));
  try {
    const prepared = await manager.prepare('secure');
    assert.ok(Buffer.isBuffer(prepared.tls.key));
    assert.ok(Buffer.isBuffer(prepared.tls.cert));
    const server = await manager.listen('secure');
    manager.config.connections.secure.port = server.address().port;
    manager._prepared.delete('secure');
    await manager.prepare('secure');
    const client = await manager.connect('secure');
    assert.equal(await client.request('echo', 'secure-manager'), 'secure-manager');
    assert.deepEqual(manager.names(), ['secure']);
    assert.equal(manager.snapshot().servers.secure.state, 'listening');
  } finally {
    await manager.close();
  }
});

test('TcpManager supports dynamic connections without self-referential configuration', async () => {
  const manager = new TcpManager({ profile: 'compat', host: '127.0.0.1', port: 0 });
  manager.addConnection('secondary', { profile: 'compat', host: '127.0.0.1', port: 0 });
  assert.deepEqual(manager.names().sort(), ['default', 'secondary']);
  assert.notEqual(manager.config.connections.default, manager.config);
  assert.equal(await manager.removeConnection('secondary', { close: false }), false);
  assert.deepEqual(manager.names(), ['default']);
  await manager.close();
});

class FakeApp {
  constructor(config) {
    this.container = this;
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
    this.events = new EventEmitter();
    this.dispatched = [];
    this.events.dispatch = (name, ...args) => { this.dispatched.push([name, ...args]); this.events.emit(name, ...args); };
    this.instances.set('config', { get: (key) => key === 'tcp' ? config : key === 'tcp.autoStart' ? config.autoStart : key === 'tcp.default' ? config.default : undefined });
    this.instances.set('events', this.events);
    this.instances.set('logger', { debug() {}, info() {}, warn() {}, error() {} });
  }
  singleton(key, factory) { this.factories.set(key, factory); }
  resolve(key) { if (this.instances.has(key)) return this.instances.get(key); const factory = this.factories.get(key); if (!factory) return undefined; const value = factory(); this.instances.set(key, value); return value; }
  tag(key, tag) { const list = this.tags.get(tag) || []; list.push(key); this.tags.set(tag, list); }
}

test('TcpServiceProvider registers fluent bindings, tagged commands, and lifecycle event bridging', async () => {
  const app = new FakeApp({ default: 'default', autoStart: false, connections: { default: { profile: 'compat', host: '127.0.0.1', port: 0 } } });
  const provider = new TcpServiceProvider(app);
  provider.register();
  await provider.boot();
  const manager = app.resolve('tcp.manager');
  const server = manager.server('default');
  server.emit('listening', { port: 7070 });
  assert.equal(typeof app.tcp, 'function');
  assert.equal(typeof app.tcpServer, 'function');
  assert.equal(typeof app.tcpClient, 'function');
  assert.ok((app.tags.get('console.command') || []).length >= 10);
  assert.ok(app.dispatched.some(([name]) => name === 'tcp:server:listening'));
  await provider.teardown();
});

test('TCP console commands expose events and generate controller/policy scaffolding', async () => {
  const manager = new TcpManager({ default: 'default', connections: { default: { profile: 'compat', host: '127.0.0.1', port: 0 } } });
  manager.skin().handle('users:find', () => {}, { schema: { id: 'string' }, policy: () => true, middleware: [() => {}] });
  const app = { resolve: (key) => key === 'tcp.manager' ? manager : undefined };
  const events = await new TcpEventsCommand(app).handle();
  assert.equal(events.registered[0].event, 'users:find');
  assert.equal(events.registered[0].schema, true);
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'rawnode-tcp-command-'));
  const controller = await new MakeTcpControllerCommand(app).handle({ name: 'UsersController' }, { cwd });
  const policy = await new MakeTcpPolicyCommand(app).handle({ name: 'UsersPolicy' }, { cwd });
  assert.match(await readFile(controller.created, 'utf8'), /class UsersController/);
  assert.match(await readFile(policy.created, 'utf8'), /class UsersPolicy/);
  await manager.close();
});
