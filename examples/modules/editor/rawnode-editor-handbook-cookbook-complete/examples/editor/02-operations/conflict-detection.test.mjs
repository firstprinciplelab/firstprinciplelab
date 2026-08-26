'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('a stale base version fails with the stable conflict code', async () => {
  const harness = createEditorTestHarness({ seed: 'stale' });
  try {
    const document = await harness.create({ id: 'stale-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'winner', baseVersion: 0, title: 'Winner' }));
    await assert.rejects(
      harness.apply(document.id, harness.operation('set_title', { id: 'loser', baseVersion: 0, title: 'Loser' })),
      (error) => error?.name === 'EditorConflictError' && error?.code === 'EDITOR_VERSION_CONFLICT' && error?.serverVersion === 1,
    );
  } finally {
    await harness.close();
  }
});
