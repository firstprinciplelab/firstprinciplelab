'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import { RedisSentinel } from '../../skins/sentinel/index.js';
import { FakeRedisServer } from '../../testing/FakeRedisServer.js';

async function withServers(fn) {
  const sentinel = new FakeRedisServer();
  const primaryA = new FakeRedisServer();
  const primaryB = new FakeRedisServer();
  await Promise.all([sentinel.listen(), primaryA.listen(), primaryB.listen()]);
  try {
    return await fn({ sentinel, primaryA, primaryB });
  } finally {
    await Promise.allSettled([sentinel.close(), primaryA.close(), primaryB.close()]);
  }
}

test('Sentinel resolves, verifies, and follows a new master generation', async () => {
  await withServers(async ({ sentinel, primaryA, primaryB }) => {
    let current = primaryA.address();
    sentinel.onCommand('SENTINEL', ({ args }) => {
      const subcommand = String(args[1]).toUpperCase();
      assert.equal(subcommand, 'GET-MASTER-ADDR-BY-NAME');
      return [current.host, String(current.port)];
    });

    primaryA.store.set('origin', Buffer.from('primary-a'));
    primaryB.store.set('origin', Buffer.from('primary-b'));

    const client = new RedisSentinel([sentinel.address()], 'rawnode-master', {
      profile: 'enterprise',
      autoConnect: false,
      lazyConnect: true,
      connectTimeout: 1_000,
      commandTimeout: 1_000,
      publisher: { enabled: false },
      sentinel: {
        pollIntervalMs: 0,
        subscribeSwitchMaster: false,
        connectTimeoutMs: 1_000,
        commandTimeoutMs: 1_000,
      },
    });

    try {
      await client.connectAsync();
      assert.equal(String(await client.get('origin')), 'primary-a');
      assert.equal(client.topology.generation, 1);

      // Build a connection-affine role before failover. It must be destroyed
      // instead of being returned after the master generation changes.
      const lease = await client.acquireRole('transaction');
      const oldLeaseClient = lease.client;
      await lease.release();
      assert.ok(client._rolePools.size > 0);

      current = primaryB.address();
      const switched = once(client, 'sentinel:switch-master');
      await client.refreshTopology({ source: 'test-failover' });
      const [event] = await switched;

      assert.equal(event.endpoint.port, primaryB.address().port);
      assert.equal(client.topology.generation, 2);
      assert.equal(client._rolePools.size, 0);
      assert.equal(String(await client.get('origin')), 'primary-b');
      assert.notEqual(client.connection.options.port, primaryA.address().port);
      assert.equal(oldLeaseClient.isReady(), false);
    } finally {
      await client.close({ drain: false, timeoutMs: 1_000 });
    }
  });
});

test('Sentinel refuses a candidate that is not a master', async () => {
  await withServers(async ({ sentinel, primaryA }) => {
    sentinel.onCommand('SENTINEL', () => [primaryA.address().host, String(primaryA.address().port)]);
    primaryA.onCommand('ROLE', () => ['replica', '127.0.0.1', '6379', 'connected', 0]);

    const client = new RedisSentinel([sentinel.address()], 'rawnode-master', {
      autoConnect: false,
      lazyConnect: true,
      publisher: { enabled: false },
      sentinel: {
        pollIntervalMs: 0,
        subscribeSwitchMaster: false,
        connectTimeoutMs: 1_000,
        commandTimeoutMs: 1_000,
      },
    });

    try {
      await assert.rejects(
        () => client.connectAsync(),
        (error) => error?.code === 'REDIS_SENTINEL_ROLE_MISMATCH',
      );
    } finally {
      await client.close({ drain: false, timeoutMs: 500 }).catch(() => {});
    }
  });
});
