'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('fluent builder composes provider, idempotency, metadata, media, and detailed delivery', async () => {
  const provider = new RecordingProvider({ name: 'primary' });
  const phone = new Phone(phoneOptions(provider));
  try {
    const result = await phone
      .to('+15551234567')
      .text('Fluent hello')
      .via('primary')
      .idempotent('fluent:1')
      .reference('client-42')
      .tenant('tenant-a')
      .locale('en-US')
      .tag('transactional', 'welcome')
      .meta({ orderId: 42 })
      .sendDetailed();

    assert.equal(result.provider, 'primary');
    assert.equal(provider.calls.length, 1);
    const message = provider.calls[0].message;
    assert.equal(message.clientReference, 'client-42');
    assert.equal(message.tenantId, 'tenant-a');
    assert.deepEqual(message.tags, ['transactional', 'welcome']);
    assert.equal(message.metadata.orderId, 42);
  } finally {
    await phone.close();
  }
});
