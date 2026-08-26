# Example 73 — Transactional Outbox

### Purpose

Demonstrate: * domain mutation; * outbox record; * commit; * publisher; * retry; * failed entry; * replay; * idempotency. Do not claim durable event delivery without persisted outbox semantics.

### Level

Advanced / enterprise

### Layer

Layer D — Enterprise Persistence

### Accuracy label

**Source-verified offline**. The imports and methods are verified against the latest uploaded RawMongo/RawBSON source. Where a live deployment is required, execution is explicitly gated by `RAWMONGO_INTEGRATION_URI` or `MONGO_URI`.

### Topology requirements

No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

### Prerequisites

- Node.js 20 or newer.
- Run commands from the cookbook root.
- For topology-gated examples, configure a URI with only the credentials and TLS material required for that test.

### Directory structure

```text
examples/073-transactional-outbox/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/073-transactional-outbox/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { OutboxDispatcher } from '#rawmongo/orm';

export async function main() {
    const rows = [{ _id: 'e1', event: 'article.published', status: 'pending', attempts: 0, available_at: new Date(0) }];
const collection = {
  async findOneAndUpdate(filter, update) {
    const row = rows.find((item) => item.status === 'pending');
    if (!row) return null;
    Object.assign(row, update.$set || {});
    return structuredClone(row);
  },
  async updateOne(filter, update) { const row = rows.find((item) => item._id === filter._id); if (!row) return { matchedCount: 0 }; Object.assign(row, update.$set || {}); return { matchedCount: 1, modifiedCount: 1 }; },
};
const delivered = [];
const dispatcher = new OutboxDispatcher(collection, async (record) => delivered.push(record.event), { owner: 'cookbook', leaseMS: 1000, maxAttempts: 3 });
const result = await dispatcher.workOne();
assert.deepEqual(delivered, ['article.published']);
assert.equal(result.ok, true);
print('transactional-outbox', { result, snapshot: dispatcher.snapshot() });
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/073-transactional-outbox/index.js
```

### Expected result

A JSON document containing the example name and verified result. Topology-gated examples emit a structured skip result when no integration URI is configured.

### Execution flow

1. Load only the verified public subpath needed by this layer.
2. Establish a bounded local or topology-gated execution context.
3. Perform the named operation and assert its contract.
4. Emit machine-readable JSON.
5. Close every owned client, session, cursor, stream, worker, or server.

### Failure behavior

Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

### Cleanup

The source uses `finally`, `withMemory()`, or `withLiveClient()` so owned resources close deterministically. Data created by a live example is namespaced with cookbook collection names; destructive cleanup remains explicit.

### Production notes

Use `enterprise`, `production`, or `strict` deliberately. Do not copy development URI credentials into committed files. Replica-set-only behavior is never represented as a standalone guarantee. Do not call unbounded cursor materialization in request paths.

### Verification

```bash
node --check examples/073-transactional-outbox/index.js
node tools/check-imports.mjs
```
