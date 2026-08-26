# Example 37 — Transactions

### Purpose

Use a replica-set-gated example. Demonstrate: * start; * commit; * abort; * `withTransaction`; * transaction state; * retry labels; * post-commit callback; * rollback callback; * timeout; * unknown commit result. Do not present transactions as supported on a standalone topology.

### Level

Intermediate

### Layer

Layer B — Core Mongo Driver

### Accuracy label

**Topology-gated**. The imports and methods are verified against the latest uploaded RawMongo/RawBSON source. Where a live deployment is required, execution is explicitly gated by `RAWMONGO_INTEGRATION_URI` or `MONGO_URI`.

### Topology requirements

Replica set or sharded cluster; sessions and the named capability must be enabled.

### Prerequisites

- Node.js 20 or newer.
- Run commands from the cookbook root.
- For topology-gated examples, configure a URI with only the credentials and TLS material required for that test.

### Directory structure

```text
examples/037-transactions/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/037-transactions/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const users = db.collection('transaction_users');
const ledger = db.collection('transaction_ledger');
const result = await client.withTransaction(async (session) => {
  const user = await users.insertOne({ cookbook: true, balance: 10 }, { session });
  await ledger.insertOne({ cookbook: true, user_id: user.insertedId, delta: 10 }, { session });
  session.afterCommit(() => print('transactions-post-commit', { userId: String(user.insertedId) }));
  return { userId: user.insertedId };
}, { maxAttempts: 3 });
assert.equal(Boolean(result.userId), true);
print('transactions', { committed: true, userId: String(result.userId) });
  }, { label: "transactions", topology: "replica-set-or-sharded", capability: "transactions" });
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/037-transactions/index.js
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
node --check examples/037-transactions/index.js
node tools/check-imports.mjs
```
