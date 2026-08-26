'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { expect } from 'rawnode-test';
import { MockSandbox, FakeClock } from 'rawnode-test/mocking';
import { runWithExecutionContext } from '../../src/runtime/ExecutionContext.mjs';

test('deep equality supports nested asymmetric matchers and cyclic collections', () => {
  const actual = { user: { id: 7, name: 'Ada' }, tags: new Set(['admin', 'author']) };
  expect(actual).toEqual({
    user: { id: expect.any(Number), name: expect.stringMatching(/^Ad/) },
    tags: new Set(['author', 'admin']),
  });
  const left = { name: 'cycle' };
  const right = { name: 'cycle' };
  left.self = left;
  right.self = right;
  expect(left).toEqual(right);
  expect(new Map([[{ id: 1 }, { ok: true }]])).toEqual(new Map([[{ id: 1 }, { ok: true }]]));
});

test('custom async matchers and soft assertions are accounted for', async () => {
  expect.extend({
    async toEventuallyEqual(actual, expected) {
      return { pass: (await actual) === expected, message: () => 'eventual mismatch' };
    },
  });
  const context = { assertions: { count: 0, expected: null, requireAny: false, softFailures: [] } };
  await runWithExecutionContext(context, async () => {
    await expect(Promise.resolve(4)).toEventuallyEqual(4);
    expect.soft(1).toBe(2);
  });
  assert.equal(context.assertions.count, 2);
  assert.equal(context.assertions.softFailures.length, 1);
});

test('mock sandbox tracks calls, one-shot behavior, spies, and restoration', async () => {
  const sandbox = new MockSandbox();
  const fn = sandbox.fn((value) => value * 2).mockReturnValueOnce(9);
  assert.equal(fn(2), 9);
  assert.equal(fn(3), 6);
  assert.deepEqual(fn.mock.calls, [[2], [3]]);
  const target = { value: 3, method(input) { return this.value + input; } };
  const spy = sandbox.spyOn(target, 'method');
  assert.equal(target.method(4), 7);
  assert.equal(spy.mock.calls.length, 1);
  sandbox.restoreAllMocks();
  assert.equal(target.method(1), 4);
  sandbox.dispose();
});

test('virtual clock orders timers deterministically and restores globals', async () => {
  const realNow = Date.now;
  const clock = new FakeClock({ now: 1000 }).install();
  try {
    const order = [];
    setTimeout(() => order.push('late'), 20);
    setTimeout(() => order.push('early'), 5);
    const interval = setInterval(() => order.push('interval'), 10);
    assert.equal(Date.now(), 1000);
    clock.tick(10);
    assert.deepEqual(order, ['early', 'interval']);
    clock.tick(10);
    assert.deepEqual(order, ['early', 'interval', 'late', 'interval']);
    clearInterval(interval);
  } finally {
    clock.restore();
  }
  assert.equal(Date.now, realNow);
});

test('mock sandbox setSystemTime preserves pending timer delays', () => {
  const sandbox = new MockSandbox();
  const clock = sandbox.useFakeTimers({ now: 100 });
  try {
    let fired = false;
    setTimeout(() => { fired = true; }, 10);
    sandbox.setSystemTime(1000);
    assert.equal(Date.now(), 1000);
    clock.tick(9);
    assert.equal(fired, false);
    clock.tick(1);
    assert.equal(fired, true);
  } finally {
    sandbox.dispose();
  }
});
