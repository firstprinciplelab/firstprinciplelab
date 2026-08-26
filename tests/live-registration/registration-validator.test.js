'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import RegistrationValidator from '../../app/Validators/Auth/RegistrationValidator.js';

const VALID = Object.freeze({
  first_name: 'Ada',
  last_name: 'Lovelace',
  username: 'ada.lovelace',
  email: 'ADA@EXAMPLE.COM',
  phone: '+1 801 555 0100',
  country: 'United States',
  password: 'StrongPassword9',
  password_confirmation: 'StrongPassword9',
  terms: true,
});

test('canonical Validator accepts and normalizes a valid registration', async () => {
  const validator = new RegistrationValidator();
  try {
    const result = await validator.validate(VALID);
    assert.equal(result.ok, true);
    assert.equal(result.data.email, 'ada@example.com');
    assert.equal(result.data.username, 'ada.lovelace');
    assert.equal(result.data.password, VALID.password);
  } finally {
    await validator.close();
  }
});

test('canonical Validator rejects confirmation, complexity, email, and terms failures', async () => {
  const validator = new RegistrationValidator();
  try {
    const result = await validator.validate({
      ...VALID,
      email: 'invalid',
      password: 'weak',
      password_confirmation: 'different',
      terms: false,
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.email);
    assert.ok(result.errors.password);
    assert.ok(result.errors.terms);
  } finally {
    await validator.close();
  }
});
