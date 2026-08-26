'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import net from 'node:net';
import { EventEmitter, once } from 'node:events';
import Unified from '#rawnode-unified';
import { App as UdpApp } from '#udp';
import { httpRequest, listenServer, closeNodeServer } from './helpers.js';

test('port 0 retries transactionally when the selected UDP port collides', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.send('retry-ok'));
  const listen = app.udp.listen.bind(app.udp);
  let calls = 0;
  app.udp.listen = (...args) => {
    if (++calls === 1) {
      const error = Object.assign(new Error('synthetic UDP collision'), { code: 'EADDRINUSE' });
      return Promise.reject(error);
    }
    return listen(...args);
  };
  try {
    const server = await app.start({ host: '127.0.0.1', port: 0, startup: { maxPortAttempts: 3 } });
    assert.equal(calls, 2);
    assert.equal(server.addresses().sameNumericPort, true);
    assert.equal((await httpRequest(server.address().port)).body, 'retry-ok');
    assert.equal(server.metricsSnapshot().rollbacks, 1);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('fixed-port UDP bind failure rolls back the TCP listener', async () => {
  const blocker = dgram.createSocket('udp4');
  blocker.bind(0, '127.0.0.1');
  await once(blocker, 'listening');
  const port = blocker.address().port;
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  try {
    await assert.rejects(() => app.start({ host: '127.0.0.1', port }), /startup failed|address already in use/i);
    await assert.rejects(() => app.ready(), /not been started|startup|failed/i);
    const probe = net.createServer();
    await listenServer(probe, port);
    await closeNodeServer(probe);
    assert.equal(app.health().state, 'failed');
  } finally {
    blocker.close();
    await app.close({ timeoutMs: 1_000 });
  }
});

test('UDP-only deployment binds one dgram endpoint without a TCP listener', async () => {
  const app = Unified();
  await app.start({ host: '127.0.0.1', port: 0, protocols: { http: false, websocket: false, tcp: false, udp: true } });
  try {
    const addresses = app.addresses();
    assert.equal(addresses.tcp, null);
    assert.ok(addresses.udp.port > 0);
    assert.equal(app.health().ready, true);
  } finally { await app.close({ timeoutMs: 1_000 }); }
});

test('health, metrics, diagnostics, and custom signal management share one lifecycle', async () => {
  const app = Unified({ observability: { enabled: true }, tcp: { clusterBroadcast: false } });
  await app.start({ host: '127.0.0.1', port: 0 });
  const health = app.health();
  assert.equal(health.ready, true);
  assert.equal(health.addresses.sameNumericPort, true);
  assert.equal(typeof app.metrics('prometheus'), 'string');
  assert.ok(Array.isArray(app.diagnostics().history));

  const target = new EventEmitter();
  const signals = app.manageSignals({ target, signals: ['STOP'], timeoutMs: 2_000 });
  target.emit('STOP');
  await signals.handle('STOP');
  assert.equal(app.health().state, 'closed');
  assert.equal(signals.installed, false);
});

test('optional UDP startup failure produces a ready but degraded HTTP service', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.send('degraded-ok'));
  app.udp.listen = async () => { throw Object.assign(new Error('synthetic optional UDP failure'), { code: 'EADDRINUSE' }); };
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: true },
    startup: { optionalProtocols: ['udp'] },
  });
  try {
    const health = app.health();
    assert.equal(health.ready, true);
    assert.equal(health.degraded, true);
    assert.equal(health.protocols.udp.enabled, true);
    assert.equal(health.protocols.udp.active, false);
    assert.equal(health.protocols.udp.required, false);
    assert.equal(health.protocols.udp.failure.phase, 'udp-bind');
    assert.equal(app.addresses().udp, null);
    assert.equal((await httpRequest(app.address().port)).body, 'degraded-ok');
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('optional WebSocket attachment failure keeps required HTTP and UDP ready', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.send('optional-ws-ok'));
  app.ws.attachUpgradeRegistry = () => { throw new Error('synthetic optional WebSocket attach failure'); };
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: true, tcp: false, udp: true },
    startup: { optionalProtocols: ['websocket'] },
  });
  try {
    const health = app.health();
    assert.equal(health.ready, true);
    assert.equal(health.degraded, true);
    assert.equal(health.protocols.http.active, true);
    assert.equal(health.protocols.websocket.active, false);
    assert.equal(health.protocols.udp.active, true);
    assert.equal(app.addresses().sameNumericPort, true);
    assert.equal((await httpRequest(app.address().port)).body, 'optional-ws-ok');
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('required WebSocket attachment failure rolls back both bound sockets', async () => {
  const reservation = net.createServer();
  await listenServer(reservation, 0);
  const port = reservation.address().port;
  await closeNodeServer(reservation);

  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.ws.attachUpgradeRegistry = () => { throw new Error('synthetic required WebSocket attach failure'); };
  try {
    await assert.rejects(() => app.start({
      host: '127.0.0.1',
      port,
      protocols: { http: true, websocket: true, tcp: false, udp: true },
    }), /websocket|startup failed/i);

    const tcpProbe = net.createServer();
    await listenServer(tcpProbe, port);
    await closeNodeServer(tcpProbe);

    const udpProbe = dgram.createSocket('udp4');
    udpProbe.bind(port, '127.0.0.1');
    await once(udpProbe, 'listening');
    udpProbe.close();
    assert.equal(app.health().state, 'failed');
  } finally { await app.close({ timeoutMs: 1_000 }); }
});

test('externally injected UDP runtime is unbound but remains reusable by default', async () => {
  const udp = new UdpApp({ startPaused: true });
  const app = Unified({ udpApp: udp, profile: 'enterprise', tcp: { clusterBroadcast: false } });
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: true },
  });
  const boundPort = app.addresses().udp.port;
  await app.close({ timeoutMs: 2_000 });
  assert.equal(udp.health().state, 'idle');
  assert.equal(udp.address(), null);
  const rebound = await udp.listen(0, '127.0.0.1');
  assert.ok(rebound.port > 0);
  assert.notEqual(rebound.port, boundPort);
  await udp.close({ timeoutMs: 1_000 });
});

test('a rolled-back owned runtime can restart after the startup fault is removed', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  const attach = app.ws.attachUpgradeRegistry.bind(app.ws);
  app.ws.attachUpgradeRegistry = () => { throw new Error('one-shot WebSocket fault'); };
  await assert.rejects(() => app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: true, tcp: false, udp: true },
  }), /websocket|startup failed/i);
  app.ws.attachUpgradeRegistry = attach;
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: true, tcp: false, udp: true },
  });
  try {
    assert.equal(app.health().ready, true);
    assert.equal(app.addresses().sameNumericPort, true);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});
