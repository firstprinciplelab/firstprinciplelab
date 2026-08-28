'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawNodeRedis } from '../../client.js';
import { FakeRedisServer } from '../../testing/FakeRedisServer.js';

async function createEnterpriseClient(server, extra = {}) {
  const client = new RawNodeRedis({
    ...server.address(),
    profile: 'enterprise',
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    ...extra,
  });
  await client.connectAsync();
  return client;
}

test('WATCH, MULTI, queued commands, and EXEC use one exclusive transaction connection', async (t) => {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());

  const client = await createEnterpriseClient(server);
  t.after(() => client.close({ drain: false }));

  await client.sendCommand(['PING']);
  const mainConnectionId = server.commands.find((entry) => entry.command === 'PING').connectionId;

  const tx = client.multi();
  await tx.watchNow('account:{42}');
  tx.set('account:{42}', 'ready').get('account:{42}');
  const result = await tx.exec();

  assert.deepEqual(result.map((value) => Buffer.isBuffer(value) ? value.toString() : value), ['OK', 'ready']);

  const transactionRecords = server.commands.filter((entry) => ['WATCH', 'MULTI', 'SET', 'GET', 'EXEC'].includes(entry.command));
  const ids = new Set(transactionRecords.map((entry) => entry.connectionId));
  assert.equal(ids.size, 1, 'all transaction-scoped commands must share one physical connection');
  assert.notEqual([...ids][0], mainConnectionId, 'transaction lane must not be the shared command connection');
  assert.equal(client.pressure().pools.transaction.active, 0, 'transaction lease should be returned after EXEC');
});

test('failed transaction handlers release or destroy their leased connection', async (t) => {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());

  const client = await createEnterpriseClient(server);
  t.after(() => client.close({ drain: false }));

  await assert.rejects(
    client.withTransaction({ watch: ['order:{7}'] }, async ({ tx }) => {
      tx.set('order:{7}', 'charged');
      throw new Error('handler failed');
    }),
    /handler failed/,
  );

  assert.equal(client.pressure().pools.transaction.active, 0);
});
