'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RawNodeRedis,
  RedisConfiguration,
  normalizeRedisOptions,
  safeRedisOptions,
  validateRedisOptions,
} from 'rawnode-redis';
import { FakeRedisServer } from 'rawnode-redis/testing';

function commandArgs(record) {
  return record.args.map((value) => Buffer.from(value).toString('utf8'));
}

async function setupServer(t) {
  const server = new FakeRedisServer();
  await server.listen();
  t.after(() => server.close());
  return server;
}

async function waitFor(predicate, { timeoutMs = 1_000, intervalMs = 5 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return predicate();
}

test('URL parser supports ACL credentials, IPv6, database selection, TLS, and secret redaction', () => {
  const ipv6 = normalizeRedisOptions({ url: 'redis://alice:secret@[::1]:6380/4?protocol=3&name=api' });
  assert.equal(ipv6.host, '::1');
  assert.equal(ipv6.port, 6380);
  assert.equal(ipv6.database, 4);
  assert.equal(ipv6.username, 'alice');
  assert.equal(ipv6.password, 'secret');
  assert.equal(ipv6.protocol, 3);
  assert.equal(ipv6.name, 'api');

  const secure = normalizeRedisOptions({ url: 'rediss://service:password@redis.example.test:6380/2' });
  assert.equal(secure.tls.enabled, true);
  assert.equal(secure.tls.servername, 'redis.example.test');
  const safe = safeRedisOptions(secure);
  assert.equal(safe.password, '[redacted]');
  assert.equal(safe.url, '[redacted-url]');
});

test('enterprise configuration is immutable and can require TLS for password authentication', () => {
  const configuration = new RedisConfiguration({ profile: 'enterprise', host: '127.0.0.1' });
  assert.equal(Object.isFrozen(configuration.value), true);
  assert.equal(Object.isFrozen(configuration.value.commandPolicy), true);
  assert.equal(configuration.value.commandPolicy.dangerous, 'deny');
  assert.throws(() => { configuration.value.port = 1; }, TypeError);

  assert.throws(
    () => normalizeRedisOptions({ password: 'secret', security: { requireTlsForPassword: true } }),
    (error) => error?.code === 'REDIS_TLS_REQUIRED',
  );

  const validation = validateRedisOptions({ port: 70_000 });
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.code === 'REDIS_PORT_INVALID'));
});

test('RESP3 bootstrap authenticates through HELLO, selects the database, sets client metadata, and enables tracking before ready', async (t) => {
  const server = await setupServer(t);
  const client = new RawNodeRedis({
    ...server.address(),
    profile: 'enterprise',
    protocol: 3,
    username: 'service',
    password: 'secret',
    database: 2,
    name: 'rawnode-contract',
    autoConnect: false,
    lazyConnect: true,
    publisher: { enabled: false },
    tracking: { enabled: true, mode: 'optin', cache: false },
    connectTimeout: 1_000,
  });
  t.after(() => client.close({ drain: false }));

  await client.connectAsync();
  const records = server.commands;
  assert.equal(records[0].command, 'HELLO');
  assert.deepEqual(commandArgs(records[0]), [
    'HELLO', '3', 'AUTH', 'service', 'secret', 'SETNAME', 'rawnode-contract',
  ]);

  const commands = records.map((record) => record.command);
  assert.ok(commands.includes('SELECT'));
  const clientRecords = records.filter((record) => record.command === 'CLIENT').map(commandArgs);
  assert.ok(clientRecords.some((args) => args.join(' ') === 'CLIENT SETINFO LIB-NAME rawnode'));
  assert.ok(clientRecords.some((args) => args[1] === 'TRACKING' && args[2] === 'ON'));
  assert.equal(client.isReady(), true);
});

test('dedicated publisher completes AUTH/SELECT/client bootstrap before CLIENT REPLY OFF', async (t) => {
  const server = await setupServer(t);
  const client = new RawNodeRedis({
    ...server.address(),
    autoConnect: false,
    lazyConnect: true,
    password: 'secret',
    database: 3,
    name: 'rawnode-main',
    bootstrap: { setInfo: false },
    publisher: {
      enabled: true,
      useForPublish: true,
      replyOff: true,
      writeOnly: true,
      name: 'rawnode-publisher',
    },
  });
  t.after(() => client.close({ drain: false }));

  await client.connectAsync();
  await client.publisher.connectAsync({ timeoutMs: 1_000 });
  // CLIENT REPLY OFF is deliberately fire-and-forget; allow the local fake
  // server to observe the final bootstrap frame after the socket reports ready.
  await new Promise((resolve) => setTimeout(resolve, 15));

  const byConnection = new Map();
  for (const record of server.commands) {
    const list = byConnection.get(record.connectionId) || [];
    list.push(record);
    byConnection.set(record.connectionId, list);
  }
  const publisherRecords = Array.from(byConnection.values()).find((records) => records.some((record) => {
    const args = commandArgs(record);
    return record.command === 'CLIENT' && args[1] === 'REPLY' && args[2] === 'OFF';
  }));
  assert.ok(publisherRecords, 'publisher connection should issue CLIENT REPLY OFF');

  const names = publisherRecords.map((record) => commandArgs(record).join(' '));
  const replyOffIndex = names.indexOf('CLIENT REPLY OFF');
  assert.ok(names.indexOf('AUTH secret') < replyOffIndex);
  assert.ok(names.indexOf('SELECT 3') < replyOffIndex);
  assert.ok(names.indexOf('CLIENT SETNAME rawnode-publisher') < replyOffIndex);

  assert.equal(client.publishFast('events', 'payload'), true);
  const published = await waitFor(() => server.commands.some((record) => (
    record.connectionId === publisherRecords[0].connectionId && record.command === 'PUBLISH'
  )));
  assert.equal(published, true, 'publisher socket should deliver the fire-and-forget PUBLISH frame');
});
