'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('standalone memory engine creates, mutates, renders, and closes', async () => {
  const harness = createEditorTestHarness({ seed: 'memory-test' });
  const document = await harness.create({ id: 'memory-test-doc', text: 'Body' });
  const result = await harness.apply(document.id, harness.operation('set_title', { id: 'title-op', baseVersion: 0, title: 'Changed' }));
  assert.equal(result.document.version, 1);
  assert.match(await harness.engine.renderHtml(result.document), /Body/);
  assert.equal((await harness.engine.health()).ok, true);
  await harness.close();
  await harness.close();
});
