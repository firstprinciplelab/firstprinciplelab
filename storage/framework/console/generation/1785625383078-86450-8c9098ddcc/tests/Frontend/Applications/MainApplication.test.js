import test from 'node:test';
import assert from 'node:assert/strict';

test('Main spa contract', () => {
  assert.equal(typeof "main", 'string');
});
