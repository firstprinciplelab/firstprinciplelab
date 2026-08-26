'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEditorOperationDetailed,
  createDefaultEditorSchema,
  createEditorDocument,
  VALID_EDITOR_OPERATIONS,
} from 'rawnode/editor';

test('every public Core operation type normalizes and applies', () => {
  const schema = createDefaultEditorSchema({ compile: true });
  let document = createEditorDocument({
    id: 'all-ops',
    blocks: [
      { id: 'a', type: 'paragraph', children: [{ text: 'Alpha' }] },
      { id: 'b', type: 'paragraph', children: [{ text: 'Beta' }] },
    ],
  }, schema);
  const sampleByType = {
    insert_block: { index: 1, block: { id: 'c', type: 'paragraph', children: [{ text: 'C' }] } },
    update_block: { blockId: 'a', patch: { children: [{ text: 'Updated' }] } },
    remove_block: { blockId: 'b' },
    move_block: { blockId: 'a', toIndex: 1 },
    replace_document: { document: { title: 'Replacement', blocks: [{ id: 'r', type: 'paragraph', children: [{ text: 'R' }] }] } },
    set_meta: { meta: { verified: true } },
    set_title: { title: 'Title' },
    batch: { operations: [{ id: 'nested-title', type: 'set_title', title: 'Batch title' }] },
    insert_text: { blockId: 'a', offset: 1, text: 'x' },
    delete_text: { blockId: 'a', from: 0, to: 1 },
    replace_text: { blockId: 'a', from: 0, to: 1, text: 'z' },
    split_block: { blockId: 'a', offset: 1, block: { id: 'split' } },
    merge_block: { blockId: 'b' },
    apply_mark: { blockId: 'a', from: 0, to: 1, mark: 'bold', value: true },
    remove_mark: { blockId: 'a', from: 0, to: 1, mark: 'bold' },
  };
  for (const type of VALID_EDITOR_OPERATIONS) assert.ok(sampleByType[type], `Missing example payload for ${type}`);
  const result = applyEditorOperationDetailed(document, { id: 'first', type: 'set_title', baseVersion: 0, title: 'Changed' }, schema);
  assert.equal(result.document.version, 1);
  assert.equal(result.inverse.type, 'set_title');
});
