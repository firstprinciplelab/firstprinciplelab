'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { RawNodeRedis } from '../../client.js';
import { FakeRedisServer, encodePush, encodeSimple } from '../../testing/FakeRedisServer.js';

async function withServer(fn) {
  const server = new FakeRedisServer();
  await server.listen();
  try { return await fn(server); }
  finally { await server.close(); }
}

function makeClient(server, options = {}) {
  return new RawNodeRedis({
    host: server.host,
    port: server.port,
    autoConnect: false,
    lazyConnect: true,
    reconnectJitter: false,
    retryStrategy: () => null,
    connectTimeout: 1_000,
    ...options,
  });
}

test('drop-newest rejects only the incoming offline command and preserves reply alignment', async () => {
  await withServer(async (server) => {
    const client = makeClient(server, { maxOfflineQueue: 1, offlineQueueStrategy: 'drop-newest' });
    const first = client.sendCommand(['PING']);
    const second = client.sendCommand(['ECHO', 'second']);

    await assert.rejects(second, (error) => error.code === 'REDIS_OFFLINE_QUEUE_DROPPED');
    await client.connectAsync();
    assert.equal(await first, 'PONG');
    assert.equal(client.pendingQueue.length, 0);
    await client.close({ drain: true });
  });
});

test('drop-oldest rejects the displaced command and routes the retained reply correctly', async () => {
  await withServer(async (server) => {
    const client = makeClient(server, { maxOfflineQueue: 1, offlineQueueStrategy: 'drop-oldest' });
    const first = client.sendCommand(['ECHO', 'first']);
    const firstRejected = assert.rejects(first, (error) => error.code === 'REDIS_OFFLINE_QUEUE_DROPPED');
    const second = client.sendCommand(['ECHO', 'second']);

    await firstRejected;
    await client.connectAsync();
    assert.equal((await second).toString(), 'second');
    assert.equal(client.pendingQueue.length, 0);
    await client.close({ drain: true });
  });
});

test('overflow error does not poison a retained offline command', async () => {
  await withServer(async (server) => {
    const client = makeClient(server, { maxOfflineQueue: 1, offlineQueueStrategy: 'error' });
    client.on('error', () => {});
    const first = client.sendCommand(['PING']);
    const second = client.sendCommand(['PING']);

    await assert.rejects(second, (error) => error.code === 'REDIS_OFFLINE_QUEUE_OVERFLOW');
    await client.connectAsync();
    assert.equal(await first, 'PONG');
    await client.close({ drain: true });
  });
});

test('RESP3 push frames never consume command reply tickets', async () => {
  await withServer(async (server) => {
    server.onCommand('PING', ({ socket }) => {
      socket.write(encodePush(['invalidate', ['cache:key']]));
      return encodeSimple('PONG');
    });

    const client = makeClient(server, {
      protocol: 3,
      tracking: { enabled: false },
      parserOptions: { mapsAsObjects: true },
    });
    const invalidations = [];
    client.on('tracking:invalidate', ({ keys }) => invalidations.push(keys));
    await client.connectAsync();

    assert.equal(await client.sendCommand(['PING']), 'PONG');
    assert.equal(client.pendingQueue.length, 0);
    assert.equal(invalidations.length, 1);
    await client.close({ drain: true });
  });
});

test('timed-out command leaves a tombstone so its late reply cannot resolve the next caller', async () => {
  await withServer(async (server) => {
    server.delayCommand('ECHO', 40);
    const client = makeClient(server);
    await client.connectAsync();

    const timedOut = client.sendCommand(['ECHO', 'late'], { timeoutMs: 5 });
    const next = client.sendCommand(['PING'], { timeoutMs: 500 });

    await assert.rejects(timedOut, (error) => error.code === 'REDIS_COMMAND_TIMEOUT');
    assert.equal(await next, 'PONG');
    assert.equal(client.pendingQueue.length, 0);
    assert.equal(client.metrics().lateReplies, 1);
    await client.close({ drain: true });
  });
});

test('pipeline is atomic, fluent, and deliberately non-thenable', async () => {
  await withServer(async (server) => {
    const client = makeClient(server);
    await client.connectAsync();

    const builder = client.pipeline();
    assert.equal(builder.then, undefined);
    const resolvedBuilder = await builder;
    assert.equal(resolvedBuilder, builder);

    const results = await builder.set('a', '1').get('a').exec();
    assert.equal(results[0], 'OK');
    assert.equal(results[1].toString(), '1');
    assert.equal(client.pendingQueue.length, 0);
    await client.close({ drain: true });
  });
});

test('enterprise tombstone pressure resets the socket before reply alignment can degrade', async () => {
  const server = new FakeRedisServer();
  await server.listen();
  server.delayCommand('GET', 80);

  const client = new RawNodeRedis({
    ...server.address(),
    profile: 'enterprise',
    autoConnect: false,
    lazyConnect: true,
    connectTimeout: 1_000,
    bootstrap: { setInfo: false },
    publisher: { enabled: false },
    timeouts: {
      defaultMs: 10,
      maxTombstones: 1,
      maxTombstoneAgeMs: 5_000,
      disconnectOnTombstonePressure: true,
    },
  });

  try {
    await client.connectAsync();
    const pressure = new Promise((resolve) => client.once('tombstone:pressure', resolve));
    const first = client.get('a');
    const second = client.get('b');
    await Promise.allSettled([first, second]);
    const details = await pressure;
    assert.equal(details.overCount, true);

    if (!client.isReady()) await new Promise((resolve) => client.once('ready', resolve));
    assert.equal(String(await client.ping()), 'PONG');
    assert.equal(client.pendingQueue.tombstoneStats().count, 0);
  } finally {
    await client.close({ drain: false, timeoutMs: 500 }).catch(() => {});
    await server.close();
  }
});
