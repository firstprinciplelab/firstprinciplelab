'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('revision comparison and restore create a new authoritative version', async () => {
  const harness = createEditorTestHarness({
    seed: 'revision-test',
    config: { revisions: { enabled: true, snapshotEvery: 1 } },
  });
  try {
    const document = await harness.create({ id: 'revision-test-doc', text: 'One' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'title-1', baseVersion: 0, title: 'Two' }));
    await harness.apply(document.id, harness.operation('set_title', { id: 'title-2', baseVersion: 1, title: 'Three' }));
    const diff = await harness.engine.compareRevisions(document.id, 1, 2);
    assert.equal(diff.titleChanged, true);
    const restored = await harness.engine.restore(document.id, 1, harness.context({ actorId: 'restorer' }));
    assert.equal(restored.document.version, 3);
    assert.equal(restored.document.title, 'Two');
    assert.equal(restored.operation.type, 'replace_document');
  } finally {
    await harness.close();
  }
});
