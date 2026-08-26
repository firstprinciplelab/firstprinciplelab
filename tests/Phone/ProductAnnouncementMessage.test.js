'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ProductAnnouncementMessage from '../../app/Phone/Messages/Marketing/ProductAnnouncementMessage.js';

test('ProductAnnouncementMessage exposes the Phone Studio definition contract', async () => {
  const message = new ProductAnnouncementMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'ProductAnnouncementMessage');
  assert.equal(context.category, 'marketing');
});
