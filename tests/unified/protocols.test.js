'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import https from 'node:https';
import tls from 'node:tls';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import Unified from '#rawnode-unified';
import { TcpClient, SecureTcpClient, ProtocolClassifier } from '#tcp';
import { RawNodeClient } from '#udp';
import { httpRequest, rawTcp } from './helpers.js';

const tlsKey = await readFile(new URL('./fixtures/key.pem', import.meta.url));
const tlsCert = await readFile(new URL('./fixtures/cert.pem', import.meta.url));

function httpsRequest(port, path = '/') {
  return new Promise((resolve, reject) => {
    const request = https.get({
      host: '127.0.0.1', port, path, rejectUnauthorized: false, agent: false,
      ALPNProtocols: ['http/1.1'],
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        statusCode: response.statusCode,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    request.once('error', reject);
  });
}

test('HTTP, RawNode TCP, and UDP/RUDP use the same numeric port without byte loss', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.type('text/plain').send('http-ok'));
  app.tcp.handle('echo', async (_socket, payload, ack) => { await ack?.(payload); });
  app.udp.on('ping', (_request, response) => response.send('pong', { pong: true }));
  const server = await app.start({ host: '127.0.0.1', port: 0 });
  const addresses = server.addresses();
  assert.equal(addresses.sameNumericPort, true);
  assert.equal(addresses.http.port, addresses.tcp.port);
  assert.equal(addresses.tcp.port, addresses.udp.port);

  const tcp = new TcpClient('127.0.0.1', addresses.tcp.port, { ackTimeoutMs: 5_000 });
  const udp = new RawNodeClient({ timeout: 5_000, reconnect: false });
  udp.on('error', () => {});
  try {
    const response = await httpRequest(addresses.http.port);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body, 'http-ok');

    await tcp.connectAsync();
    const large = 'x'.repeat(64 * 1024);
    assert.equal(await tcp.request('echo', large), large);

    udp.connect('127.0.0.1', addresses.udp.port);
    await once(udp, 'connect');
    assert.deepEqual(await udp.request('ping', { now: true }), { pong: true });
  } finally {
    await tcp.close();
    udp.disconnect();
    await app.close({ timeoutMs: 4_000 });
  }
});

test('bounded classifier recognizes an HTTP method split across TCP chunks', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => { res.set('Connection', 'close'); res.send('split-ok'); });
  await app.start({ host: '127.0.0.1', port: 0, protocols: { http: true, websocket: false, tcp: true, udp: false } });
  try {
    const bytes = await rawTcp(app.address().port, [
      ['G', 10],
      ['ET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n', 0],
    ]);
    const response = bytes.toString('utf8');
    assert.match(response, /200 OK/);
    assert.match(response, /split-ok/);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('WebSocket is attached through the single HTTP upgrade registry', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false }, websocket: { path: '/' } });
  const connection = once(app.ws, 'connection');
  await app.start({ host: '127.0.0.1', port: 0, protocols: { http: true, websocket: true, tcp: false, udp: false } });
  const socket = net.createConnection({ host: '127.0.0.1', port: app.address().port });
  const response = [];
  socket.on('data', (chunk) => response.push(chunk));
  socket.on('error', () => {});
  try {
    await once(socket, 'connect');
    const key = randomBytes(16).toString('base64');
    socket.write([
      'GET / HTTP/1.1',
      'Host: localhost',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Key: ${key}`,
      'Sec-WebSocket-Version: 13',
      '', '',
    ].join('\r\n'));
    await Promise.race([connection, new Promise((_, reject) => setTimeout(() => reject(new Error('WebSocket connection timeout')), 3_000))]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(Buffer.concat(response).toString('utf8'), /101 Switching Protocols/);
    assert.equal(app.unified.httpServer.activeUpgrades, 1);
  } finally {
    socket.destroy();
    await app.close({ timeoutMs: 2_000 });
  }
});

test('enterprise ambiguity policy rejects traffic without a positive protocol signature', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    classification: { maxBytes: 8, timeoutMs: 50, ambiguous: 'reject' },
  });
  try {
    await rawTcp(app.address().port, [Buffer.from('????????')], { resolveOnClose: true, timeoutMs: 2_000 }).catch(() => Buffer.alloc(0));
    const snapshot = app.unified.hybrid.classificationSnapshot();
    assert.ok(snapshot.rejected >= 1);
    assert.ok(snapshot.ambiguous >= 1);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('Unified TLS uses explicit ALPN for HTTPS and RawNode TCP on one listener', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => res.send('tls-http-ok'));
  app.tcp.handle('echo', async (_socket, payload, ack) => { await ack?.(payload); });
  await app.start({
    host: '127.0.0.1',
    port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    tls: {
      enabled: true,
      options: { key: tlsKey, cert: tlsCert, minVersion: 'TLSv1.2' },
      alpnProtocols: ['http/1.1', 'rawnode-tcp/1'],
      unknownAlpn: 'reject',
    },
  });
  const client = new SecureTcpClient('127.0.0.1', app.address().port, {
    ackTimeoutMs: 5_000,
    tls: { rejectUnauthorized: false, ALPNProtocols: ['rawnode-tcp/1'] },
  });
  try {
    const response = await httpsRequest(app.address().port);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body, 'tls-http-ok');
    await client.connectAsync();
    assert.deepEqual(await client.request('echo', { secure: true }), { secure: true });
    assert.equal(app.unified.hybrid.getCertificateInfo().fingerprint256.length > 0, true);
  } finally {
    await client.close();
    await app.close({ timeoutMs: 3_000 });
  }
});

test('custom protocol detector hooks are bounded and additive', () => {
  const classifier = new ProtocolClassifier({
    maxBytes: 32,
    detectors: [(bytes) => bytes.subarray(0, 5).toString('ascii') === 'X-RPC'
      ? { protocol: 'tcp', reason: 'custom-rpc-preface' }
      : null],
  });
  assert.deepEqual(classifier.classify(Buffer.from('X-RPC/1\n')), {
    status: 'identified',
    protocol: 'tcp',
    reason: 'custom-rpc-preface',
  });
});

test('bounded classifier recognizes an HTTP method delivered one byte at a time', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/', (_req, res) => { res.set('Connection', 'close'); res.send('one-byte-ok'); });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    classification: { maxBytes: 64, timeoutMs: 500, ambiguous: 'reject' },
  });
  try {
    const request = 'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n';
    const writes = Array.from(request, (character) => [character, 1]);
    const bytes = await rawTcp(app.address().port, writes, { timeoutMs: 3_000 });
    assert.match(bytes.toString('utf8'), /one-byte-ok/);
    assert.equal(app.unified.hybrid.classificationSnapshot().http >= 1, true);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('positive RawNode framing wins when a TCP payload resembles an HTTP request', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.tcp.handle('echo', async (_socket, payload, ack) => ack?.(payload));
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    classification: { ambiguous: 'reject' },
  });
  const client = new TcpClient('127.0.0.1', app.address().port, { ackTimeoutMs: 3_000 });
  try {
    await client.connectAsync();
    const payload = 'GET /looks-like-http HTTP/1.1\r\nHost: example\r\n\r\n';
    assert.equal(await client.request('echo', payload), payload);
    assert.equal(app.unified.hybrid.classificationSnapshot().tcp >= 1, true);
  } finally {
    await client.close();
    await app.close({ timeoutMs: 2_000 });
  }
});

test('classification timeout rejects a slowloris prefix without unbounded buffering', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    classification: { maxBytes: 64, timeoutMs: 40, ambiguous: 'reject' },
  });
  try {
    await rawTcp(app.address().port, [['G', 0]], {
      end: false,
      resolveOnClose: true,
      timeoutMs: 2_000,
    });
    const snapshot = app.unified.hybrid.classificationSnapshot();
    assert.equal(snapshot.timeouts >= 1, true);
    assert.equal(snapshot.ambiguous >= 1, true);
    assert.equal(snapshot.maxProbeBytes <= 64, true);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('HTTP keep-alive pipelining survives the classifier handoff', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  app.get('/one', (_req, res) => res.send('first'));
  app.get('/two', (_req, res) => res.send('second'));
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
  });
  try {
    const request = [
      'GET /one HTTP/1.1\r\nHost: localhost\r\nConnection: keep-alive\r\n\r\n',
      'GET /two HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
    ].join('');
    const bytes = await rawTcp(app.address().port, [request], { timeoutMs: 3_000 });
    const response = bytes.toString('utf8');
    assert.equal((response.match(/HTTP\/1\.1 200 OK/g) || []).length, 2);
    assert.match(response, /first/);
    assert.match(response, /second/);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('unmatched WebSocket upgrades are rejected by the authoritative registry', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false }, websocket: { path: '/socket' } });
  let connected = 0;
  app.ws.on('connection', () => { connected++; });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: true, tcp: false, udp: false },
  });
  try {
    const key = randomBytes(16).toString('base64');
    const bytes = await rawTcp(app.address().port, [[[
      'GET /not-a-websocket-endpoint HTTP/1.1',
      'Host: localhost',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Key: ${key}`,
      'Sec-WebSocket-Version: 13',
      '', '',
    ].join('\r\n'), 0]], { resolveOnClose: true, timeoutMs: 2_000 });
    assert.equal(bytes.length, 0);
    assert.equal(connected, 0);
    assert.equal(app.unified.httpServer.activeUpgrades, 0);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});

test('Proxy Protocol is accepted only from configured trusted senders', async () => {
  const trusted = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  trusted.get('/', (_req, res) => { res.set('Connection', 'close'); res.send('proxy-ok'); });
  await trusted.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: false },
    proxyProtocol: { enabled: true, required: true, trusted: 'loopback' },
  });
  try {
    const port = trusted.address().port;
    const bytes = await rawTcp(port, [[
      `PROXY TCP4 203.0.113.9 127.0.0.1 50123 ${port}\r\nGET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`,
      0,
    ]]);
    assert.match(bytes.toString('utf8'), /proxy-ok/);
    assert.equal(trusted.unified.hybrid.classificationSnapshot().proxyAccepted >= 1, true);
  } finally { await trusted.close({ timeoutMs: 2_000 }); }

  const untrusted = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  await untrusted.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: false, udp: false },
    proxyProtocol: { enabled: true, required: true, trusted: '192.0.2.0/24' },
  });
  try {
    await rawTcp(untrusted.address().port, ['GET / HTTP/1.1\r\nHost: localhost\r\n\r\n'], {
      resolveOnClose: true,
      timeoutMs: 2_000,
    }).catch(() => Buffer.alloc(0));
    assert.equal(untrusted.unified.hybrid.classificationSnapshot().proxyRejected >= 1, true);
  } finally { await untrusted.close({ timeoutMs: 2_000 }); }
});

test('unknown negotiated ALPN is rejected in secure enterprise mode', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    tls: {
      enabled: true,
      options: { key: tlsKey, cert: tlsCert, minVersion: 'TLSv1.2' },
      alpnProtocols: ['http/1.1', 'rawnode-tcp/1', 'unsupported/1'],
      unknownAlpn: 'reject',
    },
  });
  const client = tls.connect({
    host: '127.0.0.1',
    port: app.address().port,
    rejectUnauthorized: false,
    ALPNProtocols: ['unsupported/1'],
  });
  client.on('error', () => {});
  try {
    await once(client, 'secureConnect');
    assert.equal(client.alpnProtocol, 'unsupported/1');
    await Promise.race([
      once(client, 'close'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('unknown ALPN was not rejected')), 2_000)),
    ]);
    const snapshot = app.unified.hybrid.classificationSnapshot();
    assert.equal(snapshot.rejected >= 1, true);
    assert.equal(snapshot.last.reason, 'TLS_ALPN_UNSUPPORTED');
  } finally {
    client.destroy();
    await app.close({ timeoutMs: 2_000 });
  }
});

test('cleartext HTTP/2 preface is explicitly rejected when HTTP/2 is disabled', async () => {
  const app = Unified({ profile: 'enterprise', tcp: { clusterBroadcast: false } });
  let code = null;
  app.unified.on('protocolError', (error) => { code ||= error?.code || null; });
  await app.start({
    host: '127.0.0.1', port: 0,
    protocols: { http: true, websocket: false, tcp: true, udp: false },
    http2: { enabled: false },
  });
  try {
    await rawTcp(app.address().port, ['PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'], {
      resolveOnClose: true,
      timeoutMs: 2_000,
    }).catch(() => Buffer.alloc(0));
    assert.equal(code, 'TCP_PROTOCOL_DISABLED');
    assert.equal(app.unified.hybrid.classificationSnapshot().rejected >= 1, true);
  } finally { await app.close({ timeoutMs: 2_000 }); }
});
