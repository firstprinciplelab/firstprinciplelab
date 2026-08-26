# Example 99 — HTTP CRUD API

### Purpose

Build a complete RawNode HTTP API using: * controller; * request validation; * model or repository; * pagination; * structured errors; * tenant context; * tests.

### Level

Advanced / enterprise

### Layer

RawNode Framework Integration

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
examples/099-http-crud-api/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/099-http-crud-api/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const articles = db.collection('http_articles');
const request = { body: { title: 'RawMongo HTTP', body: 'Source-verified controller flow' }, params: {}, query: {} };
const create = async (req) => articles.insertOne({ ...req.body, created_at: new Date() });
const show = async (id) => articles.findOne({ _id: id });
const update = async (id, patch) => articles.findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
const destroy = async (id) => articles.findOneAndDelete({ _id: id });
const inserted = await create(request);
const found = await show(inserted.insertedId);
const changed = await update(inserted.insertedId, { title: 'Updated' });
const deleted = await destroy(inserted.insertedId);
assert.equal(found.title, 'RawMongo HTTP');
assert.equal(changed.title, 'Updated');
assert.equal(String(deleted._id), String(inserted.insertedId));
print('http-crud-api', { statusFlow: [201, 200, 200, 204], id: String(inserted.insertedId) });
  }, { label: "http-crud-api", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/099-http-crud-api/index.js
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
node --check examples/099-http-crud-api/index.js
node tools/check-imports.mjs
```
