'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ProtocolRouteManager from '../../src/routes/ProtocolRouteManager.js';
import { FakeWsRuntime, FakeTcpEventRuntime, FakeUdpRuntime, TestContainer } from './helpers.js';

test('manager compiles, attaches, inventories and closes protocol routes', async () => {
  const manager = new ProtocolRouteManager({
    container: new TestContainer(),
    rootPath: process.cwd(),
    protocols: { http: false, ws: true, tcp: true, udp: true },
    files: {
      ws: { file: 'does-not-exist/ws.js', required: false },
      tcp: { file: 'does-not-exist/tcp.js', required: false },
      udp: { file: 'does-not-exist/udp.js', required: false },
    },
    ws: new FakeWsRuntime(),
    tcp: new FakeTcpEventRuntime(),
    udp: new FakeUdpRuntime(),
    freeze: true,
  });
  manager.ws.event('echo', async (request) => request.payload).name('ws.echo');
  manager.tcp.event('echo', async (request) => request.payload).name('tcp.echo');
  manager.udp.route('echo', async (request) => request.payload).name('udp.echo');
  await manager.boot();
  assert.equal(manager.health().ok, true);
  assert.equal(manager.list().length, 3);
  assert.equal(manager.fingerprint().length, 64);
  await manager.close();
  assert.equal(manager.health().live, false);
});
