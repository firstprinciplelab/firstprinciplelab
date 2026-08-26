'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorRateLimiter } from 'rawnode/editor';

test('rate limiter scopes counters by tenant, actor, and action and exposes reset time', () => {
  const limiter = new EditorRateLimiter({ enabled: true, max: 2, windowMs: 60000, maxKeys: 100 });
  const context = { tenantId: 'tenant-a', actorId: 'actor-a' };
  assert.equal(limiter.consume('editor.document.update', context).remaining, 1);
  assert.equal(limiter.consume('editor.document.update', context).remaining, 0);
  assert.throws(() => limiter.consume('editor.document.update', context), (error) => error?.code === 'EDITOR_RATE_LIMITED' && Number.isFinite(error?.details?.resetAt));
  assert.equal(limiter.consume('editor.document.view', context).allowed, true);
  assert.equal(limiter.consume('editor.document.update', { tenantId: 'tenant-b', actorId: 'actor-a' }).allowed, true);
  limiter.clear();
});
