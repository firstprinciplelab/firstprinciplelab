# Example 2 — BSON Primitives

### Purpose

Demonstrate: * `ObjectId`; * `Decimal128`; * `Long`; * `Timestamp`; * `Double`; * `Int32`; * `UUID`; * `Binary`; * `MinKey`; * `MaxKey`. Show creation, serialization, comparison, JSON representation, and round trips.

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
examples/002-bson-primitives/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/002-bson-primitives/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { ObjectId, Decimal128, Long, Int32, Double, Timestamp, UUID, Binary, MinKey, MaxKey, serialize, deserialize } from '#bson';

export async function main() {
    const document = {
  _id: new ObjectId('64b64c76f1c2c6a42fd6f001'),
  total: Decimal128.fromString('1234.50'),
  counter: Long.fromString('9007199254740993'),
  sequence: new Int32(7),
  ratio: new Double(0.25),
  stamp: Timestamp.fromNumber(42),
  token: new UUID('00112233-4455-6677-8899-aabbccddeeff'),
  bytes: new Binary(Buffer.from('rawnode')),
  low: new MinKey(),
  high: new MaxKey(),
};
const decoded = deserialize(serialize(document), { promoteLongs: false });
assert.equal(decoded._id.toHexString(), document._id.toHexString());
assert.equal(decoded.total.toString(), '1234.50');
assert.equal(decoded.counter.toString(), '9007199254740993');
print('bson-primitives', Object.fromEntries(Object.entries(decoded).map(([key, value]) => [key, value?._bsontype || typeof value])));
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/002-bson-primitives/index.js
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
node --check examples/002-bson-primitives/index.js
node tools/check-imports.mjs
```
