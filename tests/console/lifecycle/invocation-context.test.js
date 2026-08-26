'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowsBackgroundAutoStart,
  allowsBackgroundStart,
  allowsTransportAutoStart,
  allowsTransportStart,
  assertBackgroundStartAllowed,
  assertTransportStartAllowed,
  clearApplicationInvocationContext,
  currentInvocationContext,
  installApplicationInvocationContext,
  runOutsideInvocationContext,
  runWithInvocationContext,
} from '../../../src/foundation/lifecycle/InvocationContext.js';

test('invocation policy propagates across async boundaries and nests safely', async () => {
  await runWithInvocationContext({
    kind: 'console', command: 'live:doctor', profile: 'application',
    allowTransportStart: false, allowBackgroundStart: false,
  }, async () => {
    await Promise.resolve();
    assert.equal(currentInvocationContext().command, 'live:doctor');
    assert.equal(allowsTransportStart(), false);
    assert.equal(allowsTransportAutoStart(), false);
    assert.equal(allowsBackgroundStart(), false);
    assert.equal(allowsBackgroundAutoStart(), false);
    assert.throws(() => assertTransportStartAllowed(null, 'test.listen'), { code: 'RUNTIME_START_DENIED' });
    assert.throws(() => assertBackgroundStartAllowed(null, 'test.watch'), { code: 'RUNTIME_START_DENIED' });

    await runWithInvocationContext({ command: 'inner', allowBackgroundStart: true }, async () => {
      assert.equal(currentInvocationContext().command, 'inner');
      assert.equal(allowsTransportStart(), false);
      assert.equal(allowsBackgroundStart(), true);
    });

    assert.equal(currentInvocationContext().command, 'live:doctor');
  });
  assert.equal(currentInvocationContext(), null);
});

test('application fallback carries policy outside short-lived async scopes', async () => {
  const app = {};
  assert.equal(installApplicationInvocationContext(app, {
    kind: 'console', command: 'serve', profile: 'full', processMode: 'long-running',
    allowTransportStart: true, allowBackgroundStart: true,
  }), true);
  assert.equal(currentInvocationContext(app).command, 'serve');
  assert.equal(allowsTransportStart(app), true);

  await runOutsideInvocationContext(async () => {
    assert.equal(currentInvocationContext(), null);
    assert.equal(currentInvocationContext(app).command, 'serve');
  });

  assert.equal(clearApplicationInvocationContext(app), true);
  assert.equal(currentInvocationContext(app), null);
});
