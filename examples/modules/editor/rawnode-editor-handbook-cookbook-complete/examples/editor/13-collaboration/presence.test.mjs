'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PresenceService } from '../_support/enterprise-source.js';

const member = (connectionId, offset) => ({
  documentId: 'doc',
  connectionId,
  actor: { id: `user-${connectionId}` },
  state: { cursor: { blockId: 'p', offset } },
});

test('presence joins, updates, lists, and removes disconnected members', async () => {
  const presence = new PresenceService({ ttl: 1_000 });
  const first = await presence.join(member('a', 1));
  await presence.join(member('b', 2));
  assert.equal(presence.list('doc').length, 2);

  await presence.update(member('a', 3));
  assert.equal(presence.list('doc').find((row) => row.connectionId === 'a').state.cursor.offset, 3);

  await presence.leave({ documentId: 'doc', connectionId: 'a' });
  assert.equal(presence.list('doc').length, 1);
  await presence.disconnect({ connectionId: 'b' });
  assert.equal(presence.list('doc').length, 0);
  assert.equal(first.connectionId, 'a');
});
