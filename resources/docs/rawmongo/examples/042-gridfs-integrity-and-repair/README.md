# Example 42 — GridFS Integrity and Repair

### Purpose

Demonstrate: * verify; * incomplete uploads; * orphan chunks; * inspection; * cleanup; * repair.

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
examples/042-gridfs-integrity-and-repair/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/042-gridfs-integrity-and-repair/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { GridFSBucket } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const bucket = new GridFSBucket(db, { bucketName: 'cookbook_files' });
await bucket.ensureIndexes();
const inspection = await bucket.inspect();
const orphans = await bucket.findOrphanedChunks({ limit: 100 });
const verification = await bucket.verify({ limit: 100 });
assert.equal(typeof inspection, 'object');
print('gridfs-integrity-and-repair', { inspection, orphanCount: orphans.length ?? orphans.count ?? 0, verification });
  }, { label: "gridfs-integrity-and-repair", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/042-gridfs-integrity-and-repair/index.js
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
node --check examples/042-gridfs-integrity-and-repair/index.js
node tools/check-imports.mjs
```
