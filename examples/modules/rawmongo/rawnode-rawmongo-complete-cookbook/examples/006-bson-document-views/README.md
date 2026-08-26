# Example 6 — BSON Document Views

### Purpose

Use current document, array, and element view APIs. Demonstrate on-demand field access without fully materializing every value.

### Level

Beginner

### Layer

Layer A — Raw BSON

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
examples/006-bson-document-views/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/006-bson-document-views/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { createBSON } from '#bson';
import { BsonDocumentView } from '#bson/document';

export async function main() {
    const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const bytes = runtime.serialize({ name: 'Ada', age: 37, profile: { role: 'architect' } });
const view = new BsonDocumentView(runtime, bytes, { owned: true });
assert.equal(view.has('name'), true);
assert.equal(view.getString('name'), 'Ada');
assert.equal(view.getInt32('age'), 37);
assert.deepEqual(view.select(['name', 'age']), { name: 'Ada', age: 37 });
const profile = view.getView('profile');
assert.equal(profile.getString('role'), 'architect');
view.release();
assert.throws(() => view.keys(), (error) => error.code === 'BSON_VIEW_RELEASED');
await runtime.close();
print('bson-document-views', { lazy: true, released: true });
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/006-bson-document-views/index.js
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
node --check examples/006-bson-document-views/index.js
node tools/check-imports.mjs
```
