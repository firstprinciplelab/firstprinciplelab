'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOfflineCoordinator } from '../../resources/assets/js/live/offline/LiveOfflineCoordinator.js';

function memoryStorage() { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) }; }

test('offline actions are policy-gated, persistent, and reconciled by operation ID', async () => {
  const coordinator = new LiveOfflineCoordinator({ storage: memoryStorage(), maxEntries: 10 });
  coordinator.online = false;
  assert.throws(() => coordinator.admit({ operationId: 'unsafe' }, { policy: 'queue' }), /idempotent/);
  const admission = coordinator.admit({ operationId: 'safe', componentId: 'counter', action: 'increment', params: [1], idempotent: true }, { policy: 'queue' });
  assert.equal(admission.queued, true);
  assert.equal(coordinator.snapshot().entries.length, 1);
  coordinator.online = true;
  const replayed = await coordinator.reconcile({ status: async () => ({ state: 'not-found' }), replay: async (record) => ({ state: 'acknowledged', operationId: record.operationId }) });
  assert.equal(replayed.replayed, 1);
  assert.equal(replayed.retained, 1);
  const settled = await coordinator.reconcile({ status: async () => ({ state: 'acknowledged', result: { count: 1 } }), replay: async () => { throw new Error('should not replay settled operation'); } });
  assert.equal(settled.retained, 0);
  assert.equal(coordinator.snapshot().entries.length, 0);
  coordinator.close();
});
