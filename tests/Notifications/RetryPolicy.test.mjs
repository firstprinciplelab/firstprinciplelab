'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RetryPolicy from '../../app/Notifications/Outbox/RetryPolicy.js';

test('retry policy uses bounded exponential backoff', () => {
  const policy = new RetryPolicy({ maxAttempts: 4, baseDelayMs: 100, maxDelayMs: 500, jitter: 0, random: () => 0.5 });
  assert.equal(policy.delay(1), 100);
  assert.equal(policy.delay(2), 200);
  assert.equal(policy.delay(3), 400);
  assert.equal(policy.delay(4), 500);
  assert.equal(policy.exhausted(3), false);
  assert.equal(policy.exhausted(4), true);
});
