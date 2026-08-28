'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import createClient, { RedisDoctor, codecs, formatDoctorReport } from 'rawnode-redis';
import { FakeRedisServer } from 'rawnode-redis/testing';

async function setup(t, options = {}) {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());
  const client = createClient({
    ...server.address(),
    profile: 'enterprise',
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
    publisher: { enabled: false },
    ...options,
  });
  await client.connectAsync();
  t.after(() => client.close({ drain: false }));
  return { server, client };
}

test('generated commands, structured options, namespaces, codecs, and scan iterators compose fluently', async (t) => {
  const { server, client } = await setup(t);

  assert.equal(String(await client.set('plain', 'value', { px: 5_000, nx: true })), 'OK');
  const setRecord = server.commands.find((record) => record.command === 'SET');
  assert.deepEqual(setRecord.args.map((value) => Buffer.from(value).toString()), ['SET', 'plain', 'value', 'PX', '5000', 'NX']);

  assert.equal(Number(await client.hset('profile', { name: 'Ada', role: 'architect' })), 2);
  assert.equal(String(await client.hget('profile', 'role')), 'architect');

  const namespace = client.namespace('tenant:42', { hashTag: 'tenant:42', tenant: '42' });
  const typed = namespace.withCodec(codecs.json());
  const value = {
    id: 42n,
    createdAt: new Date('2026-07-14T12:00:00.000Z'),
    bytes: Buffer.from('rawnode'),
    roles: new Set(['admin']),
    attributes: new Map([['region', 'us-east']]),
  };
  await typed.set('user', value);
  const restored = await typed.get('user');
  assert.equal(restored.id, 42n);
  assert.ok(restored.createdAt instanceof Date);
  assert.equal(restored.createdAt.toISOString(), value.createdAt.toISOString());
  assert.equal(restored.bytes.toString(), 'rawnode');
  assert.ok(restored.roles instanceof Set);
  assert.ok(restored.attributes instanceof Map);
  assert.ok(server.store.has('{tenant:42}:tenant:42:user'));

  await client.set('scan:1', 'a');
  await client.set('scan:2', 'b');
  const keys = [];
  for await (const key of client.scanIterator({ match: 'scan:*', count: 10 })) keys.push(String(key));
  assert.deepEqual(keys.sort(), ['scan:1', 'scan:2']);
});

test('server-assisted tracking cache coalesces reads and processes RESP3 invalidations', async (t) => {
  const { server, client } = await setup(t, {
    protocol: 3,
    tracking: { enabled: true, mode: 'optin', cache: { maxEntries: 100, maxBytes: 1024 * 1024 } },
  });
  server.store.set('tracked', Buffer.from('one'));
  const cache = client.trackingCache();

  const [first, second] = await Promise.all([cache.getRedis('tracked'), cache.getRedis('tracked')]);
  assert.equal(String(first), 'one');
  assert.equal(String(second), 'one');
  assert.equal(server.commands.filter((record) => record.command === 'GET').length, 1);
  assert.equal(cache.snapshot().metrics.coalesced, 1);

  server.store.set('tracked', Buffer.from('two'));
  server.broadcastPush(['invalidate', ['tracked']]);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(String(await cache.getRedis('tracked')), 'two');
  assert.equal(server.commands.filter((record) => record.command === 'GET').length, 2);
});

test('enterprise command policy denies dangerous commands before they reach Redis', async (t) => {
  const { server, client } = await setup(t);
  await assert.rejects(client.sendCommand(['FLUSHALL']), (error) => error?.code === 'REDIS_COMMAND_DENIED' && error.delivery === 'not_admitted');
  assert.equal(server.commands.some((record) => record.command === 'FLUSHALL'), false);
});

test('metrics, tracing context, flight recorder, health, and Prometheus output are bounded and useful', async (t) => {
  const { client } = await setup(t, { observability: { enabled: true, historyLimit: 32, maxSeries: 128 } });
  await client.runWithContext({ requestId: 'req-42', tenantId: 'tenant-7' }, () => client.set('metric:key', 'value'));
  assert.equal(String(await client.get('metric:key')), 'value');

  const recent = client.diagnostics().recent(20);
  assert.ok(recent.some((entry) => entry.type === 'command:start' && entry.data?.context?.requestId === 'req-42'));
  const prometheus = client.prometheus();
  assert.match(prometheus, /rawnode_redis_commands_total/);
  assert.match(prometheus, /rawnode_redis_command_duration_seconds_bucket/);
  const health = client.health();
  assert.equal(health.liveness, 'ok');
  assert.equal(health.readiness, 'ready');
  assert.equal(health.probes.liveness.status, 'up');
  assert.equal(health.probes.readiness.ready, true);
});

test('doctor produces a redacted, machine-readable production diagnostics report', async (t) => {
  const { server, client } = await setup(t);
  const report = await new RedisDoctor({ client, timeoutMs: 1_000, writeProbe: true }).run({
    ...server.address(),
    profile: 'enterprise',
    password: 'super-secret',
    autoConnect: false,
    lazyConnect: true,
    bootstrap: { setInfo: false },
  });

  assert.equal(report.ok, true);
  assert.equal(report.summary.failed, 0);
  assert.equal(report.configuration.password, '[redacted]');
  assert.ok(report.checks.some((check) => check.id === 'write-probe' && check.status === 'pass'));
  assert.doesNotMatch(JSON.stringify(report), /super-secret/);
  assert.match(formatDoctorReport(report), /RawNode Redis Doctor:/);
  assert.equal(JSON.parse(formatDoctorReport(report, { json: true })).schemaVersion, 1);
});
