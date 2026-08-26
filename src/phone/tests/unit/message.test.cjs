'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PhoneMessage, SegmentCounter, PhoneValidationError } = require('../../index.cjs');

const security = {
  maxMessageBytes: 64 * 1024,
  maxSegments: 100,
  maxMedia: 10,
  maxMediaUrlBytes: 4096,
  allowedMediaProtocols: ['https:', 'http:'],
  allowHttpMediaInDevelopment: true,
  blockPrivateMediaHosts: false,
};

test('message normalization preserves compatibility aliases and calculates GSM-7 segments', () => {
  const message = new PhoneMessage({
    to: '+1 (555) 123-4567',
    body: 'A'.repeat(161),
    media: ['https://cdn.example.test/a.jpg'],
    scheduleAt: Date.now() + 1000,
  }, { strictPhoneNumbers: false, security });

  assert.equal(message.to, '+15551234567');
  assert.equal(message.text.length, 161);
  assert.equal(message.encoding.encoding, 'GSM-7');
  assert.equal(message.encoding.segments, 2);
  assert.equal(message.isMms, true);
  assert.equal(message.mediaUrls.length, 1);
  assert.ok(message.scheduleTime > Date.now());
});

test('Unicode messages are detected and segmented using UCS-2 limits', () => {
  const result = SegmentCounter.countSegments('🙂'.repeat(36));
  assert.equal(result.unicode, true);
  assert.equal(result.encoding, 'UCS-2');
  assert.equal(result.segments, 2);
});

test('strict validation rejects non-E.164 destinations', () => {
  assert.throws(() => new PhoneMessage({ to: '555-1234', message: 'hello' }, {
    strictPhoneNumbers: true,
    security,
  }), (error) => error instanceof PhoneValidationError || error.code === 'PHONE_VALIDATION_ERROR');
});

test('message segment limits are enforced before provider execution', () => {
  assert.throws(() => new PhoneMessage({ to: '+15551234567', message: 'A'.repeat(400) }, {
    strictPhoneNumbers: true,
    security: { ...security, maxSegments: 1 },
  }), (error) => error.code === 'PHONE_TOO_MANY_SEGMENTS');
});
