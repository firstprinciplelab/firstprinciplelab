'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('health, metrics, Prometheus, and snapshot remain available after operations', async () => {
  const harness = createEditorTestHarness({ seed: 'obs-test' });
  try {
    const document = await harness.create({ id: 'obs-test-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'obs-op', baseVersion: 0, title: 'Changed' }));
    assert.equal((await harness.engine.health()).ok, true);
    assert.equal(typeof harness.engine.metricsSnapshot(), 'object');
    assert.match(harness.engine.prometheus(), /rawnode_editor/);
    assert.equal(harness.engine.snapshot().schema.version, harness.schema.version);
  } finally {
    await harness.close();
  }
});
