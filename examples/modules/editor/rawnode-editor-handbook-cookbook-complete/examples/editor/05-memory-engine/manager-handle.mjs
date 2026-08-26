'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'manager' });
try {
  const manager = harness.engine.manager;
  const handle = manager
    .document('managed-doc', { actorId: 'author-1' })
    .tenant('tenant-a')
    .workspace('documentation')
    .request('request-manager-1');

  await handle.create({
    title: 'Managed document',
    blocks: [{ id: 'managed-p', type: 'paragraph', children: [{ text: 'Handle body' }] }],
  });
  const result = await handle.apply({
    id: 'managed-title',
    type: 'set_title',
    baseVersion: 0,
    title: 'Managed and updated',
  });
  const output = {
    document: await handle.get(),
    html: await handle.html(),
    text: await handle.text(),
    history: await handle.history(),
    revisions: await handle.revisions(),
    metrics: manager.metrics(),
    resultVersion: result.document.version,
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
} finally {
  await harness.close();
}
