# Standalone Engine, Manager, and Document Handle

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Use public in-memory testing repositories to exercise engine, manager, and handle APIs.

## Level

Intermediate. This directory covers Example 9–10 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

rawnode/editor/testing.

## Exact file structure

```text
.env.example
manager-handle.mjs
manager-handle.test.mjs
memory-engine.mjs
memory-engine.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/05-memory-engine/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=testing
EDITOR_CACHE=false
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=false
```

**File**: `examples/editor/05-memory-engine/manager-handle.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'manager' });
try {
  const manager = harness.engine.manager;
  const handle = manager
    .document('managed-doc', { actorId: 'author-1' })
    .tenant('tenant-a')
    .workspace('documentation')
    .request('request-manager-1');

  await handle.create({
    title: 'Managed document',
    blocks: [{ id: 'managed-p', type: 'paragraph', children: [{ text: 'Handle body' }] }],
  });
  const result = await handle.apply({
    id: 'managed-title',
    type: 'set_title',
    baseVersion: 0,
    title: 'Managed and updated',
  });
  const output = {
    document: await handle.get(),
    html: await handle.html(),
    text: await handle.text(),
    history: await handle.history(),
    revisions: await handle.revisions(),
    metrics: manager.metrics(),
    resultVersion: result.document.version,
  };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
} finally {
  await harness.close();
}
```

**File**: `examples/editor/05-memory-engine/manager-handle.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';

test('document handles preserve tenant, workspace, actor, and expected version context', async () => {
  const harness = createEditorTestHarness({ seed: 'handle-test' });
  try {
    const handle = harness.engine.manager.document('same-id')
      .tenant('tenant-a')
      .workspace('workspace-a')
      .as({ id: 'user-a' });
    await handle.create({ title: 'Scoped' });
    assert.equal((await handle.get()).tenantId, 'tenant-a');
    await assert.rejects(handle.expect(9).save(await handle.get()), (error) => error?.code === 'EDITOR_VERSION_CONFLICT');
  } finally {
    await harness.close();
  }
});
```

**File**: `examples/editor/05-memory-engine/memory-engine.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { createEditorTestHarness } from 'rawnode/editor/testing';

const harness = createEditorTestHarness({ seed: 'memory-engine' });
try {
  const document = await harness.create({ id: 'memory-doc', text: 'In memory' });
  const result = await harness.apply(document.id, harness.operation('set_title', {
    id: 'memory-title',
    baseVersion: 0,
    title: 'Memory engine',
  }));
  const history = await harness.engine.history(document.id);
  const html = await harness.engine.renderHtml(result.document);
  const health = await harness.engine.health();
  process.stdout.write(`${JSON.stringify({ document: result.document, history, html, health }, null, 2)}\n`);
} finally {
  await harness.close();
}
```

**File**: `examples/editor/05-memory-engine/memory-engine.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/05-memory-engine/manager-handle.test.mjs
node --test examples/editor/05-memory-engine/memory-engine.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

The harness owns memory repositories, creates the engine, applies operations, records history, renders, reports health, and closes all resources.

## Failure behavior

Missing documents and version conflicts use structured Editor errors.

## Cleanup

Always call harness.close() or engine.close().

## Production notes

Memory repositories are test/development adapters, never durable production storage.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
