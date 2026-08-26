'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import UserProfileCache from '#app/Cache/Definitions/Auth/UserProfileCache.js';

test('UserProfile cache remains tenant scoped', () => {
  const definition = UserProfileCache.describe();
  assert.equal(definition.scope, 'tenant');
  assert.match(definition.namespace, /tenant:\{tenantId\}/);
  assert.ok(definition.invalidateOn.includes('user:updated'));
});
