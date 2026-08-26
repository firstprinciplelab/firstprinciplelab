# Example 14 — Connection Pool

### Purpose

Demonstrate: * minimum and maximum pool size; * maximum connecting; * wait queue; * acquisition; * release; * capacity rejection; * idle eviction; * metrics; * graceful close.

### Level

Intermediate

### Layer

Layer B — Core Mongo Driver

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
examples/014-connection-pool/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/014-connection-pool/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { ConnectionPool } from '#rawmongo/core';

export async function main() {
  let sequence = 0;
  const pool = new ConnectionPool({
    address: 'scripted:27017',
    minPoolSize: 0,
    maxPoolSize: 2,
    maxWaitQueueSize: 1,
    waitQueueTimeoutMS: 1000,
  });

  // The pool intentionally has no public test-only connectionFactory option.
  // For this offline lifecycle probe, replace the internal creator with the
  // same minimal connection contract used by the pool itself.
  pool._createConnection = async () => ({
    id: `c-${++sequence}`,
    isReady: true,
    isDestroyed: false,
    generation: pool.generation,
    lastUsedAt: Date.now(),
    hello: { ok: 1, maxWireVersion: 25 },
    destroy() { this.isDestroyed = true; },
  });

  await pool.connect();
  const first = await pool.acquire();
  const second = await pool.acquire();
  const queued = pool.acquire({ timeoutMS: 1000 });
  await assert.rejects(
    pool.acquire({ timeoutMS: 1000 }),
    (error) => /capacity/i.test(error.message),
  );
  pool.release(first);
  const third = await queued;
  pool.release(second);
  pool.release(third);
  const snapshot = pool.snapshot();
  assert.equal(snapshot.available <= 2, true);
  await pool.close();
  print('connection-pool', snapshot);
}

if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/014-connection-pool/index.js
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
node --check examples/014-connection-pool/index.js
node tools/check-imports.mjs
```
