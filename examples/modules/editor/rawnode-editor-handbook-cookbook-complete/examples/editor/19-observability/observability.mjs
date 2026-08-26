'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'observability' });
try {
  const document = await harness.create({ id: 'obs-doc', text: 'Observed' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'obs-title', baseVersion: 0, title: 'Observed title' }));
  const output = {
    health: await harness.engine.health(),
    metrics: harness.engine.metricsSnapshot(),
    prometheus: harness.engine.prometheus(),
    snapshot: harness.engine.snapshot(),
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
} finally {
  await harness.close();
}
