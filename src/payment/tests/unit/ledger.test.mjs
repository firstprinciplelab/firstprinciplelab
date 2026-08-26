'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryLedgerStore, PaymentLedger } from '../../index.mjs';

test('ledger maintains a per-tenant tamper-evident hash chain', async () => {
  const store = new MemoryLedgerStore();
  const ledger = new PaymentLedger(store, { strict: true });
  await ledger.append({ tenantId: 'tenant-a', operationId: 'op-1', type: 'charge', amountMinor: 100, currency: 'USD' });
  await ledger.append({ tenantId: 'tenant-a', operationId: 'op-2', type: 'refund', amountMinor: 25, currency: 'USD' });
  const valid = await ledger.verify({ tenantId: 'tenant-a' });
  assert.equal(valid.ok, true);
  assert.equal(valid.count, 2);

  store.entries[1].amountMinor = 24;
  const tampered = await ledger.verify({ tenantId: 'tenant-a' });
  assert.equal(tampered.ok, false);
  assert.ok(tampered.failures.some((failure) => failure.code === 'HASH_MISMATCH'));
});
