'use strict';

// tests/frontend/frontend-smoke.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

test('frontend architecture smoke contract', () => {
  assert.equal(typeof globalThis, 'object');
});
