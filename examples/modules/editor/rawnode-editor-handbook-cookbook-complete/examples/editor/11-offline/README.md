# Durable Offline Operation Queue

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Queue, restore, inspect, replay, acknowledge, reject, and clear offline operations under byte/item limits.

## Level

Intermediate. This directory covers Example 24 from the progressive ladder.

## Runtime

Browser storage adapter / Node.js contract test.

## Prerequisites

OfflineOperationQueue and a persistent storage implementation in browser.

## Exact file structure

```text
.env.example
offline-queue.js
offline-queue.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/11-offline/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_OFFLINE_QUEUE=true
EDITOR_OFFLINE_QUEUE_ITEMS=1000
EDITOR_OFFLINE_QUEUE_BYTES=2097152
EDITOR_MAX_PENDING=256
```

**File**: `examples/editor/11-offline/offline-queue.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { OfflineOperationQueue } from '#editor-client';

export function createOfflineQueue(documentId) {
  return new OfflineOperationQueue({
    storage: window.localStorage,
    storageKey: `rawnode:editor:offline:${documentId}`,
    maxOperations: 1_000,
    maxBytes: 2 * 1024 * 1024,
    overflow: 'reject',
    persist: true,
  });
}
```

**File**: `examples/editor/11-offline/offline-queue.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { OfflineOperationQueue } from 'rawnode/editor/client';

class Storage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test('offline queue persists, restores, rebases, acknowledges, and enforces bounds', () => {
  const storage = new Storage();
  const queue = new OfflineOperationQueue({
    storage,
    storageKey: 'editor:offline:test',
    maxOperations: 2,
    maxBytes: 4096,
    overflow: 'reject',
  });
  queue.enqueue({ id: 'op-1', documentId: 'doc', type: 'set_title', baseVersion: 0, title: 'One' });
  queue.enqueue({ id: 'op-2', documentId: 'doc', type: 'set_meta', baseVersion: 1, meta: { saved: true } });
  queue.persistNow();

  const restored = new OfflineOperationQueue({
    storage,
    storageKey: 'editor:offline:test',
    maxOperations: 2,
    maxBytes: 4096,
    overflow: 'reject',
  });
  assert.equal(restored.list().length, 2);
  restored.rebase(7, 'doc');
  assert.equal(restored.get('op-1').operation.baseVersion, 7);
  restored.remove('op-1', 'acknowledged');
  assert.equal(restored.list().length, 1);
  restored.enqueue({ id: 'op-3', documentId: 'doc', type: 'set_title', baseVersion: 8, title: 'Three' });
  assert.throws(
    () => restored.enqueue({ id: 'op-4', documentId: 'doc', type: 'set_title', baseVersion: 9, title: 'Four' }),
    (error) => error?.code === 'EDITOR_CLIENT_QUEUE_FULL',
  );
  restored.clear('test-finished');
  assert.equal(restored.list().length, 0);
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/11-offline/offline-queue.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Operations are serialized with stable IDs, loaded after reload, replayed in order, and removed only after acknowledgement.

## Failure behavior

Queue overflow raises EDITOR_CLIENT_QUEUE_FULL when configured to reject.

## Cleanup

Clear data on document deletion/logout and close storage adapters.

## Production notes

Encrypt sensitive local data at the application boundary and define conflict recovery UX.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
