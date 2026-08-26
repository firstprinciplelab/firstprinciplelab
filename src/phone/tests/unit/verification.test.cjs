'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { VerificationManager, MemoryVerificationRepository } = require('../../index.cjs');

test('verification challenges store only a hash, enforce one-time consumption, and count attempts', async () => {
  const repository = new MemoryVerificationRepository();
  const manager = new VerificationManager({ secret: 'verification-test-secret', maxAttempts: 3, ttlMs: 60_000 }, { repository });
  try {
    const challenge = await manager.create({ to: '+15551234567', purpose: 'login', code: '123456', strictPhoneNumbers: true });
    const stored = await repository.get(challenge.id);
    assert.equal(stored.code, undefined);
    assert.notEqual(stored.hash, '123456');

    await assert.rejects(manager.verify(challenge.id, '000000'), (error) => error.code === 'PHONE_VERIFICATION_INVALID');
    const verified = await manager.verify(challenge.id, '123456');
    assert.equal(verified.valid, true);
    await assert.rejects(manager.verify(challenge.id, '123456'), (error) => error.code === 'PHONE_VERIFICATION_CONSUMED');
  } finally {
    await manager.close();
  }
});
