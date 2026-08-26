'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker, RandomEngine } from '../src/index.js';

test('seeded instances are reproducible and isolated', () => {
  const a = createFaker({ seed: 'suite-a' });
  const b = createFaker({ seed: 'suite-a' });
  const c = createFaker({ seed: 'suite-b' });
  try {
    assert.equal(a.randomEngine.mode, 'deterministic');
    const seqA = [a.name.fullName(), a.internet.email(), a.address.fullAddress(), a.uuid()];
    const seqB = [b.name.fullName(), b.internet.email(), b.address.fullAddress(), b.uuid()];
    const seqC = [c.name.fullName(), c.internet.email(), c.address.fullAddress(), c.uuid()];
    assert.deepEqual(seqA, seqB);
    assert.notDeepEqual(seqA, seqC);
  } finally { a.close(); b.close(); c.close(); }
});

test('random engine snapshot restores exact continuation', () => {
  const engine = new RandomEngine({ seed: 'snapshot', mode: 'deterministic' });
  engine.int(0, 1000);
  const snapshot = engine.snapshot();
  const expected = [engine.int(0, 1000), engine.uuid({ secure: false }), engine.string(12)];
  engine.restore(snapshot);
  assert.deepEqual([engine.int(0, 1000), engine.uuid({ secure: false }), engine.string(12)], expected);
});

test('withSeed returns a deterministic scoped instance without mutating parent', () => {
  const parent = createFaker({ seed: 'parent' });
  try {
    const before = parent.randomEngine.snapshot();
    const first = parent.withSeed('child').profile.user();
    const second = parent.withSeed('child').profile.user();
    assert.deepEqual(first, second);
    assert.deepEqual(parent.randomEngine.snapshot(), before);
  } finally { parent.close(); }
});

test('legacy-compatible primary methods remain available', () => {
  const faker = createFaker({ seed: 42 });
  try {
    assert.equal(typeof faker.name.firstName(), 'string');
    assert.equal(typeof faker.address.postalCode(), 'string');
    assert.match(faker.internet.email(), /@/);
    assert.equal(typeof faker.lorem.text(), 'string');
    assert.ok(faker.date.birthday() instanceof Date);
    assert.equal(typeof faker.business.companyName(), 'string');
    assert.equal(typeof faker.finance.creditCard(), 'string');
    assert.equal(typeof faker.random.int(1, 3), 'number');
    assert.equal(faker.datatype.null(), null);
    assert.match(faker.uuid(), /^[0-9a-f-]{36}$/);
  } finally { faker.close(); }
});
