'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEditorTestHarness,
  EditorAssertions,
  FakeEditorTransport,
} from '../../src/editor/index.js';

test('editor test harness creates deterministic documents and supports fluent assertions', async () => {
  const harness = createEditorTestHarness({ seed: 'factory' });
  try {
    const created = await harness.create({ id: 'factory-doc', text: 'hello' });
    EditorAssertions.document(created, { id: 'factory-doc', version: 0, text: 'hello', blockCount: 1 });
    const block = created.blocks[0];
    const result = await harness.apply(created.id, harness.operation('update_block', {
      baseVersion: 0,
      blockId: block.id,
      patch: { children: [{ text: 'updated', bold: true }] },
    }));
    EditorAssertions.operation(result, { version: 1 });
    EditorAssertions.block(result.document, block.id, { type: 'paragraph', text: 'updated' });
    EditorAssertions.noDuplicateBlockIds(result.document);
  } finally {
    await harness.close();
  }
});

test('fake transport delivers room broadcasts only to joined sockets', () => {
  const transport = new FakeEditorTransport();
  const a = transport.connect({ id: 'a' });
  const b = transport.connect({ id: 'b' });
  a.join('editor:one');
  b.join('editor:two');
  let gotA = 0;
  let gotB = 0;
  a.clientOn('editor:operation', () => gotA++);
  b.clientOn('editor:operation', () => gotB++);
  transport.to('editor:one').emit('editor:operation', { version: 1 });
  assert.equal(gotA, 1);
  assert.equal(gotB, 0);
  transport.close();
});
