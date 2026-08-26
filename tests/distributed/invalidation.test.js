'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SessionInvalidationBus,
  encodeInvalidationMessage,
  decodeInvalidationMessage,
} from '../../index.js';
import { FakeRedis } from '../fixtures/FakeRedis.js';

const secret = 'invalidation-secret-invalidation-secret';

test('authenticated invalidation rejects tampering and replay-window expiry', () => {
  const message = encodeInvalidationMessage({ nodeId: 'a', event: 'destroy', sessionId: 's1', issuedAt: 1_000, expiresAt: 2_000 }, { secret, replayWindowMs: 1_000 });
  assert.equal(decodeInvalidationMessage(message, { secret, now: 1_500, replayWindowMs: 1_000 })?.sessionId, 's1');
  assert.equal(decodeInvalidationMessage(`${message}x`, { secret, now: 1_500, replayWindowMs: 1_000 }), null);
  assert.equal(decodeInvalidationMessage(message, { secret, now: 2_001, replayWindowMs: 1_000 }), null);
});

test('tenant invalidation propagates once across nodes and suppresses self echoes', async () => {
  const redis = new FakeRedis();
  const left = new SessionInvalidationBus({ pub: redis, sub: redis, nodeId: 'left', secret, requireAuthentication: true });
  const right = new SessionInvalidationBus({ pub: redis, sub: redis, nodeId: 'right', secret, requireAuthentication: true });
  let leftCount = 0;
  let rightCount = 0;
  let tenant = null;
  left.onInvalidate(() => { leftCount++; });
  right.onInvalidate((message) => { rightCount++; tenant = message.tenantId; });
  await left.start();
  await right.start();
  try {
    await left.publishTenantInvalidation('tenant-1');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(leftCount, 0);
    assert.equal(rightCount, 1);
    assert.equal(tenant, 'tenant-1');
  } finally {
    await left.stop();
    await right.stop();
  }
});
