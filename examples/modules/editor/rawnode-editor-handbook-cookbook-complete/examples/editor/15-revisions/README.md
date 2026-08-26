# Revisions, Diff, and Restore

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Create revision history, compare versions, paginate, restore, and verify audit/version behavior.

## Level

Advanced. This directory covers Example 30 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

Engine history and revision services.

## Exact file structure

```text
.env.example
revisions-diff.mjs
revisions-diff.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/15-revisions/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_REVISIONS=true
EDITOR_REVISION_SNAPSHOT_EVERY=25
EDITOR_REVISION_RETENTION_DAYS=365
EDITOR_INTEGRITY_CHAIN=true
```

**File**: `examples/editor/15-revisions/revisions-diff.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({
  seed: 'revisions',
  config: { revisions: { enabled: true, snapshotEvery: 1 } },
});
try {
  const document = await harness.create({ id: 'revision-doc', text: 'First' });
  await harness.apply(document.id, harness.operation('set_title', { id: 'revision-title', baseVersion: 0, title: 'Second' }));
  await harness.apply(document.id, harness.operation('update_block', {
    id: 'revision-body',
    baseVersion: 1,
    blockId: document.blocks[0].id,
    patch: { children: [{ text: 'Third' }] },
  }));
  const operations = await harness.engine.history(document.id);
  const revisions = await harness.engine.revisions(document.id);
  const diff = await harness.engine.compareRevisions(document.id, 1, 2);
  const restored = await harness.engine.restore(document.id, 1, harness.context({ actorId: 'restorer' }));
  process.stdout.write(`${JSON.stringify({ operations, revisions, diff, restored }, null, 2)}\n`);
} finally {
  await harness.close();
}
```

**File**: `examples/editor/15-revisions/revisions-diff.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('revision comparison and restore create a new authoritative version', async () => {
  const harness = createEditorTestHarness({
    seed: 'revision-test',
    config: { revisions: { enabled: true, snapshotEvery: 1 } },
  });
  try {
    const document = await harness.create({ id: 'revision-test-doc', text: 'One' });
    await harness.apply(document.id, harness.operation('set_title', { id: 'title-1', baseVersion: 0, title: 'Two' }));
    await harness.apply(document.id, harness.operation('set_title', { id: 'title-2', baseVersion: 1, title: 'Three' }));
    const diff = await harness.engine.compareRevisions(document.id, 1, 2);
    assert.equal(diff.titleChanged, true);
    const restored = await harness.engine.restore(document.id, 1, harness.context({ actorId: 'restorer' }));
    assert.equal(restored.document.version, 3);
    assert.equal(restored.document.title, 'Two');
    assert.equal(restored.operation.type, 'replace_document');
  } finally {
    await harness.close();
  }
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/15-revisions/revisions-diff.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Operations produce history; snapshot policy stores revisions; DiffService compares; restore creates a new canonical version rather than erasing history.

## Failure behavior

Unknown/invalid versions return structured not-found or validation errors.

## Cleanup

Close harness/engine.

## Production notes

Define retention, backup, integrity-chain verification, and restoration authorization.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
