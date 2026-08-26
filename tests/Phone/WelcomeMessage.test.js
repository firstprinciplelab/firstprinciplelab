'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import WelcomeMessage from '../../app/Phone/Messages/Transactional/WelcomeMessage.js';

test('WelcomeMessage exposes the Phone Studio definition contract', async () => {
  const message = new WelcomeMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'WelcomeMessage');
  assert.equal(context.category, 'transactional');
});
