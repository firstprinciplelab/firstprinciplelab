'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorAuthorizer } from 'rawnode/editor';

test('authorizer delegates to Access and rejects when the fail-closed integration denies', async () => {
  const calls = [];
  const authorizer = new EditorAuthorizer({
    defaultAuthorization: 'deny',
    access: {
      async allows(actor, action, resource, context) {
        calls.push({ actor, action, resource, context });
        return actor?.id === 'allowed' && action === 'editor.document.view';
      },
    },
  });
  assert.equal(await authorizer.allows('editor.document.view', { id: 'doc' }, { actor: { id: 'allowed' } }), true);
  await assert.rejects(authorizer.authorize('editor.document.update', { id: 'doc' }, { actor: { id: 'allowed' } }), (error) => error?.code === 'EDITOR_FORBIDDEN');
  assert.equal(calls.length, 2);
});
