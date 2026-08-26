'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ReceiptIntegrity, ReceiptProjector } from '#payment/studio/index.js';

test('order receipt projection is deterministic and verifiable', async () => {
  const integrity = new ReceiptIntegrity({ algorithm: 'sha256' });
  const projector = new ReceiptProjector({ integrity, merchant: { name: 'RawNode' } });
  const receipt = await projector.project({
    id: 'txn-example', status: 'succeeded', amount: 2599, currency: 'USD', provider: 'fake',
  }, { id: 'receipt-example', number: 'RN-EXAMPLE', createdAt: '2026-07-30T00:00:00.000Z' });
  assert.equal(integrity.verify(receipt, { throw: false }).ok, true);
});
