'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Money, PaymentValidationError } from '../../index.mjs';

test('Money uses integer minor units, currency normalization, and safe arithmetic', () => {
  const subtotal = Money.usd(1_050);
  const tax = Money.of(84, 'usd');
  const total = subtotal.add(tax);
  assert.equal(total.amountMinor, 1_134);
  assert.equal(total.currency, 'USD');
  assert.equal(total.toMajorString(), '11.34');
  assert.equal(total.subtract(tax).equals(subtotal), true);
});

test('Money supports zero-decimal and large bigint values', () => {
  assert.equal(Money.of(500, 'JPY').toMajorString(), '500');
  const large = Money.of(9_007_199_254_740_993n, 'USD');
  assert.equal(large.toJSON().amountMinor, '9007199254740993');
  assert.throws(() => large.toMinorNumber(), PaymentValidationError);
});

test('Money rejects floating-point minor units and invalid currencies', () => {
  assert.throws(() => Money.of(10.5, 'USD'), PaymentValidationError);
  assert.throws(() => Money.of(100, 'US'), PaymentValidationError);
});
