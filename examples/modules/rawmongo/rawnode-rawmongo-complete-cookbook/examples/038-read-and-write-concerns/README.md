# Example 38 — Read and Write Concerns

### Purpose

Demonstrate: * read concern; * write concern; * majority; * journaling; * timeout; * tradeoffs.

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
examples/038-read-and-write-concerns/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/038-read-and-write-concerns/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const collection = db.collection('concerns');
const result = await collection.insertOne({ cookbook: true, durable: true }, { writeConcern: { w: 'majority', j: true, wtimeoutMS: 5000 } });
const found = await collection.findOne({ _id: result.insertedId }, { readConcern: { level: 'majority' }, readPreference: 'primaryPreferred' });
assert.equal(found.durable, true);
print('read-and-write-concerns', { acknowledged: result.acknowledged, readConcern: 'majority', writeConcern: 'majority+journal' });
  }, { label: "read-and-write-concerns", topology: "replica-set-or-sharded" });
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/038-read-and-write-concerns/index.js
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
node --check examples/038-read-and-write-concerns/index.js
node tools/check-imports.mjs
```
