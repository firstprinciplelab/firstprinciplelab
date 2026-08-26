'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RecordingProvider, LegacyRecordingProvider, phoneOptions } = require('../helpers.cjs');

test('custom modern providers bypass built-in schemas and are fully routable', async () => {
  const provider = new RecordingProvider({ name: 'satellite' });
  const phone = new Phone(phoneOptions(provider));
  try {
    const result = await phone.sendDetailed({ to: '+15551234567', message: 'custom' });
    assert.equal(result.provider, 'satellite');
    assert.equal(provider.calls.length, 1);
  } finally {
    await phone.close();
  }
});

test('legacy custom providers exposing sendSMS are adapted automatically', async () => {
  const provider = new LegacyRecordingProvider({ name: 'legacy-gateway' });
  const phone = new Phone(phoneOptions(provider));
  try {
    const result = await phone.sendSMS({ to: '+15551234567', message: 'adapt me' });
    assert.equal(result.sid, 'legacy-gateway-1');
    assert.equal(provider.calls.length, 1);
  } finally {
    await phone.close();
  }
});
