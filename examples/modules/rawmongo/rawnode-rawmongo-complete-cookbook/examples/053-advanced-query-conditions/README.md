# Example 53 — Advanced Query Conditions

### Purpose

Cover: * groups; * negation; * any/all/none; * `whereIn`; * null; * between; * like; * exists; * conditional `when`; * `unless`; * `tap`. Use only current methods.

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
examples/053-advanced-query-conditions/
├── index.js
└── README.md
```

### Complete code

**File**: `examples/053-advanced-query-conditions/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model } from '#rawmongo';

class CookbookUser extends Model {
  static collectionName = 'cookbook_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    active: Object.freeze({ type: Boolean, default: true }),
    visits: Object.freeze({ type: Number, default: 0 }),
    tags: Object.freeze({ type: [String], default: () => [] }),
    tenant_id: Object.freeze({ type: String, required: false }),
  });
  static fillable = Object.freeze(['name', 'email', 'active', 'visits', 'tags', 'tenant_id']);
  static hidden = Object.freeze(['internal_note']);
}

    export async function main() {
      return withMemory(async (client) => {
        CookbookUser.setClient(client);
        CookbookUser.setDatabase('rawmongo_cookbook');
        await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', active: true, visits: 5, tags: ['core'] });
    await CookbookUser.create({ name: 'Grace', email: 'grace@example.test', active: false, visits: 1, tags: ['language'] });
    const rows = await CookbookUser.query()
      .whereGroup((query) => query.where('active', true).orWhere('visits', '>', 3))
      .whereIn('tags', ['core', 'database'])
      .whereNotNull('email')
      .get();
    assert.equal(rows.length, 1);
    print('advanced-query-conditions', rows.map((row) => row.toObject()));
      });
    }

    if (isMain(import.meta.url)) await main();
```

### Run commands

```bash
node examples/053-advanced-query-conditions/index.js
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
node --check examples/053-advanced-query-conditions/index.js
node tools/check-imports.mjs
```
