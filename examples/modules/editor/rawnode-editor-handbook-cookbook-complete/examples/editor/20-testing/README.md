# Testing Utilities and Contracts

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Use memory repositories, fake clock/IDs/transport, harness, assertions, and adapter-contract tests.

## Level

All levels. This directory covers Example 43 from the progressive ladder.

## Runtime

node:test.

## Prerequisites

rawnode/editor/testing.

## Exact file structure

```text
.env.example
rawmongo-contract.test.mjs
testing-utilities.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/20-testing/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=testing
EDITOR_CACHE=false
EDITOR_REALTIME=false
EDITOR_OUTBOX_WORKER=false
```

**File**: `examples/editor/20-testing/rawmongo-contract.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoEditorRepository } from 'rawnode/editor';

const requiredMethods = ['find', 'create', 'save', 'compareAndSwap', 'delete', 'list', 'withTransaction', 'health'];

test('RawMongo document adapter retains the EditorRepository contract', () => {
  const repository = new RawMongoEditorRepository({ supportsTransactions: true });
  for (const method of requiredMethods) assert.equal(typeof repository[method], 'function', method);
});
```

**File**: `examples/editor/20-testing/testing-utilities.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/20-testing/rawmongo-contract.test.mjs
node --test examples/editor/20-testing/testing-utilities.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Deterministic fixtures isolate engine behavior; contract tests validate adapters and transport acknowledgements without external services.

## Failure behavior

Assertions retain exact document/operation/error details.

## Cleanup

Test teardown closes harnesses and fakes.

## Production notes

Run unit, integration, browser, RawMongo, Redis, and staging suites as separate gates.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
