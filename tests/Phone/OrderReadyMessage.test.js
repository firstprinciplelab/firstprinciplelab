'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import OrderReadyMessage from '../../app/Phone/Messages/Notifications/OrderReadyMessage.js';

test('OrderReadyMessage exposes the Phone Studio definition contract', async () => {
  const message = new OrderReadyMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'OrderReadyMessage');
  assert.equal(context.category, 'notification');
});
