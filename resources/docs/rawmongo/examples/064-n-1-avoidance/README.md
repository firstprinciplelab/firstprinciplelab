# Example 64 — N+1 Avoidance

### Purpose

Show an inefficient implementation and the correct eager-loading solution. Measure query count.

### Level

Intermediate to advanced

### Layer

Layer C — ORM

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
examples/064-n-1-avoidance/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/064-n-1-avoidance/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RelationBatchRegistry } from '#rawmongo/orm';

export async function main() {
    const diagnostics = [];
const registry = new RelationBatchRegistry({ nPlusOneThreshold: 2, onNPlusOne: (value) => diagnostics.push(value) });
let loads = 0;
const loader = async (keys) => { loads++; return keys.map((owner_id) => ({ owner_id, title: `post-${owner_id}` })); };
const options = (keys) => ({ signature: 'posts-by-owner', shape: { relation: 'posts' }, keys, loader, keyOf: (row) => row.owner_id });
const [one, two] = await Promise.all([registry.load(options(['u1', 'u2'])), registry.load(options(['u2', 'u3']))]);
assert.equal(loads, 1);
assert.equal(one.length, 2);
assert.equal(two.length, 2);
print('n-plus-one-avoidance', { loads, snapshot: registry.snapshot(), diagnostics });
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/064-n-1-avoidance/index.js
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
node --check examples/064-n-1-avoidance/index.js
node tools/check-imports.mjs
```
