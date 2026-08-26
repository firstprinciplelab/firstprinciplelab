'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ConfigLoader } from 'rawnode-test/config';

const cwd = process.cwd();

test('configuration normalizes v0 aliases, durations, reporters, and freezes output', async () => {
  const config = await new ConfigLoader({ cwd }).load({
    config: {
      testDir: 'specs',
      timeout: '2s',
      retries: 3,
      reporter: 'dot',
      coverageThreshold: 81,
      strictNonBlocking: true,
      failOnRealNetwork: true,
    },
  });
  assert.deepEqual(config.roots, ['specs']);
  assert.equal(config.timeouts.test, 2000);
  assert.deepEqual({ ...config.retries }, { tests: 3, files: 0, delayMs: 0, backoff: 1, maxDelayMs: 30000 });
  assert.deepEqual(config.reporters, ['dot']);
  assert.equal(config.coverage.thresholds.lines, 81);
  assert.equal(config.strictNonBlocking.mode, 'enforce');
  assert.equal(config.strictNonBlocking.realNetwork, true);
  assert.equal(path.isAbsolute(config.outputDir), true);
  assert.equal(Object.isFrozen(config), true);
  assert.equal(Object.isFrozen(config.worker), true);
});

test('configuration rejects invalid enums and shards', async () => {
  await assert.rejects(() => new ConfigLoader({ cwd }).load({ config: { isolation: 'telepathy' } }), /Invalid isolation mode/);
  await assert.rejects(() => new ConfigLoader({ cwd }).load({ config: { shard: '3/2' } }), /shard must use/);
  await assert.rejects(() => new ConfigLoader({ cwd }).load({ config: { reporters: ['unknown-bare-reporter'] } }), /Unknown reporter/);
});

test('configuration merge blocks prototype-pollution keys', async () => {
  const source = JSON.parse('{"__proto__":{"polluted":true},"security":{"maxSnapshotBytes":1024}}');
  const config = await new ConfigLoader({ cwd }).load({ config: source });
  assert.equal({}.polluted, undefined);
  assert.equal(config.security.maxSnapshotBytes, 1024);
});

test('configuration preserves object-form reporter descriptors and legacy aliases', async () => {
  const config = await new ConfigLoader({ cwd }).load({
    config: {
      reporters: [
        'pretty',
        { name: 'json', options: { file: 'machine.json', pretty: false } },
      ],
    },
  });
  assert.equal(config.reporters[0], 'pretty');
  assert.deepEqual(
    { ...config.reporters[1], options: { ...config.reporters[1].options } },
    { name: 'json', options: { file: 'machine.json', pretty: false } },
  );
});

test('configuration rejects silently unsupported orchestration and non-transferable worker definitions', async () => {
  await assert.rejects(
    () => new ConfigLoader({ cwd }).load({ config: { isolation: 'batch' } }),
    /Invalid isolation mode/,
  );
  await assert.rejects(
    () => new ConfigLoader({ cwd }).load({ config: { projects: [{ name: 'secondary' }] } }),
    /Multi-project orchestration is not enabled/,
  );
  await assert.rejects(
    () => new ConfigLoader({ cwd }).load({ config: { fixtures: { account: () => ({ id: 1 }) } } }),
    /Configured fixture 'account'.*module descriptor/i,
  );
  await assert.rejects(
    () => new ConfigLoader({ cwd }).load({ config: { rawnode: { enabled: true, application: () => ({}) } } }),
    /rawnode\.application.*module descriptor/i,
  );
});
