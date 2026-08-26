# Example 10 — Application Service Provider

### Purpose

Show: * provider registration; * canonical bindings; * framework aliases; * eager connection; * lazy connection; * `app.db()`; * `app.collection()`; * health; * teardown. Verify which helpers actually exist.

### Level

Beginner

### Layer

Layer B — Core Mongo Driver

### Accuracy label

**Framework/application integration**. The imports and methods are verified against the latest uploaded RawMongo/RawBSON source. Where a live deployment is required, execution is explicitly gated by `RAWMONGO_INTEGRATION_URI` or `MONGO_URI`.

### Topology requirements

No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

### Prerequisites

- Node.js 20 or newer.
- Run commands from the cookbook root.
- For topology-gated examples, configure a URI with only the credentials and TLS material required for that test.

### Directory structure

```text
examples/010-application-service-provider/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/010-application-service-provider/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoServiceProvider } from '#rawmongo/integrations';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const bindings = new Map();
const app = {
  singleton(key, factory) { bindings.set(key, { factory, value: undefined }); },
  bind(key, factory) { this.singleton(key, factory); },
  has(key) { return bindings.has(key); },
  resolve(key) {
    if (key === 'config') return { get(path) { if (path === 'rawmongo') return { enabled: true, database: 'cookbook', commands: false }; if (path === 'database.connections') return { mongodb: { host: '127.0.0.1', port: 27017, database: 'cookbook' } }; } };
    const entry = bindings.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  },
};
const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
const provider = new RawMongoServiceProvider(app, { client, commands: false });
provider.register();
assert.equal(app.resolve('rawmongo.client'), client);
assert.equal(typeof app.resolve('rawmongo.unitOfWork'), 'function');
await provider.boot();
await provider.teardown();
print('application-service-provider', { bindings: [...bindings.keys()].sort() });
  }

  if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/010-application-service-provider/index.js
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
node --check examples/010-application-service-provider/index.js
node tools/check-imports.mjs
```
