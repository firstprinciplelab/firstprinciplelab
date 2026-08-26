---
id: "rawmongo-cookbook-cache-invalidate-after-a-write"
title: "Invalidate after a write"
description: "Complete Invalidate after a write through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-cache"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Invalidate after a write

Complete Invalidate after a write through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Cache Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Invalidate after a write** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about invalidate after a write. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryCacheCoordinator, createQueryCache, QueryCacheDiagnostics, ModelCachePolicy, DataCacheManifest } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/058-query-caching/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryCacheCoordinator } from '#rawmongo/orm';

export async function main() {
    const backend = new Map();
const cache = new QueryCacheCoordinator({
  async get(key) { return backend.get(key); },
  async set(key, value) { backend.set(key, value); return true; },
  async incr(key) { const next = Number(backend.get(key)?.value || 0) + 1; backend.set(key, { value: next }); return next; },
});
let loads = 0;
const first = await cache.remember('users:active', 60, async () => { loads++; return [{ id: 1 }]; }, { tags: ['collection:users'] });
const second = await cache.remember('users:active', 60, async () => { loads++; return [{ id: 2 }]; }, { tags: ['collection:users'] });
assert.deepEqual(first, second);
assert.equal(loads, 1);
await cache.invalidate(['collection:users']);
print('query-caching', cache.snapshot());
await cache.close();
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryCacheCoordinator`, `createQueryCache`, `QueryCacheDiagnostics`, `ModelCachePolicy`, `DataCacheManifest`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Testing

```bash
node --check resources/docs/rawmongo/examples/058-query-caching/index.js
node resources/docs/rawmongo/examples/058-query-caching/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/cache.js` | `QueryCacheCoordinator`, `createQueryCache` | `0249b688ed22` |
| `rawmongo:studio/cache/QueryCacheDiagnostics.js` | `QueryCacheDiagnostics` | `efa8ecac4dd4` |
| `rawmongo:studio/cache/ModelCachePolicy.js` | `ModelCachePolicy` | `0e99e2d1a034` |
| `rawmongo:studio/cache/DataCacheManifest.js` | `DataCacheManifest` | `940c956f831e` |

## Related pages

- [Add tags and generations](/docs/1.x/rawmongo/cookbook/cache/add-tags-and-generations)
- [Handle cache failures](/docs/1.x/rawmongo/cookbook/cache/handle-cache-failures)
