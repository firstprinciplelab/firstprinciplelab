'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RedisCluster } from '../../skins/cluster/index.js';
import { FakeRedisServer } from '../../testing/FakeRedisServer.js';
import { calculateSlot } from '../../utils/crc16.js';

function slotsReply(ranges) {
  return ranges.map(({ start, end, server, id, replicas = [] }) => [
    start,
    end,
    [server.address().host, server.address().port, id],
    ...replicas.map((replica) => [replica.server.address().host, replica.server.address().port, replica.id]),
  ]);
}

function configureClusterDiscovery(server, ranges) {
  server.onCommand('CLUSTER', ({ args }) => {
    const sub = Buffer.from(args[1] || '').toString().toUpperCase();
    if (sub === 'SHARDS') return new Error("ERR unknown command 'cluster shards'");
    if (sub === 'SLOTS') return slotsReply(ranges);
    return new Error('ERR unsupported CLUSTER subcommand');
  });
}

async function startCluster(t, ranges, options = {}) {
  const cluster = new RedisCluster([ranges[0].server.address()], {
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    topologyRefreshIntervalMs: 0,
    requireFullCoverage: true,
    ...options,
  });
  t.after(() => cluster.close({ drain: false }));
  await cluster.connect();
  return cluster;
}

test('MOVED redirects update the slot immediately and retry on the announced node', async (t) => {
  const first = new FakeRedisServer();
  const second = new FakeRedisServer();
  await Promise.all([first.listen(), second.listen()]);
  t.after(() => Promise.all([first.close(), second.close()]));

  const ranges = [{ start: 0, end: 16_383, server: first, id: 'node-a' }];
  configureClusterDiscovery(first, ranges);
  configureClusterDiscovery(second, [{ start: 0, end: 16_383, server: second, id: 'node-b' }]);

  const key = 'moved:{customer-9}';
  const slot = calculateSlot(key);
  second.store.set(key, Buffer.from('value-from-b'));
  let redirected = false;
  first.onCommand('GET', () => {
    if (!redirected) {
      redirected = true;
      return new Error(`MOVED ${slot} ${second.address().host}:${second.address().port}`);
    }
    return null;
  });

  const cluster = await startCluster(t, ranges);
  const value = await cluster.get(key);
  assert.equal(Buffer.from(value).toString(), 'value-from-b');
  assert.equal(cluster.topology.route(slot).master, `${second.address().host}:${second.address().port}`);
  assert.equal(cluster.metrics().moved, 1);
});

test('ASKING and its redirected command run on one exclusive physical connection', async (t) => {
  const first = new FakeRedisServer();
  const second = new FakeRedisServer();
  await Promise.all([first.listen(), second.listen()]);
  t.after(() => Promise.all([first.close(), second.close()]));

  const ranges = [{ start: 0, end: 16_383, server: first, id: 'node-a' }];
  configureClusterDiscovery(first, ranges);
  configureClusterDiscovery(second, ranges);

  const key = 'ask:{invoice-4}';
  const slot = calculateSlot(key);
  first.onCommand('GET', () => new Error(`ASK ${slot} ${second.address().host}:${second.address().port}`));
  second.store.set(key, Buffer.from('migrating'));

  const cluster = await startCluster(t, ranges);
  const value = await cluster.get(key);
  assert.equal(Buffer.from(value).toString(), 'migrating');

  const asking = second.commands.find((entry) => entry.command === 'ASKING');
  const get = second.commands.find((entry) => entry.command === 'GET');
  assert.ok(asking);
  assert.ok(get);
  assert.equal(asking.connectionId, get.connectionId);
  assert.equal(cluster.metrics().ask, 1);
});

test('cluster pipelines group by node while restoring original result order', async (t) => {
  const first = new FakeRedisServer();
  const second = new FakeRedisServer();
  await Promise.all([first.listen(), second.listen()]);
  t.after(() => Promise.all([first.close(), second.close()]));

  const ranges = [
    { start: 0, end: 8_191, server: first, id: 'node-a' },
    { start: 8_192, end: 16_383, server: second, id: 'node-b' },
  ];
  configureClusterDiscovery(first, ranges);
  configureClusterDiscovery(second, ranges);

  let keyA;
  let keyB;
  for (let index = 0; index < 100_000 && (!keyA || !keyB); index++) {
    const key = `pipeline:${index}`;
    const slot = calculateSlot(key);
    if (slot < 8_192 && !keyA) keyA = key;
    if (slot >= 8_192 && !keyB) keyB = key;
  }
  first.store.set(keyA, Buffer.from('A'));
  second.store.set(keyB, Buffer.from('B'));

  const cluster = await startCluster(t, ranges);
  const values = await cluster.pipeline([['GET', keyB], ['GET', keyA], ['GET', keyB]]);
  assert.deepEqual(values.map((value) => Buffer.from(value).toString()), ['B', 'A', 'B']);
});

test('enterprise key specification rejects unknown Cluster commands unless routeBy is supplied', async (t) => {
  const first = new FakeRedisServer();
  await first.listen();
  t.after(() => first.close());
  const ranges = [{ start: 0, end: 16_383, server: first, id: 'node-a' }];
  configureClusterDiscovery(first, ranges);
  first.onCommand('CUSTOMCMD', () => 'OK');

  const cluster = await startCluster(t, ranges, { unknownClusterKeys: 'reject' });
  await assert.rejects(cluster.sendCommand(['CUSTOMCMD', 'key']), { code: 'REDIS_KEYSPEC_UNKNOWN' });
  const result = await cluster.sendCommand(['CUSTOMCMD', 'key'], { routeBy: 'key' });
  assert.equal(Buffer.from(result).toString(), 'OK');
});
