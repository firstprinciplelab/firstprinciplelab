'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeterministicEditorIdGenerator,
  EditorAssertions,
  FakeClock,
  FakeEditorTransport,
  createEditorTestHarness,
} from 'rawnode/editor/testing';

test('current Editor testing utilities provide deterministic, isolated fixtures', async () => {
  const clock = new FakeClock('2026-07-31T00:00:00.000Z');
  const ids = new DeterministicEditorIdGenerator({ seed: 'suite' });
  assert.equal(ids.create('doc'), 'doc_suite_000001');
  clock.tick(1000);
  assert.equal(clock.iso(), '2026-07-31T00:00:01.000Z');

  const harness = createEditorTestHarness({ clock, idGenerator: ids });
  try {
    const document = await harness.create({ id: 'testing-doc', text: 'Tested' });
    EditorAssertions.document(document, { id: 'testing-doc', text: 'Tested' });
    const transport = new FakeEditorTransport();
    const socket = transport.connect({ id: 'testing-socket' });
    socket.join('editor:testing-doc');
    let received = 0;
    socket.clientOn('editor:operation', () => { received += 1; });
    transport.to('editor:testing-doc').emit('editor:operation', { version: 1 });
    assert.equal(received, 1);
    transport.close();
  } finally {
    await harness.close();
  }
});
