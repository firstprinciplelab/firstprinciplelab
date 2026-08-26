'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ChatEnvironment from '../../../../app/Environment/Definitions/ChatEnvironment.js';

test('ChatEnvironment owns only CHAT_ variables', () => {
  const contract = ChatEnvironment.describe();
  assert.equal(contract.id, 'chat');
  assert.ok(Object.keys(contract.variables).every((key) => key.startsWith('CHAT_')));
});
