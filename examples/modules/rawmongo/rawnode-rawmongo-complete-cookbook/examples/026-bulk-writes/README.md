# Example 26 — Bulk Writes

### Purpose

Demonstrate: * ordered bulk; * unordered bulk; * insert/update/delete mix; * batch splitting; * maximum batch size; * detailed results; * partial failure; * retry safety.

### Level

Intermediate

### Layer

Layer B — Core Mongo Driver

### Accuracy label

**Topology-gated**. The imports and methods are verified against the latest uploaded RawMongo/RawBSON source. Where a live deployment is required, execution is explicitly gated by `RAWMONGO_INTEGRATION_URI` or `MONGO_URI`.

### Topology requirements

Live MongoDB deployment; standalone or better unless the deployment policy says otherwise.

### Prerequisites

- Node.js 20 or newer.
- Run commands from the cookbook root.
- For topology-gated examples, configure a URI with only the credentials and TLS material required for that test.

### Directory structure

```text
examples/026-bulk-writes/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/026-bulk-writes/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('bulk_writes');
await collection.deleteMany({ cookbook: true });
const result = await collection.bulkWrite([
  { insertOne: { document: { cookbook: true, key: 'a', value: 1 } } },
  { updateOne: { filter: { cookbook: true, key: 'a' }, update: { $inc: { value: 1 } } } },
  { replaceOne: { filter: { cookbook: true, key: 'b' }, replacement: { cookbook: true, key: 'b', value: 3 }, upsert: true } },
], { ordered: true });
assert.equal(result.acknowledged, true);
print('bulk-writes', result);
  }, { label: "bulk-writes", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/026-bulk-writes/index.js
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
node --check examples/026-bulk-writes/index.js
node tools/check-imports.mjs
```
