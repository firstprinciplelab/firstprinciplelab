'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LiveOperationLedger,
  LiveOperationConflictError,
} from '../../src/live/src/vnext/delivery/LiveOperationLedger.js';
import { LIVE_DELIVERY_STATE } from '../../src/live/src/protocol/LiveProtocol.js';

test('operation ledger deduplicates matching input and rejects identity reuse', () => {
  const ledger = new LiveOperationLedger({ maxEntries: 8, ttlMs: 10_000 });
  const first = ledger.admit({ operationId: 'legacy-a1', input: { action: 'save', value: 1 } });
  assert.equal(first.duplicate, false);
  ledger.transition('legacy-a1', LIVE_DELIVERY_STATE.QUEUED);
  ledger.transition('legacy-a1', LIVE_DELIVERY_STATE.ACCEPTED);
  ledger.commit('legacy-a1', { html: '<div>saved</div>', revision: 2 });

  const duplicate = ledger.admit({ operationId: 'legacy-a1', input: { action: 'save', value: 1 } });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.record.state, LIVE_DELIVERY_STATE.ACKNOWLEDGED);
  assert.equal(duplicate.record.result.revision, 2);

  assert.throws(
    () => ledger.admit({ operationId: 'legacy-a1', input: { action: 'save', value: 2 } }),
    (error) => error instanceof LiveOperationConflictError && error.code === 'LIVE_IDEMPOTENCY_KEY_REUSED',
  );
});

test('operation ledger is TTL and count bounded', () => {
  let now = 1_000;
  const ledger = new LiveOperationLedger({ maxEntries: 2, ttlMs: 1_000, clock: () => now });
  ledger.admit({ operationId: 'op-one', input: 1 });
  ledger.admit({ operationId: 'op-two', input: 2 });
  ledger.admit({ operationId: 'op-three', input: 3 });
  assert.equal(ledger.snapshot().entries, 2);
  assert.equal(ledger.get('op-one'), null);

  now += 1_001;
  ledger.prune();
  assert.equal(ledger.snapshot().entries, 0);
});

test('duplicate touches refresh expiry order for constant-time front pruning', () => {
  let now = 0;
  const ledger = new LiveOperationLedger({ maxEntries: 8, ttlMs: 1_000, clock: () => now });
  ledger.admit({ operationId: 'touch-a', input: { value: 1 } });
  now = 500;
  ledger.admit({ operationId: 'touch-b', input: { value: 2 } });
  now = 900;
  ledger.admit({ operationId: 'touch-a', input: { value: 1 } });

  now = 1_501;
  ledger.prune();
  assert.equal(ledger.get('touch-b'), null);
  assert.equal(ledger.get('touch-a')?.operationId, 'touch-a');
});
