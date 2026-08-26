'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import UserCacheObserver from '#app/Cache/Observers/UserCacheObserver.js';

test('User cache observer is post-commit and bounded', () => {
  const definition = UserCacheObserver.describe();
  assert.equal(definition.afterCommit, true);
  assert.deepEqual(definition.caches, ['user-profile']);
});
