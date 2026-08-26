'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import HybridServer from '../core/HybridServer.js';
import { ProxyProtocolParser } from '../core/ProxyProtocolParser.js';
import { MessageParser } from '../client/framer.js';

function waitFor(predicate, timeoutMs = 2_000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const poll = () => {
      const value = predicate();
      if (value) return resolve(value);
      if (Date.now() - started >= timeoutMs) return reject(new Error('Timed out waiting for condition'));
      setTimeout(poll, 5);
    };
    poll();
  });
}

test('legacy MessageParser remains compatible while bounding fragmented and sticky input', () => {
  const received = [];
  const parser = new MessageParser((payload) => received.push(JSON.parse(payload.toString('utf8'))), {
    maxMessageSize: 64,
    maxBufferedBytes: 128,
  });
  const first = MessageParser.pack({ id: 1 });
  const second = MessageParser.pack({ id: 2 });
  parser.parse(first.subarray(0, 2));
  parser.parse(Buffer.concat([first.subarray(2), second]));
  assert.deepEqual(received, [{ id: 1 }, { id: 2 }]);
  assert.equal(parser.snapshot().bufferedBytes, 0);
  assert.throws(() => MessageParser.pack('x'.repeat(100), { maxMessageSize: 16 }), (error) => error.code === 'TCP_LEGACY_MESSAGE_TOO_LARGE');
});

test('ProxyProtocolParser validates fragmented v1 and binary v2 TCP identities', () => {
  const parser = new ProxyProtocolParser();
  assert.equal(parser.parse(Buffer.from('PRO')).status, 'need-more');

  const v1 = Buffer.from('PROXY TCP4 192.0.2.10 198.51.100.7 12345 443\r\npayload');
  const parsedV1 = parser.parse(v1);
  assert.equal(parsedV1.status, 'ok');
  assert.equal(parsedV1.proxy.sourceAddress, '192.0.2.10');
  assert.equal(parsedV1.proxy.sourcePort, 12345);
  assert.equal(parsedV1.rest.toString(), 'payload');

  const payload = Buffer.from('data');
  const v2 = Buffer.alloc(16 + 12 + payload.length);
  Buffer.from([0x0d, 0x0a, 0x0d, 0x0a, 0x00, 0x0d, 0x0a, 0x51, 0x55, 0x49, 0x54, 0x0a]).copy(v2, 0);
  v2[12] = 0x21;
  v2[13] = 0x11;
  v2.writeUInt16BE(12, 14);
  Buffer.from([192, 0, 2, 1, 198, 51, 100, 2]).copy(v2, 16);
  v2.writeUInt16BE(32123, 24);
  v2.writeUInt16BE(8443, 26);
  payload.copy(v2, 28);
  const parsedV2 = parser.parse(v2);
  assert.equal(parsedV2.status, 'ok');
  assert.equal(parsedV2.proxy.version, 2);
  assert.equal(parsedV2.proxy.protocol, 'TCP4');
  assert.equal(parsedV2.proxy.sourceAddress, '192.0.2.1');
  assert.equal(parsedV2.rest.toString(), 'data');

  assert.equal(parser.parse(Buffer.from('PROXY TCP4 invalid 127.0.0.1 1 2\r\n')).reason, 'PROXY_ADDRESS_INVALID');
});

test('HybridServer applies required PROXY identity before connection admission and preserves payload', async () => {
  let accepted = null;
  const skin = {
    async onConnection(_socket, _server, context) { accepted = { context, chunks: [] }; },
    onData(_socket, chunk) { accepted.chunks.push(Buffer.from(chunk)); },
    onDisconnect() {},
    pressure() { return { saturated: false }; },
    async close() {},
  };
  const server = new HybridServer(skin, null, null, {
    profile: 'enterprise',
    host: '127.0.0.1',
    port: 0,
    proxyProtocol: { required: true, trusted: 'loopback' },
    // This fixture intentionally sends legacy raw bytes with no RawNode frame preface.
    // Opt into the compatibility fallback so the test remains about Proxy identity.
    classification: { ambiguous: 'tcp' },
    disambiguationTimeoutMs: 1_000,
  });
  await server.listenAsync(0, '127.0.0.1');
  const socket = net.createConnection(server.address().port, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    socket.write('PROXY TCP4 203.0.113.9 127.0.0.1 50123 9000\r\nhello');
    await waitFor(() => accepted?.chunks.length);
    assert.equal(accepted.context.ip, '203.0.113.9');
    assert.equal(accepted.context.remotePort, 50123);
    assert.equal(Buffer.concat(accepted.chunks).toString(), 'hello');
  } finally {
    socket.destroy();
    await server.close({ graceful: false });
  }
});
