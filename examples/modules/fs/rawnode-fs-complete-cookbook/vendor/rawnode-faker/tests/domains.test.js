'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker } from '../src/index.js';

test('profiles are generated per call and internally coherent', () => {
  const faker = createFaker({ seed: 'profiles' });
  try {
    const one = faker.profile.user();
    const two = faker.profile.user();
    assert.notDeepEqual(one, two);
    assert.match(one.email, new RegExp(`^${one.firstName.toLowerCase()}\\.${one.lastName.toLowerCase().replace(/[^a-z]/g, '')}`));
    assert.equal(one.age, faker.date.age(one.birthday));
    assert.equal(one.address.formatted.includes(one.address.city), true);
    assert.equal(one.synthetic, true);
  } finally { faker.close(); }
});

test('commerce totals and finance values are coherent and synthetic', () => {
  const faker = createFaker({ seed: 'commerce' });
  try {
    const order = faker.commerce.order({ status: 'paid' });
    const itemSubtotal = Math.round(order.items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
    assert.equal(order.subtotal, itemSubtotal);
    assert.equal(order.total, Math.round((order.subtotal + order.shipping + order.tax) * 100) / 100);
    assert.match(faker.finance.accountNumber(), /^TEST-/);
    assert.match(faker.finance.creditCard(), /^TEST /);
    assert.equal(faker.finance.testCard().synthetic, true);
  } finally { faker.close(); }
});

test('profile builder is fluent and derives work email from company', () => {
  const faker = createFaker({ seed: 'builder' });
  try {
    const profile = faker.profileBuilder()
      .withId()
      .withName()
      .withCompanyDetails()
      .withEmail()
      .withBirthday({ minAge: 25, maxAge: 30 })
      .build();
    assert.ok(profile.id);
    assert.ok(profile.company.domain);
    assert.ok(profile.workEmail.endsWith(`@${profile.company.domain}`));
    assert.ok(profile.age >= 24 && profile.age <= 30);
  } finally { faker.close(); }
});
