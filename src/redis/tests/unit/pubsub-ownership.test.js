'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawNodeRedis } from '../../client.js';
import { FakeRedisServer } from '../../testing/FakeRedisServer.js';

async function setup(t, options = {}) {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());
  const client = new RawNodeRedis({
    ...server.address(),
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    pubsub: { maxHandlerConcurrency: 2, maxBacklog: 4, ...options.pubsub },
    ...options,
  });
  await client.connectAsync();
  t.after(() => client.close({ drain: false }));
  return { server, client };
}

function nextTick() { return new Promise((resolve) => setTimeout(resolve, 20)); }

test('unsubscribing one handle does not remove other handlers on the same channel', async (t) => {
  const { client } = await setup(t);
  const first = [];
  const second = [];
  const a = client.subscribe('orders', (payload) => first.push(String(payload)));
  const b = client.subscribe('orders', (payload) => second.push(String(payload)));
  await Promise.all([a.ready(), b.ready()]);

  await client.publish('orders', 'one');
  await nextTick();
  assert.deepEqual(first, ['one']);
  assert.deepEqual(second, ['one']);

  await a.unsubscribe();
  assert.equal(client.pubsub.activeChannels.has('orders'), true);
  await client.publish('orders', 'two');
  await nextTick();
  assert.deepEqual(first, ['one']);
  assert.deepEqual(second, ['one', 'two']);

  await b.unsubscribe();
  assert.equal(client.pubsub.activeChannels.has('orders'), false);
});

test('subscription handles support pause, resume, JSON, pattern, and sharded delivery', async (t) => {
  const { client } = await setup(t, { protocol: 3, bootstrap: { hello: true, setInfo: false } });
  const messages = [];
  const patterns = [];
  const sharded = [];

  const regular = client.subscribeJSON('events', (value) => messages.push(value));
  const pattern = client.psubscribe('user:*', (value, channel) => patterns.push([String(value), channel]));
  const shard = client.ssubscribe('tenant:{1}', (value) => sharded.push(String(value)));
  await Promise.all([regular.ready(), pattern.ready(), shard.ready()]);

  regular.pause();
  await client.publish('events', JSON.stringify({ ignored: true }));
  await nextTick();
  assert.equal(messages.length, 0);

  regular.resume();
  await client.publish('events', JSON.stringify({ ok: true }));
  await client.publish('user:42', 'updated');
  await client.spublish('tenant:{1}', 'changed');
  await nextTick();

  assert.deepEqual(messages, [{ ok: true }]);
  assert.deepEqual(patterns, [['updated', 'user:42']]);
  assert.deepEqual(sharded, ['changed']);
});
