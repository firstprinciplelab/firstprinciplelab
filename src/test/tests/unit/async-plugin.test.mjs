'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { withTimeout } from '../../src/internal/async.mjs';
import { TestApplication } from 'rawnode-test';

const never = () => new Promise(() => {});

test('withTimeout responds to external cancellation even when no timeout is configured', async () => {
  const controller = new AbortController();
  const expected = Object.assign(new Error('cancelled by test'), { code: 'TEST_CANCEL' });
  const running = withTimeout(never, 0, { signal: controller.signal });
  queueMicrotask(() => controller.abort(expected));
  await assert.rejects(running, (error) => error === expected);
});

test('withTimeout aborts the task-visible controller with the timeout failure', async () => {
  const controller = new AbortController();
  let visibleSignal;
  await assert.rejects(
    withTimeout(async (signal) => {
      visibleSignal = signal;
      await never();
    }, 5, { controller }),
    (error) => error?.code === 'RNT_TIMEOUT',
  );
  assert.equal(visibleSignal, controller.signal);
  assert.equal(controller.signal.aborted, true);
  assert.equal(controller.signal.reason?.code, 'RNT_TIMEOUT');
});

test('plugin install/boot/dispose lifecycle is transactional and exposes compatibility aliases', async () => {
  const calls = [];
  let contextSeen;
  const plugin = {
    name: 'lifecycle-test',
    apiVersion: 1,
    install(context) {
      contextSeen = context;
      calls.push('install');
      context.onDispose(() => calls.push('tracked-cleanup'));
      return { dispose() { calls.push('returned-dispose'); } };
    },
    boot() { calls.push('boot'); },
  };
  const app = await TestApplication.create({
    config: { reporters: ['silent'], plugins: [plugin], include: [], roots: [] },
  });
  try {
    assert.deepEqual(calls, ['install', 'boot']);
    assert.equal(contextSeen.app, app);
    assert.equal(contextSeen.application, app);
    assert.equal(contextSeen.addCleanup, contextSeen.onDispose);
  } finally {
    await app.close();
  }
  assert.deepEqual(calls, ['install', 'boot', 'returned-dispose', 'tracked-cleanup']);
});
