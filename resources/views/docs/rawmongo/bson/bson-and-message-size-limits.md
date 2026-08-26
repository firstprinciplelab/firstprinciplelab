---
id: "rawmongo-bson-bson-and-message-size-limits"
title: "BSON and Message Size Limits"
description: "Understand BSON and Message Size Limits within BSON for RawMongo Developers, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "bson"
group: "bson"
pageType: "concept"
layer: "bson"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#bson", "#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# BSON and Message Size Limits

Understand BSON and Message Size Limits within BSON for RawMongo Developers, including topology, correctness, failure, and production behavior.

> **Book:** BSON for RawMongo  
> **Section:** BSON for RawMongo Developers  
> **Layer:** binary BSON integration  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

RawBSON is the binary substrate beneath RawMongo. These pages cover only the BSON behavior needed at the RawMongo boundary—types, size limits, ownership, segmented messages, and security budgets—while the dedicated RawBSON manual remains authoritative for the complete codec surface.

Within that architecture, **BSON and Message Size Limits** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about bson and message size limits. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { assertBinaryBsonCodec, inspectBsonCodec, OP_MSG, OP_MSG_FLAGS, WireProtocol, isIovec } from '#bson';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer A — Raw BSON

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/005-bson-security-budgets/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { BsonBudget } from '#bson/security';

export async function main() {
    const budget = new BsonBudget({ enabled: true, maxDepth: 2, maxDocumentBytes: 64, maxStringBytes: 8, maxBinaryBytes: 8, maxKeys: 2, maxArrayItems: 2, maxWorkUnits: 3 }, 'strict');
budget.depth(2, 'root.child');
budget.key('a');
budget.key('b');
budget.arrayItem('items.0');
budget.work(3, 'root');
assert.throws(() => budget.key('c'), (error) => error.code === 'BSON_MAX_KEYS_EXCEEDED');
assert.throws(() => budget.stringBytes(9, 'name'), (error) => error.code === 'BSON_MAX_STRING_BYTES_EXCEEDED');
print('bson-security-budgets', { keys: budget.keys, arrayItems: budget.arrayItems, workUnits: budget.workUnits });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `assertBinaryBsonCodec`, `inspectBsonCodec`, `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec`, `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation`, `BSONError`, `BSONOffsetError`, `BSONRuntimeError`, `BSONVersionError`, `for`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_RESOURCE_BUDGET_EXCEEDED`, `RAWMONGO_RESOURCE_BUDGET_INVALID`, `RAWMONGO_RESOURCE_BUDGET_LEAK`

## Testing

```bash
node --check resources/docs/rawmongo/examples/005-bson-security-budgets/index.js
node resources/docs/rawmongo/examples/005-bson-security-budgets/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |
| `rawmongo:core/protocol.js` | `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec` | `fa4d06ad9056` |
| `rawmongo:core/resource-budget.js` | `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation` | `b81afcf1db02` |
| `bson:src/error.js` | `BSONError`, `BSONOffsetError`, `BSONRuntimeError`, `BSONVersionError`, `for` | `aaefb2ba2ba8` |

## Related pages

- [Nested Documents and Arrays](/docs/1.x/rawmongo/bson/nested-documents-and-arrays)
- [Encoding Ownership and Released Buffers](/docs/1.x/rawmongo/bson/encoding-ownership-and-released-buffers)
