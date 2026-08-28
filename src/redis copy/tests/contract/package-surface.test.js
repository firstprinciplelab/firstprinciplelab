'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SURFACE = Object.freeze({
  'rawnode-redis': [
    'default', 'createClient', 'createCluster', 'createSentinel',
    'RawNodeRedis', 'IoRedisAdapter', 'RedisCluster', 'RedisSentinel',
    'RedisConfiguration', 'RedisDoctor', 'RedisMetrics', 'RedisHealth',
    'ScriptManager', 'StreamManager', 'FunctionManager', 'RedisFunctionManager',
    'RedisNamespaceClient', 'RedisCodecClient', 'ClientTrackingCache',
  ],
  'rawnode-redis/client': ['default', 'RawNodeRedis', 'RawNodeRedisError'],
  'rawnode-redis/cluster': ['default', 'RedisCluster', 'ClusterTopology', 'createCluster'],
  'rawnode-redis/sentinel': ['default', 'RedisSentinel', 'SentinelTopology', 'createSentinel'],
  'rawnode-redis/streams': ['default', 'StreamManager', 'EnterpriseStreams', 'DeadLetterManager', 'DelayedStreamQueue'],
  'rawnode-redis/scripts': ['default', 'ScriptManager'],
  'rawnode-redis/functions': ['default', 'FunctionManager', 'RedisFunctionManager'],
  'rawnode-redis/observability': ['RedisObservability', 'RedisMetrics', 'RedisHealth', 'FlightRecorder', 'formatPrometheus'],
  'rawnode-redis/testing': ['FakeRedisServer', 'FaultInjector', 'encodePush', 'encodeArray'],
  'rawnode-redis/config': ['default', 'RedisConfiguration', 'normalizeRedisOptions', 'parseRedisEndpoint', 'validateRedisOptions', 'safeRedisOptions'],
  'rawnode-redis/doctor': ['default', 'RedisDoctor', 'runRedisDoctor', 'formatDoctorReport'],
});

test('every documented package subpath resolves with its stable public surface', async () => {
  for (const [specifier, expected] of Object.entries(SURFACE)) {
    const module = await import(specifier);
    for (const name of expected) assert.ok(name in module, `${specifier} should export ${name}`);
  }
});

test('package remains zero-dependency and every declaration target exists', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.deepEqual(pkg.optionalDependencies || {}, {});
  assert.deepEqual(pkg.peerDependencies || {}, {});
  assert.match(pkg.engines.node, />=20/);

  for (const [specifier, entry] of Object.entries(pkg.exports)) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.types) {
      const target = path.resolve(ROOT, entry.types);
      assert.equal((await stat(target)).isFile(), true, `${specifier} declaration target should exist`);
    }
    if (entry.import) {
      const target = path.resolve(ROOT, entry.import);
      assert.equal((await stat(target)).isFile(), true, `${specifier} runtime target should exist`);
    }
  }
});

test('topology-neutral factory selects standalone, Cluster, and Sentinel clients without connecting', async () => {
  const { createClient, IoRedisAdapter, RedisCluster, RedisSentinel } = await import('rawnode-redis');
  const common = { autoConnect: false, lazyConnect: true, publisher: { enabled: false } };

  const standalone = createClient(common);
  const cluster = createClient({ ...common, driver: 'cluster', nodes: ['127.0.0.1:7000'] });
  const sentinel = createClient({ ...common, driver: 'sentinel', sentinels: ['127.0.0.1:26379'], masterName: 'main' });

  assert.ok(standalone instanceof IoRedisAdapter);
  assert.ok(cluster instanceof RedisCluster);
  assert.ok(sentinel instanceof RedisSentinel);

  await standalone.close({ drain: false });
  await cluster.close({ drain: false });
  await sentinel.close({ drain: false });
});
