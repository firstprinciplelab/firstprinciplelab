'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EncryptionKeyring, PaymentRedactor, PaymentValidationError, PaymentValidator } from '../../index.mjs';

test('redactor removes nested credentials while preserving useful metadata', () => {
  const redactor = new PaymentRedactor();
  const value = redactor.redact({
    authorization: 'Bearer secret',
    provider: 'stripe',
    nested: { apiKey: 'key', customerId: 'cus_1', source: 'tok_visa' },
  });
  assert.equal(value.authorization, '[REDACTED]');
  assert.equal(value.nested.apiKey, '[REDACTED]');
  assert.equal(value.nested.source, '[REDACTED]');
  assert.equal(value.nested.customerId, 'cus_1');
});

test('AES-256-GCM keyring authenticates ciphertext and supports associated data', () => {
  const keyring = new EncryptionKeyring({ key: Buffer.alloc(32, 7), keyId: '2026-07' });
  const token = keyring.encrypt('sensitive-reference', { aad: 'tenant-1' });
  assert.equal(keyring.decrypt(token, { aad: 'tenant-1' }), 'sensitive-reference');
  const parts = token.split('.');
  const index = Math.max(0, Math.floor(parts[4].length / 2));
  const replacement = parts[4][index] === 'A' ? 'B' : 'A';
  parts[4] = `${parts[4].slice(0, index)}${replacement}${parts[4].slice(index + 1)}`;
  assert.throws(() => keyring.decrypt(parts.join('.'), { aad: 'tenant-1' }), PaymentValidationError);
});

test('validator rejects raw card fields and normalizes currency safely', () => {
  const validator = new PaymentValidator({ rejectRawCardData: true });
  const valid = validator.validate('payments.create', { amount: 100, currency: 'usd', metadata: { order: '1' } });
  assert.equal(valid.value.currency, 'USD');
  assert.throws(
    () => validator.validate('payments.create', { amount: 100, currency: 'USD', cardNumber: '4111111111111111' }),
    PaymentValidationError,
  );
});
