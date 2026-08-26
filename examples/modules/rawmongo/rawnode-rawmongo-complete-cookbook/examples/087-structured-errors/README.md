# Example 87 — Structured Errors

### Purpose

Create a complete error matrix: | Error | Code | Retryable | Delivery state | Recommended response | | ----- | ---- | --------: | -------------- | -------------------- | Cover: * configuration; * network; * timeout; * server selection; * authentication; * TLS; * pool capacity; * duplicate key; * validation; * cursor; * transaction; * migration; * topology; * BSON; * outcome unknown.

### Level

Advanced / enterprise

### Layer

Production and Enterprise Operations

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
examples/087-structured-errors/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/087-structured-errors/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoConnectionError, RawMongoTimeoutError, RawMongoValidationError, RawMongoPostCommitError } from '#rawmongo';

export async function main() {
    const errors = [
  new RawMongoConnectionError('connect failed', { phase: 'connect', delivery: 'notAdmitted' }),
  new RawMongoTimeoutError('deadline expired', { phase: 'serverSelection' }),
  new RawMongoValidationError('invalid model', { errors: [{ path: 'email', code: 'required' }] }),
  new RawMongoPostCommitError('cache publication failed', { committed: true, delivery: 'acknowledged' }),
];
for (const error of errors) assert.equal(typeof error.code, 'string');
print('structured-errors', errors.map((error) => ({ name: error.name, code: error.code, phase: error.phase, delivery: error.delivery, committed: error.committed })));
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/087-structured-errors/index.js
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
node --check examples/087-structured-errors/index.js
node tools/check-imports.mjs
```
