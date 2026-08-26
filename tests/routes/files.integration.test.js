'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ProtocolRouteManager from '../../src/routes/ProtocolRouteManager.js';
import { FakeWsRuntime, FakeTcpEventRuntime, FakeTcpRpcRuntime, FakeUdpRuntime, TestContainer } from './helpers.js';

test('application route files load deterministically through the protocol facades', async () => {
  const manager = new ProtocolRouteManager({
    rootPath: process.cwd(),
    container: new TestContainer(),
    protocols: { http: false, ws: true, tcp: true, udp: true },
    files: {
      ws: { file: 'routes/ws.js', required: true },
      tcp: { file: 'routes/tcp.js', required: true },
      udp: { file: 'routes/udp.js', required: true },
    },
    ws: new FakeWsRuntime(),
    tcp: { events: new FakeTcpEventRuntime(), rpc: new FakeTcpRpcRuntime() },
    udp: new FakeUdpRuntime(),
    freeze: true,
    failFast: true,
  });
  await manager.boot();
  assert.equal(manager.health().ok, true);
  assert.equal(manager.list().length, 8);
  assert.equal(manager.fingerprint().length, 64);
  await manager.close();
});
