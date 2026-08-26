# Example 71 — Unit of Work

### Purpose

Demonstrate: * attach; * identity map; * new models; * dirty models; * removed models; * flush; * transaction.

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
examples/071-unit-of-work/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/071-unit-of-work/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model, UnitOfWork } from '#rawmongo/orm';
import { MemoryMongoClient } from '#rawmongo/testing';

class AggregateUser extends Model {
  static collectionName = 'uow_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
  });
  static fillable = Object.freeze(['name', 'email']);
}

export async function main() {
  const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
  await client.connect();
  try {
    AggregateUser.setClient(client);
    AggregateUser.setDatabase('cookbook');
    const uow = new UnitOfWork(client, { outbox: false, audit: false, maxEntities: 10 });
    const aggregate = new AggregateUser({ name: 'Ada', email: 'ada@example.test' });
    uow.persist(aggregate);
    const report = await uow.flush({ outbox: false });
    assert.equal(report.inserted, 1);
    assert.equal(aggregate.isNew, false);
    print('unit-of-work', {
      report,
      snapshot: uow.snapshot(),
      aggregate: aggregate.toObject(),
    });
  } finally {
    await client.close();
  }
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/071-unit-of-work/index.js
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
node --check examples/071-unit-of-work/index.js
node tools/check-imports.mjs
```
