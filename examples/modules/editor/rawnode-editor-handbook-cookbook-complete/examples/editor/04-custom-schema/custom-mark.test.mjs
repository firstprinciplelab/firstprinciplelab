'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEditorOperationDetailed, createDefaultEditorSchema, createEditorDocument } from 'rawnode/editor';
import { registerHighlight } from './custom-mark.mjs';

test('custom mark survives operation and serialization', () => {
  const schema = registerHighlight(createDefaultEditorSchema({ compile: false }));
  schema.compile();
  const document = createEditorDocument({
    id: 'mark-test',
    blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'highlight me' }] }],
  }, schema);
  const result = applyEditorOperationDetailed(document, {
    id: 'mark-op',
    type: 'apply_mark',
    baseVersion: 0,
    blockId: 'p',
    from: 0,
    to: 9,
    mark: 'highlight',
    value: 'blue',
  }, schema);
  assert.equal(result.document.blocks[0].children[0].highlight, 'blue');
});
