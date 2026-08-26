'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { LegacyRecordingProvider, phoneOptions } = require('../helpers.cjs');

test('CommonJS default export remains constructible and sendSMS returns the raw provider response', async () => {
  const provider = new LegacyRecordingProvider({ name: 'legacy' });
  const phone = new Phone(phoneOptions(provider));
  try {
    const result = await phone.sendSMS({ to: '+15551234567', message: 'hello' });
    assert.deepEqual(result, { sid: 'legacy-1', to: '+15551234567', body: 'hello' });
    assert.equal(provider.calls.length, 1);
    assert.equal(phone.defaultProvider, 'legacy');
    assert.deepEqual(phone.fallbackChain, ['legacy']);
    assert.equal(typeof phone._sendSMS, 'function');
    assert.equal(typeof phone._attemptSend, 'function');
  } finally {
    await phone.close();
  }
});

test('legacy convenience helpers preserve their exact messages and allow additive options', async () => {
  const provider = new LegacyRecordingProvider({ name: 'legacy' });
  const phone = new Phone(phoneOptions(provider));
  try {
    await phone.sendRegistrationSMS('+15550000001', '111111', { clientReference: 'registration' });
    await phone.sendVerificationSMS('+15550000002', '222222');
    await phone.sendPasswordResetSMS('+15550000003', '333333');
    await phone.sendNotificationSMS('+15550000004', 'Your report is ready');
    await phone.sendInvoiceSMS('+15550000005', 'INV-42, $25.00');

    assert.deepEqual(provider.calls.map((entry) => entry.message), [
      'Welcome! Your registration code is 111111.',
      'Your verification code is 222222.',
      'Your password reset code is 333333.',
      'Notification: Your report is ready',
      'Your invoice details: INV-42, $25.00',
    ]);
    assert.equal(provider.calls[0].options.clientReference, 'registration');
  } finally {
    await phone.close();
  }
});

test('delivery receipt callback remains supported', async () => {
  const provider = new LegacyRecordingProvider({ name: 'legacy' });
  const phone = new Phone(phoneOptions(provider));
  let payload = null;
  phone.registerDeliveryReceiptHandler((value) => { payload = value; });
  try {
    const receipt = { id: 'receipt-1', messageId: 'provider-1', status: 'delivered' };
    const processed = await phone.processDeliveryReceipt(receipt);
    assert.equal(payload, receipt);
    assert.equal(processed.duplicate, false);
    assert.equal(processed.receipt.status, 'delivered');
  } finally {
    await phone.close();
  }
});
