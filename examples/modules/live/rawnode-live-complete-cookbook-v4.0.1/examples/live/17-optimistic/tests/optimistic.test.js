'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOptimisticManager } from '#rawnode-live/browser';

test('optimistic manager commits and rolls back reversible transactions', async () => {
  let value = 0;
  const manager = new LiveOptimisticManager({ timeoutMs: 0 });
  await manager.begin({ operationId: 'ok', apply: () => value++, rollback: () => value-- });
  assert.equal(await manager.commit('ok', { value: 1 }), true);
  assert.equal(value, 1);
  assert.equal(manager.get('ok'), null, 'terminal transactions are removed');
  await manager.begin({ operationId: 'bad', apply: () => value++, rollback: () => value-- });
  assert.equal(await manager.rollback('bad', new Error('rejected')), true);
  assert.equal(value, 1);
  assert.equal(manager.get('bad'), null, 'rolled-back transactions are removed');
  assert.deepEqual(manager.snapshot(), []);
  await manager.close();
});
