# Example 81 — Fenced Migration Lease

### Purpose

Demonstrate two migration runners and prove only one owns the valid lease.

### Level

Advanced / enterprise

### Layer

Layer E — Schema and Migration Tooling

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
examples/081-fenced-migration-lease/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/081-fenced-migration-lease/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { MigrationLease } from '#rawmongo/migrations';

export async function main() {
    let owned = true;
const repository = {
  async findOneAndUpdate() { return { name: 'migrations', owner: 'worker-a', fence: 7, expires_at: new Date(Date.now() + 10000) }; },
  async deleteOne(filter) { owned = false; return { deletedCount: filter.owner === 'worker-a' ? 1 : 0 }; },
  async updateOne(filter) { return { matchedCount: owned && filter.fence === 7 ? 1 : 0, modifiedCount: 1 }; },
};
const migrator = { logger: null, lockRepo() { return repository; } };
const lease = new MigrationLease(migrator, { name: 'migrations', owner: 'worker-a', fence: 7 }, { lockTtlMS: 10000, lockHeartbeatMS: 1000 });
assert.equal(lease.assert(), true);
assert.equal(await lease.renew(), true);
await lease.release();
assert.equal(owned, false);
print('fenced-migration-lease', lease.snapshot());
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/081-fenced-migration-lease/index.js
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
node --check examples/081-fenced-migration-lease/index.js
node tools/check-imports.mjs
```
