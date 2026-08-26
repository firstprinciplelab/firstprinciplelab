'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import LoginCodeMessage from '../../app/Phone/Messages/Verification/LoginCodeMessage.js';

test('LoginCodeMessage exposes the Phone Studio definition contract', async () => {
  const message = new LoginCodeMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'LoginCodeMessage');
  assert.equal(context.category, 'verification');
});
