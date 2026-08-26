'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import SystemIncidentMessage from '../../app/Phone/Messages/Operational/SystemIncidentMessage.js';

test('SystemIncidentMessage exposes the Phone Studio definition contract', async () => {
  const message = new SystemIncidentMessage({ to: '+12025550198', user: { name: 'Ada' }, idempotencyKey: 'test-v1' });
  const context = await message.resolveContext();
  assert.equal(context.name, 'SystemIncidentMessage');
  assert.equal(context.category, 'operational');
});
