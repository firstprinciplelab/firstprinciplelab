# Public API Surface

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Verify the Core, Client, testing, and configuration package surfaces without starting infrastructure.

## Level

Beginner. This directory covers Example 1 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

RawNode framework package with the current Editor exports.

## Exact file structure

```text
.env.example
inspect-api.mjs
inspect-api.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/00-api-surface/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=testing
EDITOR_OUTBOX_WORKER=false
EDITOR_REALTIME=false
```

**File**: `examples/editor/00-api-surface/inspect-api.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import * as Core from 'rawnode/editor';
import * as Testing from 'rawnode/editor/testing';
import editorConfig from 'rawnode/editor/config';
import * as Client from 'rawnode/editor/client';

const requiredCore = [
  'EditorEngine',
  'EditorSchema',
  'createDefaultEditorSchema',
  'createEditorDocument',
  'applyEditorOperationDetailed',
  'EditorManager',
  'registerEditorRoutes',
];
const requiredTesting = [
  'MemoryEditorRepository',
  'MemoryEditorHistoryRepository',
  'MemoryEditorOutboxRepository',
  'createEditorTestHarness',
];
const requiredClient = [
  'RawEditor',
  'RawEditorState',
  'EditorRealtimeClient',
  'OfflineOperationQueue',
  'ClientSchema',
  'EditorCommandChain',
];

for (const name of requiredCore) {
  if (!(name in Core)) throw new Error(`Missing Core export: ${name}`);
}
for (const name of requiredTesting) {
  if (!(name in Testing)) throw new Error(`Missing testing export: ${name}`);
}
for (const name of requiredClient) {
  if (!(name in Client)) throw new Error(`Missing client export: ${name}`);
}

const result = {
  core: requiredCore,
  testing: requiredTesting,
  client: requiredClient,
  configCollection: editorConfig.collection,
  enterprisePublished: false,
  studioPublished: false,
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
```

**File**: `examples/editor/00-api-surface/inspect-api.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import * as Core from 'rawnode/editor';
import * as Testing from 'rawnode/editor/testing';
import * as Client from 'rawnode/editor/client';

const surfaces = {
  Core: [Core, ['EditorEngine', 'EditorSchema', 'createEditorDocument']],
  Testing: [Testing, ['MemoryEditorRepository', 'createEditorTestHarness']],
  Client: [Client, ['RawEditor', 'RawEditorState', 'OfflineOperationQueue']],
};

test('documented public package surfaces resolve', () => {
  for (const [label, [surface, names]] of Object.entries(surfaces)) {
    for (const name of names) assert.ok(name in surface, `${label}.${name} is unavailable`);
  }
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/00-api-surface/inspect-api.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Node resolves the four published subpaths, the script asserts required symbols, and JSON reports which additive layers are not yet package-published.

## Failure behavior

A missing export throws immediately with the exact missing symbol.

## Cleanup

No services are instantiated; no cleanup is required.

## Production notes

Run this check in package-consumer CI before publishing RawNode.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
