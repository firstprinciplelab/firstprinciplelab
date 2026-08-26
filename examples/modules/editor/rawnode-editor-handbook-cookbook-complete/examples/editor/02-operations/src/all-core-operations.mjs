'use strict';

import {
  applyEditorOperationDetailed,
  createDefaultEditorSchema,
  createEditorDocument,
  VALID_EDITOR_OPERATIONS,
} from 'rawnode/editor';
import { DeterministicEditorIdGenerator } from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'operations' });
const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });
let document = createEditorDocument({
  id: 'operations-demo',
  title: 'Operations',
  blocks: [
    { id: 'p-1', type: 'paragraph', children: [{ text: 'Alpha' }] },
    { id: 'p-2', type: 'paragraph', children: [{ text: 'Beta' }] },
  ],
}, schema, { idGenerator: ids });

const operations = [
  { id: 'op-update', type: 'update_block', baseVersion: 0, blockId: 'p-1', patch: { children: [{ text: 'Alpha updated' }] } },
  { id: 'op-insert', type: 'insert_block', baseVersion: 1, index: 1, block: { id: 'p-new', type: 'paragraph', children: [{ text: 'Inserted' }] } },
  { id: 'op-move', type: 'move_block', baseVersion: 2, blockId: 'p-new', toIndex: 0 },
  { id: 'op-meta', type: 'set_meta', baseVersion: 3, meta: { category: 'guide' } },
  { id: 'op-title', type: 'set_title', baseVersion: 4, title: 'Every operation' },
  { id: 'op-insert-text', type: 'insert_text', baseVersion: 5, blockId: 'p-1', offset: 5, text: ' text' },
  { id: 'op-delete-text', type: 'delete_text', baseVersion: 6, blockId: 'p-1', from: 0, to: 6 },
  { id: 'op-replace-text', type: 'replace_text', baseVersion: 7, blockId: 'p-1', from: 0, to: 4, text: 'Edited' },
  { id: 'op-apply-mark', type: 'apply_mark', baseVersion: 8, blockId: 'p-1', from: 0, to: 6, mark: 'bold', value: true },
  { id: 'op-remove-mark', type: 'remove_mark', baseVersion: 9, blockId: 'p-1', from: 0, to: 6, mark: 'bold' },
  { id: 'op-split', type: 'split_block', baseVersion: 10, blockId: 'p-1', offset: 3, block: { id: 'p-split' } },
  { id: 'op-merge', type: 'merge_block', baseVersion: 11, blockId: 'p-split' },
  { id: 'op-batch', type: 'batch', baseVersion: 12, operations: [
    { id: 'nested-1', type: 'set_meta', meta: { batched: true } },
    { id: 'nested-2', type: 'set_title', title: 'Batched title' },
  ] },
  { id: 'op-remove', type: 'remove_block', baseVersion: 13, blockId: 'p-2' },
  { id: 'op-replace-document', type: 'replace_document', baseVersion: 14, document: {
    id: 'ignored-id',
    title: 'Replacement',
    blocks: [{ id: 'replacement-p', type: 'paragraph', children: [{ text: 'Replacement body' }] }],
  } },
];

const ledger = [];
for (const operation of operations) {
  const result = applyEditorOperationDetailed(document, operation, schema);
  document = result.document;
  ledger.push({
    operationId: result.operation.id,
    type: result.operation.type,
    version: document.version,
    inverse: result.inverse,
    touchedBlockIds: result.touchedBlockIds,
  });
}

process.stdout.write(`${JSON.stringify({
  supported: Array.from(VALID_EDITOR_OPERATIONS),
  ledger,
  document,
}, null, 2)}\n`);
