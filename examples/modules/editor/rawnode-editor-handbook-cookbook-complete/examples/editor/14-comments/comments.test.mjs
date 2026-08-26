'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { CommentService, MemoryCommentRepository } from '../_support/enterprise-source.js';

test('comments require bodies, authorization, and remain document scoped', async () => {
  const service = new CommentService({
    repository: new MemoryCommentRepository(),
    authorize: async (action, actor) => action.startsWith('comment.') && actor?.id === 'allowed',
  });
  const actor = { id: 'allowed' };
  const thread = await service.createThread({
    documentId: 'doc-a',
    body: 'Review',
    anchor: { blockId: 'p', from: 0, to: 3 },
    actor,
    metadata: { tenantId: 'tenant-a', workspaceId: 'docs' },
  });
  await service.reply(thread.id, { body: 'Reply', actor });
  await service.resolve(thread.id, { actor, resolved: true });
  assert.equal((await service.list('doc-a'))[0].status, 'resolved');
  await service.resolve(thread.id, { actor, resolved: false });
  assert.equal((await service.list('doc-a'))[0].status, 'open');
  assert.equal((await service.list('doc-b')).length, 0);
  await assert.rejects(
    service.createThread({ documentId: 'doc-a', body: '', actor }),
    (error) => error?.code === 'ERR_EDITOR_COMMENT',
  );
  await assert.rejects(
    service.createThread({ documentId: 'doc-a', body: 'Denied', actor: { id: 'denied' } }),
    (error) => error?.code === 'ERR_EDITOR_COMMENT_FORBIDDEN',
  );
});
