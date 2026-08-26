'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'memory-engine' });
try {
  const document = await harness.create({ id: 'memory-doc', text: 'In memory' });
  const result = await harness.apply(document.id, harness.operation('set_title', {
    id: 'memory-title',
    baseVersion: 0,
    title: 'Memory engine',
  }));
  const history = await harness.engine.history(document.id);
  const html = await harness.engine.renderHtml(result.document);
  const health = await harness.engine.health();
  process.stdout.write(`${JSON.stringify({ document: result.document, history, html, health }, null, 2)}\n`);
} finally {
  await harness.close();
}
