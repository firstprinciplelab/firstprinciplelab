'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');

test('a metrics callback failure cannot resend through fallback after provider acceptance', async () => {
  const primary = new RecordingProvider({ name: 'primary' });
  const fallback = new RecordingProvider({ name: 'fallback' });
  const phone = new Phone(phoneOptions([primary, fallback], {
    metricsUpdateCallback: async () => { throw new Error('dashboard unavailable'); },
  }));
  try {
    const raw = await phone.sendSMS({ to: '+15551234567', message: 'only once' });
    assert.equal(raw.id, 'primary-1');
    assert.equal(primary.calls.length, 1);
    assert.equal(fallback.calls.length, 0);
    assert.equal(phone.metrics().hookFailures, 1);
  } finally {
    await phone.close();
  }
});

test('a success hook failure cannot resend through fallback after provider acceptance', async () => {
  const primary = new RecordingProvider({ name: 'primary' });
  const fallback = new RecordingProvider({ name: 'fallback' });
  const phone = new Phone(phoneOptions([primary, fallback], {
    onSuccess: () => { throw new Error('listener failed'); },
  }));
  try {
    await phone.sendDetailed({ to: '+15551234567', message: 'still only once' });
    assert.equal(primary.calls.length, 1);
    assert.equal(fallback.calls.length, 0);
  } finally {
    await phone.close();
  }
});
