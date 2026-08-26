'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('Core emits meaningful lifecycle events and listeners can be removed', async () => {
  const harness = createEditorTestHarness({ seed: 'event-test' });
  const received = [];
  const listener = (payload) => received.push(payload);
  harness.events.on('editor:operation:applied', listener);
  try {
    const document = await harness.create({ id: 'event-test-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'event-op', baseVersion: 0, title: 'Changed' }));
    assert.equal(received.length, 1);
    harness.events.off('editor:operation:applied', listener);
    await harness.apply(document.id, harness.operation('set_title', { id: 'event-op-2', baseVersion: 1, title: 'Changed twice' }));
    assert.equal(received.length, 1);
  } finally {
    await harness.close();
  }
});
