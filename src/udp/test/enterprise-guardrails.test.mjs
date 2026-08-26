import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoundedAdmissionController,
  BoundedRingQueue,
  MemoryBudget,
  MetricRegistry,
  PreconnectOutbox,
  RedisLease,
  RELEASE_IF_OWNED_SCRIPT,
  RENEW_IF_OWNED_SCRIPT,
  SafeMessageBus,
  normalizeEnterpriseOptions,
} from '../enterprise/index.js';

test('bounded ring queue reports byte and item admission honestly', () => {
  const queue = new BoundedRingQueue({ maxItems: 2, maxBytes: 4, sizeOf: (v) => v.length });
  assert.equal(queue.tryPush('aa').accepted, true);
  assert.equal(queue.tryPush('bb').accepted, true);
  const rejected = queue.tryPush('c');
  assert.equal(rejected.accepted, false);
  assert.equal(queue.length, 2);
  assert.equal(queue.shift(), 'aa');
  assert.equal(queue.shift(), 'bb');
});

test('admission cleanup work never exceeds the requested budget', () => {
  const gate = new BoundedAdmissionController({
    maxEntries: 32,
    ttlMs: 10,
    ratePerSecond: 100,
    burst: 100,
    cleanupBudget: 2,
  });
  for (let i = 0; i < 12; i += 1) gate.check(`peer-${i}`, { now: 0 });
  const before = gate.snapshot().cleanupVisited;
  gate.sweep(100, 3);
  const after = gate.snapshot().cleanupVisited;
  assert.ok(after - before <= 3);
});

test('pre-connect outbox never reports a full queue as accepted', async () => {
  const outbox = new PreconnectOutbox({ maxItems: 1, maxBytes: 16, sizeOf: () => 1 });
  const first = await outbox.sendOrQueue('one', { ready: false, send: () => true });
  const second = await outbox.sendOrQueue('two', { ready: false, send: () => true });
  assert.deepEqual({ accepted: first.accepted, queued: first.queued }, { accepted: true, queued: true });
  assert.deepEqual({ accepted: second.accepted, queued: second.queued }, { accepted: false, queued: false });
});

test('a dynamic message literally named error is routed without EventEmitter throwing', async () => {
  const bus = new SafeMessageBus();
  let received = 0;
  bus.onMessage('error', async (value) => { received += value; });
  const result = await bus.dispatch('error', 3);
  assert.equal(result.handled, true);
  assert.equal(received, 3);
});

test('Redis lease renewal and release are ownership-safe compare operations', async () => {
  const calls = [];
  const redis = {
    async set(key, value, options) {
      calls.push(['set', key, value, options]);
      return 'OK';
    },
    async eval(script, options) {
      calls.push(['eval', script, options]);
      return 1;
    },
  };
  const lease = new RedisLease(redis, { key: 'udp:owner:abc', ttlMs: 1000, token: 'worker-a' });
  assert.equal(await lease.acquire(), true);
  assert.equal(await lease.renew(), true);
  assert.equal(await lease.release(), true);
  assert.equal(calls[1][1], RENEW_IF_OWNED_SCRIPT);
  assert.deepEqual(calls[1][2], { keys: ['udp:owner:abc'], arguments: ['worker-a', '1000'] });
  assert.equal(calls[2][1], RELEASE_IF_OWNED_SCRIPT);
  assert.deepEqual(calls[2][2], { keys: ['udp:owner:abc'], arguments: ['worker-a'] });
});

test('memory reservations are bounded and idempotently released', () => {
  const budget = new MemoryBudget(10);
  const a = budget.tryReserve(7, 'fragment');
  const b = budget.tryReserve(4, 'queue');
  assert.equal(a.accepted, true);
  assert.equal(b.accepted, false);
  assert.equal(a.release(), true);
  assert.equal(a.release(), false);
  assert.equal(budget.used, 0);
});

test('production and strict profiles reject unsafe secrets', () => {
  assert.throws(() => normalizeEnterpriseOptions({ profile: 'production', handshakeSecret: 'change-me' }));
  const options = normalizeEnterpriseOptions({
    profile: 'strict',
    handshakeSecret: 'a-secure-secret-value',
  });
  assert.equal(options.allowV1Fallback, false);
  assert.equal(Object.isFrozen(options), true);
  assert.equal(Object.isFrozen(options.handshake), true);
});

test('metrics enforce declared low-cardinality labels and Prometheus output', () => {
  const registry = new MetricRegistry({ maxSeriesPerMetric: 2 });
  const packets = registry.counter('rawnode_udp_packets_total', 'Packets', ['direction']);
  packets.inc({ direction: 'in' }, 2);
  packets.inc({ direction: 'out' }, 1);
  assert.match(registry.toPrometheus(), /rawnode_udp_packets_total\{direction="in"\} 2/);
  assert.throws(() => packets.inc({ peer: 'unbounded' }));
});
