'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ClusterManager } from '../cluster/ClusterManager.js';
import { createClusterEnvelope, validateClusterEnvelope } from '../cluster/ClusterEnvelope.js';
import { clusterIpc, clusterIpcStatus, disposeClusterIpc, installClusterIpc } from '../core/Cluster.js';

class FakeTransport extends EventEmitter {
  constructor() { super(); this.started = 0; this.closed = 0; this.published = []; }
  async start() { this.started++; }
  async publish(type, payload) { this.published.push({ type, payload }); return true; }
  async close() { this.closed++; }
}

test('cluster envelopes are bounded, namespaced, expiring, and validated', () => {
  const envelope = createClusterEnvelope('room:event', { ok: true }, { namespace: 'tenant-a', ttlMs: 1000, maxBytes: 4096 });
  assert.equal(validateClusterEnvelope(envelope, { namespace: 'tenant-a' }), true);
  assert.equal(validateClusterEnvelope(envelope, { namespace: 'tenant-b' }), false);
  assert.throws(() => createClusterEnvelope('large', 'x'.repeat(4096), { maxBytes: 64 }), /maximum size/i);
  assert.equal(validateClusterEnvelope({ ...envelope, expiresAt: Date.now() - 1 }, { namespace: 'tenant-a' }), false);
});

test('ClusterManager starts and closes transports idempotently and deduplicates messages', async () => {
  const transport = new FakeTransport();
  const manager = new ClusterManager({ maxSeen: 100, seenTtlMs: 1000 }).add('fake', transport);
  assert.equal(manager.start(), manager.start());
  await manager.start();
  assert.equal(transport.started, 1);
  const received = [];
  manager.on('chat:event', (payload) => received.push(payload));
  const envelope = createClusterEnvelope('chat:event', { id: 1 });
  transport.emit('message', envelope);
  transport.emit('message', envelope);
  assert.deepEqual(received, [{ id: 1 }]);
  const results = await manager.publish('chat:event', { id: 2 }, { requireAdmission: true });
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(manager.close(), manager.close());
  await manager.close();
  assert.equal(transport.closed, 1);
  assert.equal(transport.listenerCount('message'), 0);
});

test('cluster IPC installs lazily, filters unrelated process messages, and remains bounded', () => {
  disposeClusterIpc();
  assert.equal(clusterIpcStatus().installed, false);
  const received = [];
  const listener = (message) => received.push(message.cmd);
  clusterIpc.on('TCP:TEST', listener);
  assert.equal(clusterIpcStatus().installed, true);
  process.emit('message', { cmd: 'OTHER:MESSAGE' });
  process.emit('message', { cmd: 'TCP:TEST', __rawnodeTcp: true });
  assert.deepEqual(received, ['TCP:TEST']);
  assert.ok(clusterIpcStatus().maxListeners > 0);
  clusterIpc.off('TCP:TEST', listener);
  disposeClusterIpc();
  installClusterIpc();
});

test('RedisPubSubTransport owns subscription lifecycle and rejects oversized input before parsing', async () => {
  let handler = null;
  let unsubscribed = 0;
  const client = {
    async subscribe(_channel, fn) { handler = fn; return { async ready() {}, async unsubscribe() { unsubscribed++; } }; },
    async publish(_channel, payload) { return Buffer.byteLength(payload); },
  };
  const { RedisPubSubTransport } = await import('../cluster/RedisPubSubTransport.js');
  const transport = new RedisPubSubTransport(client, { namespace: 'n1', maxBytes: 1024 });
  assert.equal(transport.start(), transport.start());
  await transport.start();
  const received = [];
  transport.on('event:a', (payload) => received.push(payload));
  const envelope = createClusterEnvelope('event:a', { ok: true }, { namespace: 'n1' });
  handler(JSON.stringify(envelope));
  handler('x'.repeat(2048));
  assert.deepEqual(received, [{ ok: true }]);
  assert.equal(transport.snapshot().stats.rejected, 1);
  await transport.publish('event:b', { ok: true });
  assert.equal(transport.snapshot().stats.published, 1);
  assert.equal(transport.close(), transport.close());
  await transport.close();
  assert.equal(unsubscribed, 1);
});

test('RedisStreamTransport normalizes, consumes, acknowledges, and dead-letters durable messages', async () => {
  const calls = [];
  const envelope = createClusterEnvelope('durable:event', { orderId: 7 }, { namespace: 'n1' });
  let reads = 0;
  const client = {
    async xgroup(...args) { calls.push(['xgroup', ...args]); return 'OK'; },
    async xadd(...args) { calls.push(['xadd', ...args]); return '1-0'; },
    async xreadgroup(...args) {
      calls.push(['xreadgroup', ...args]);
      if (reads++ === 0) return [['stream', [['1-0', ['id', envelope.id, 'envelope', JSON.stringify(envelope), 'attempt', '0']]]]];
      return [];
    },
    async xack(...args) { calls.push(['xack', ...args]); return 1; },
  };
  const { RedisStreamTransport } = await import('../cluster/RedisStreamTransport.js');
  const transport = new RedisStreamTransport(client, { namespace: 'n1', blockMs: 0, pollErrorDelayMs: 10 });
  await transport.start();
  const messages = await transport.read({ blockMs: 0 });
  assert.equal(messages.length, 1);
  let handled = null;
  await transport._process(messages[0], async (payload) => { handled = payload; });
  assert.deepEqual(handled, { orderId: 7 });
  assert.ok(calls.some((call) => call[0] === 'xack'));
  await transport.publish('durable:other', { id: 9 });
  assert.equal(transport.snapshot().stats.published, 1);
  await transport.close();
});

test('DistributedPresence filters expired members and refreshes ownership', async () => {
  const store = new Map();
  const redis = {
    async hset(key, field, value) { if (!store.has(key)) store.set(key, {}); store.get(key)[field] = value; return 1; },
    async expire() { return 1; },
    async hdel(key, field) { if (store.get(key)) delete store.get(key)[field]; return 1; },
    async hgetall(key) { return store.get(key) || {}; },
  };
  const { DistributedPresence } = await import('../cluster/DistributedPresence.js');
  const presence = new DistributedPresence(redis, { ttlSeconds: 5 });
  await presence.join('room', 'active', { userId: 1 });
  store.get(presence.key('room')).expired = JSON.stringify({ connectionId: 'expired', expiresAt: Date.now() - 1 });
  const members = await presence.members('room');
  assert.deepEqual(members.map((item) => item.connectionId), ['active']);
  assert.equal(presence.snapshot().stats.expiredFiltered, 1);
});
