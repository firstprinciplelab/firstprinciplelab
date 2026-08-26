---
id: "rawmongo-cookbook-data-studio-run-deterministic-seeds"
title: "Run deterministic seeds"
description: "Complete Run deterministic seeds through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-studio"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Run deterministic seeds

Complete Run deterministic seeds through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Data Studio Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Run deterministic seeds** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about run deterministic seeds. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MigrationLease, Migrator, ExtensionRegistry, RAWMONGO_EXTENSION_LIMITS, RawMongoExtensions, createRawMongoExtensions } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/094-factory-preview-and-deterministic-seeds/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { FactoryPreviewManager } from '#rawmongo/studio';

export async function main() {
    const factory = { async make({ count, seed }) { return Array.from({ length: count }, (_, index) => ({ id: `${seed}-${index}`, synthetic: true })); } };
const bridge = { async preview(input, options) { return input.make({ count: options.count, seed: options.seed }); } };
const manager = new FactoryPreviewManager({ bridge, max: 10 });
const first = await manager.preview(factory, { count: 3, seed: 'cookbook' });
const second = await manager.preview(factory, { count: 3, seed: 'cookbook' });
assert.deepEqual(first.records, second.records);
print('factory-preview-and-deterministic-seeds', first);
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MigrationLease`, `Migrator`, `ExtensionRegistry`, `RAWMONGO_EXTENSION_LIMITS`, `RawMongoExtensions`, `createRawMongoExtensions`, `ChangeStream`, `isResumableChangeStreamError`, `RawMongoStateTransitionError`, `StateMachine`.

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

- **Errors:** `RAWMONGO_INVALID_STATE_TRANSITION`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/094-factory-preview-and-deterministic-seeds/index.js
node resources/docs/rawmongo/examples/094-factory-preview-and-deterministic-seeds/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/migrator.js` | `MigrationLease`, `Migrator` | `64f787cd42bd` |
| `rawmongo:extensions/registry.js` | `ExtensionRegistry`, `RAWMONGO_EXTENSION_LIMITS`, `RawMongoExtensions`, `createRawMongoExtensions` | `9c8927d0c701` |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:core/state-machine.js` | `RawMongoStateTransitionError`, `StateMachine` | `ad6c44e04db2` |

## Related pages

- [Preview factories](/docs/1.x/rawmongo/cookbook/data-studio/preview-factories)
- [Create a story and snapshot](/docs/1.x/rawmongo/cookbook/data-studio/create-a-story-and-snapshot)
