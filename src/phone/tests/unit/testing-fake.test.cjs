'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { createPhoneFake } = require('../../testing.cjs');

test('Phone.fake provides Laravel-like message assertions without network I/O', async () => {
  const fake = Phone.fake();
  try {
    await fake.sendSMS({ to: '+15551234567', message: 'fake' });
    fake.assertSent((message) => message.to === '+15551234567' && message.text === 'fake');
    assert.equal(fake.sent().length, 1);
    fake.reset().assertNothingSent();
  } finally {
    await fake.close();
  }
});

test('createPhoneFake helper is exported from the testing entry', async () => {
  const fake = createPhoneFake();
  try {
    await fake.sendSMS({ to: '+15551234567', message: 'helper' });
    assert.equal(fake.sent().length, 1);
  } finally {
    await fake.close();
  }
});
