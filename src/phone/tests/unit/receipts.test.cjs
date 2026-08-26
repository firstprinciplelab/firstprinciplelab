'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ReceiptProcessor, MemoryReceiptStore } = require('../../index.cjs');

test('receipt processing is idempotent and status transitions are monotonic', async () => {
  const store = new MemoryReceiptStore();
  const processor = new ReceiptProcessor({}, { store, providers: new Map() });
  try {
    const sent = await processor.process('custom', { eventId: 'e1', messageId: 'm1', status: 'sent' });
    assert.equal(sent.transition.applied, true);

    const duplicate = await processor.process('custom', { eventId: 'e1', messageId: 'm1', status: 'sent' });
    assert.equal(duplicate.duplicate, true);

    const delivered = await processor.process('custom', { eventId: 'e2', messageId: 'm1', status: 'delivered' });
    assert.equal(delivered.transition.applied, true);
    assert.equal(delivered.transition.state.status, 'delivered');

    const regression = await processor.process('custom', { eventId: 'e3', messageId: 'm1', status: 'queued' });
    assert.equal(regression.transition.applied, false);
    assert.equal(regression.transition.reason, 'non_monotonic');
  } finally {
    await processor.close();
  }
});
