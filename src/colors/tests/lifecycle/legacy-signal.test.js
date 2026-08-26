'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { SignalManager } from '../../src/terminal/SignalManager.js';
import {
  legacyLifecycleSnapshot,
  registerLegacyController,
  registerLegacyProcessCleanup,
} from '../../src/terminal/legacy.js';

test('legacy controllers share the central signal manager and remain disposable', () => {
  const previousExitCode = process.exitCode;
  const before = SignalManager.snapshot(['SIGINT']).SIGINT;
  let stops = 0;
  const controller = {
    start() { return this; },
    stop() { stops++; return this; },
  };
  const dispose = registerLegacyController(controller);

  try {
    assert.equal(SignalManager.snapshot(['SIGINT']).SIGINT, before + 1);
    SignalManager.dispatch('SIGINT');
    assert.equal(stops, 1);
    assert.equal(process.exitCode, 130);
    assert.equal(SignalManager.snapshot(['SIGINT']).SIGINT, before);

    controller.start();
    assert.equal(SignalManager.snapshot(['SIGINT']).SIGINT, before + 1);
    controller.stop();
    assert.equal(stops, 2);
    assert.equal(SignalManager.snapshot(['SIGINT']).SIGINT, before);
  } finally {
    dispose();
    process.exitCode = previousExitCode;
  }

  assert.equal(SignalManager.snapshot(['SIGINT']).SIGINT, before);
});

test('manual stop unregisters legacy cleanup immediately', () => {
  const before = legacyLifecycleSnapshot().signals.SIGINT;
  const controller = { stop() {} };
  registerLegacyController(controller);
  assert.equal(legacyLifecycleSnapshot().signals.SIGINT, before + 1);
  controller.stop();
  assert.equal(legacyLifecycleSnapshot().signals.SIGINT, before);
});

test('legacy process cleanup uses one shared process monitor', () => {
  const before = legacyLifecycleSnapshot();
  const uncaughtBefore = process.listenerCount('uncaughtExceptionMonitor');
  const exitBefore = process.listenerCount('exit');

  const offOne = registerLegacyProcessCleanup(() => {});
  const offTwo = registerLegacyProcessCleanup(() => {});

  const after = legacyLifecycleSnapshot();
  assert.equal(after.processCleanups, before.processCleanups + 2);
  assert.ok(process.listenerCount('uncaughtExceptionMonitor') <= uncaughtBefore + 1);
  assert.ok(process.listenerCount('exit') <= exitBefore + 1);

  offOne();
  offTwo();
  assert.equal(legacyLifecycleSnapshot().processCleanups, before.processCleanups);
});
