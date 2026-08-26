'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import StoreStudioUserEndpoint from '../../../app/Http/Endpoints/Studio/StoreStudioUserEndpoint.js';
test('Studio user endpoint contract is bounded and idempotent', () => {
  const contract = StoreStudioUserEndpoint.describe();
  assert.equal(contract.method, 'POST');
  assert.equal(contract.idempotency.required, true);
  assert.equal(contract.request.maxBytes, 64 * 1024);
});
