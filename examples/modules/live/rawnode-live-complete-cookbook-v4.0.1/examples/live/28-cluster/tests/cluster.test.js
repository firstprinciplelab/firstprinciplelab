'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveCluster } from '#live';
import FakeClusterRedis from '../FakeClusterRedis.js';

test('two cluster nodes fan out once and close subscriptions', async () => {
  const bus = new Map();
  const received = [];
  const a = new LiveCluster({ redis: new FakeClusterRedis(bus), channel: 'rawnode:live', nodeId: 'a', runtime: { onClusterBroadcast: (payload) => received.push({ node: 'a', payload }) } });
  const b = new LiveCluster({ redis: new FakeClusterRedis(bus), channel: 'rawnode:live', nodeId: 'b', runtime: { onClusterBroadcast: (payload) => received.push({ node: 'b', payload }) } });
  await a.start();
  await b.start();
  await a.publish('broadcast', { room: 'tenant.t1' });
  assert.equal(received.some((entry) => entry.node === 'b'), true);
  assert.equal(received.some((entry) => entry.node === 'a'), false);
  await a.stop();
  await b.stop();
  assert.equal(bus.get('rawnode:live').size, 0);
});
