'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { DuplexStreamAdapter } from '../core/DuplexStreamAdapter.js';

test('DuplexStreamAdapter attaches preaccepted streams and owns deterministic teardown', async () => {
  const calls = [];
  const skin = {
    attachServerResources(resources) { this.resources = resources; },
    async onConnection(_stream, _server, context) { calls.push(['connect', context.id]); },
    onData(_stream, chunk, context) { calls.push(['data', Buffer.from(chunk).toString(), context.id]); },
    async onDisconnect(_stream, _server, context) { calls.push(['disconnect', context.id]); },
    pressure() { return { saturated: false }; },
    async waitForIdle() {},
    async close() { calls.push(['skin-close']); },
  };
  const adapter = new DuplexStreamAdapter(skin, { profile: 'enterprise' });
  const stream = new PassThrough();
  const context = await adapter.attach(stream, { id: 'edge-1', remoteAddress: '203.0.113.7' });
  stream.write('hello');
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(context.id, 'edge-1');
  assert.equal(adapter.connections, 1);
  assert.ok(calls.some((entry) => entry[0] === 'data' && entry[1] === 'hello'));
  assert.equal(adapter.health().ok, true);

  await adapter.close();
  assert.equal(adapter.connections, 0);
  assert.equal(adapter.state, 'closed');
  assert.equal(calls.filter((entry) => entry[0] === 'disconnect').length, 1);
  assert.equal(calls.filter((entry) => entry[0] === 'skin-close').length, 1);
});
