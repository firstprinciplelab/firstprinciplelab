'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOptimisticManager } from '../../resources/assets/js/live/optimistic/LiveOptimisticManager.js';

test('optimistic transactions require reversible state and rollback deterministically', async () => {
  let value = 0;
  const manager = new LiveOptimisticManager({ defaultTimeoutMs: 0 });
  await manager.begin({ operationId: 'op-1', apply: () => { value = 1; }, rollback: () => { value = 0; } });
  assert.equal(value, 1);
  await manager.rollback('op-1', new Error('rejected'));
  assert.equal(value, 0);
  assert.equal(manager.get('op-1'), null);
  await assert.rejects(manager.begin({ operationId: 'op-2', apply() {} }), /rollback/);
  await manager.close();
});
