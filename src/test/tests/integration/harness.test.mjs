'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpHarness, TcpHarness, UdpHarness } from 'rawnode-test/harness';

test('HTTP harness owns lifecycle, JSON bodies, assertions, and size limits', async () => {
  const harness = new HttpHarness(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.statusCode = 201;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ method: req.method, body: chunks.length ? JSON.parse(Buffer.concat(chunks)) : null }));
  });
  try {
    const response = await harness.post('/users', { json: { name: 'Ada' }, timeout: 1000 });
    response.expectStatus(201).expectHeader('content-type', 'application/json').expectJson({ method: 'POST', body: { name: 'Ada' } });
    await assert.rejects(() => harness.get('/', { maxResponseBytes: 1 }), /exceeds 1 bytes/);
  } finally { await harness.close(); }
});

test('TCP harness exchanges framed bytes and closes owned server', async () => {
  const harness = new TcpHarness((socket) => {
    socket.on('data', (chunk) => socket.write(Buffer.concat([Buffer.from('echo:'), chunk])));
    socket.on('end', () => socket.end());
  });
  try {
    const response = await harness.exchange('hello', { timeout: 1000 });
    assert.equal(response.toString(), 'echo:hello');
  } finally { await harness.close(); }
});

test('UDP harness exchanges a datagram with an ephemeral server', async () => {
  const harness = new UdpHarness(function onMessage(message, info) {
    this.send(Buffer.concat([Buffer.from('echo:'), message]), info.port, info.address);
  });
  try {
    const { message } = await harness.exchange('hello', { timeout: 1000 });
    assert.equal(message.toString(), 'echo:hello');
  } finally { await harness.close(); }
});
