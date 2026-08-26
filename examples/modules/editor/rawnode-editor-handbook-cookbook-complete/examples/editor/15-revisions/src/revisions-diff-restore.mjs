'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({
  seed: 'revisions',
  config: { revisions: { enabled: true, snapshotEvery: 1 } },
});
try {
  const document = await harness.create({ id: 'revision-doc', text: 'First' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'revision-title', baseVersion: 0, title: 'Second' }));
  await harness.apply(document.id, harness.operation('update_block', {
    id: 'revision-body',
    baseVersion: 1,
    blockId: document.blocks[0].id,
    patch: { children: [{ text: 'Third' }] },
  }));
  const operations = await harness.engine.history(document.id);
  const revisions = await harness.engine.revisions(document.id);
  const diff = await harness.engine.compareRevisions(document.id, 1, 2);
  const restored = await harness.engine.restore(document.id, 1, harness.context({ actorId: 'restorer' }));
  process.stdout.write(`${JSON.stringify({ operations, revisions, diff, restored }, null, 2)}\n`);
} finally {
  await harness.close();
}
