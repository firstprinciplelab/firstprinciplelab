'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfigLoader } from 'rawnode-test/config';
import { DSLRegistry } from '../../src/dsl/DSLRegistry.mjs';
import { TestExecutor } from '../../src/runtime/TestExecutor.mjs';
import { SnapshotClient } from '../../src/snapshots/SnapshotClient.mjs';

test('executor preserves nested hook order, retries, fixture cleanup, expected failures, and dynamic skips', async () => {
  const config = await new ConfigLoader({ cwd: process.cwd() }).load({ config: {
    resources: { detectLeaks: 'off' },
    strictNonBlocking: { mode: 'off' },
    testConcurrency: 1,
    retries: { tests: 0, maxDelayMs: 10 },
  } });
  const registry = new DSLRegistry({ file: 'executor.test.mjs', config });
  const order = [];
  let fixtureCreates = 0;
  let fixtureDisposes = 0;
  let bodyAttempts = 0;
  registry.fixture('resource', async () => {
    fixtureCreates++;
    return { value: { ready: true }, dispose: async () => { fixtureDisposes++; } };
  });
  registry.describe('outer', () => {
    registry.hook('beforeAll', () => { order.push('outer:beforeAll'); });
    registry.hook('beforeEach', (context) => { assert.equal(context.signal.aborted, false); order.push('outer:beforeEach'); });
    registry.hook('afterEach', (context) => { assert.equal(context.signal.aborted, false); order.push('outer:afterEach'); });
    registry.describe('inner', () => {
      registry.hook('beforeEach', () => { order.push('inner:beforeEach'); });
      registry.hook('afterEach', () => { order.push('inner:afterEach'); });
      registry.test('retries once', async (context) => {
        order.push(`body:${++bodyAttempts}`);
        assert.equal((await context.use('resource')).ready, true);
        if (bodyAttempts === 1) throw new Error('transient');
      }, { retries: 1, fixtures: ['resource'] });
      registry.test('expected failure', () => { throw new Error('intentional'); }, { expectedFailure: true });
      registry.test('dynamic skip', (context) => context.skip('later'));
    });
    registry.hook('afterAll', () => { order.push('outer:afterAll'); });
  });
  const events = [];
  const executor = new TestExecutor({
    registry,
    config,
    snapshots: new SnapshotClient({ update: false, records: {} }),
    emit: async (type, payload) => events.push({ type, payload }),
  });
  const result = await executor.run();
  assert.equal(result.total, 3);
  assert.equal(result.passed, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.failed, 0);
  assert.equal(result.flaky, 1);
  assert.equal(result.expectedFailures, 1);
  assert.equal(fixtureCreates, 2);
  assert.equal(fixtureDisposes, 2);
  assert.equal(events.filter((event) => event.type === 'test:retry').length, 1);
  assert.deepEqual(order, [
    'outer:beforeAll',
    'outer:beforeEach', 'inner:beforeEach', 'body:1', 'inner:afterEach', 'outer:afterEach',
    'outer:beforeEach', 'inner:beforeEach', 'body:2', 'inner:afterEach', 'outer:afterEach',
    'outer:beforeEach', 'inner:beforeEach', 'inner:afterEach', 'outer:afterEach',
    'outer:beforeEach', 'inner:beforeEach', 'inner:afterEach', 'outer:afterEach',
    'outer:afterAll',
  ]);
});

test('test timeout aborts the public test signal and is reported structurally', async () => {
  const config = await new ConfigLoader({ cwd: process.cwd() }).load({ config: {
    resources: { detectLeaks: 'off' },
    strictNonBlocking: { mode: 'off' },
    timeouts: { test: 25 },
  } });
  const registry = new DSLRegistry({ file: 'timeout.test.mjs', config });
  let sawAbort = false;
  registry.test('times out', async (context) => {
    await new Promise((resolve) => {
      context.signal.addEventListener('abort', () => { sawAbort = true; resolve(); }, { once: true });
    });
    await new Promise(() => {});
  }, { timeout: 25 });
  const executor = new TestExecutor({ registry, config, snapshots: new SnapshotClient({}), emit: async () => {} });
  const result = await executor.run();
  assert.equal(sawAbort, true);
  assert.equal(result.failed, 1);
  assert.equal(result.tests[0].error.code, 'RNT_TIMEOUT');
});
