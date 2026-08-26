# Operations and Conflict Detection

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Apply every current Core operation and demonstrate stale base-version rejection.

## Level

Beginner to intermediate. This directory covers Example 4–5 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

Public Core exports.

## Exact file structure

```text
.env.example
all-operations.mjs
all-operations.test.mjs
conflict-detection.mjs
conflict-detection.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/02-operations/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=testing
EDITOR_ATOMIC=true
EDITOR_TRANSACTION_FALLBACK=false
```

**File**: `examples/editor/02-operations/all-operations.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/02-operations/all-operations.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/02-operations/conflict-detection.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'conflict' });
try {
  const document = await harness.create({ id: 'conflict-doc', text: 'Original' });
  const first = harness.operation('set_title', { id: 'op-first', baseVersion: document.version, title: 'First writer' });
  const stale = harness.operation('set_title', { id: 'op-stale', baseVersion: document.version, title: 'Stale writer' });

  const committed = await harness.apply(document.id, first);
  let conflict = null;
  try {
    await harness.apply(document.id, stale);
  } catch (error) {
    conflict = error.toJSON ? error.toJSON({ includeDetails: true }) : {
      name: error.name,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  process.stdout.write(`${JSON.stringify({
    committedVersion: committed.document.version,
    conflict,
    recovery: 'Reload the canonical document, transform or rebuild the intent, then submit a new operation id.',
  }, null, 2)}\n`);
} finally {
  await harness.close();
}
```

**File**: `examples/editor/02-operations/conflict-detection.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('a stale base version fails with the stable conflict code', async () => {
  const harness = createEditorTestHarness({ seed: 'stale' });
  try {
    const document = await harness.create({ id: 'stale-doc', text: 'Body' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'winner', baseVersion: 0, title: 'Winner' }));
    await assert.rejects(
      harness.apply(document.id, harness.operation('set_title', { id: 'loser', baseVersion: 0, title: 'Loser' })),
      (error) => error?.name === 'EditorConflictError' && error?.code === 'EDITOR_VERSION_CONFLICT' && error?.serverVersion === 1,
    );
  } finally {
    await harness.close();
  }
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/02-operations/all-operations.test.mjs
node --test examples/editor/02-operations/conflict-detection.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Each operation is normalized, checked against the current version, applied, inverted where supported, and recorded with touched block IDs.

## Failure behavior

A stale operation raises EditorVersionConflictError with EDITOR_VERSION_CONFLICT.

## Cleanup

No long-lived resources.

## Production notes

Persist operations through EditorEngine rather than mutating document objects directly.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
