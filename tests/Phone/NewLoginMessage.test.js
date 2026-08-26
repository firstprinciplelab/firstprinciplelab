'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import NewLoginMessage from '../../app/Phone/Messages/Security/NewLoginMessage.js';

test('NewLoginMessage exposes the Phone Studio definition contract', async () => {
  const message = new NewLoginMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'NewLoginMessage');
  assert.equal(context.category, 'security');
});
