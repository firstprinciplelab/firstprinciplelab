---
id: "rawmongo-cache-transaction-aware-invalidation"
title: "Transaction-Aware Invalidation"
description: "Understand Transaction-Aware Invalidation within Query Cache, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "query-cache"
pageType: "concept"
layer: "orm"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Transaction-Aware Invalidation

Understand Transaction-Aware Invalidation within Query Cache, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Query Cache  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Transaction-Aware Invalidation** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about transaction-aware invalidation. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryCacheCoordinator, createQueryCache, QueryCacheDiagnostics, ModelCachePolicy, DataCacheManifest } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/cache.js` and is included to show the current contract shape without inventing an API.

````js
for (const name of names) if (typeof target?.[name] === 'function') return target[name](...args);
  return undefined;
}

/**
 * Query cache adapter with single-flight loading, immutable snapshots,
 * generation-based invalidation, stale-while-revalidate, and transaction-aware
 * post-commit invalidation.
 */
export class QueryCacheCoordinator {
  constructor(cache, options = {}) {
    if (!cache) throw new TypeError('QueryCacheCoordinator requires a cache backend.');
    this.cache = cache;
    this.prefix = options.prefix || 'rawmongo:qcache';
    this.cloneOnRead = options.cloneOnRead !== false;
    this.cloneOnWrite = options.cloneOnWrite !== false;
    this.defaultStaleSeconds = Math.max(0, Number(options.staleSeconds || 0));
    this.negativeTTLSeconds = Math.max(0, Number(options.negativeTTLSeconds || 0));
    this._inflight = new Map();
    this._generations = new Map();
    this._transactionInvalidations = new WeakMap();
    this._pendingTransactions = new Set();
    this._stats = { hits: 0, misses: 0, staleHits: 0, loads: 0, coalesced: 0, invalidations: 0, deferredInvalidations: 0, rolledBackInvalidations: 0, errors: 0 };
  }

  async getOrFetch(baseKey, loader, ttlSeconds, options = {}) {
    if (typeof loader !== 'function') throw new TypeError('getOrFetch requires a loader function.');
    const tags = this._normalizeTags(options.tags);
    const key = await this.key(baseKey, tags);
    const now = Date.now();
    const cached = await this._get(key);
    if (cached && cached.expiresAt > now) {
      this._stats.hits++;
      return this._owned(cached.value);
    }
    if (cached && cached.staleUntil > now && options.staleWhileRevalidate !== false) {
      this._stats.staleHits++;
      void this._load(key, loader, ttlSeconds, tags, options).catch(() => {});
      return this._owned(cached.value);
    }
    this._stats.misses++;
    return this._load(key, loader, ttlSeconds, tags, options);
  }
````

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/cache.js` | `QueryCacheCoordinator`, `createQueryCache` | `0249b688ed22` |
| `rawmongo:studio/cache/QueryCacheDiagnostics.js` | `QueryCacheDiagnostics` | `efa8ecac4dd4` |
| `rawmongo:studio/cache/ModelCachePolicy.js` | `ModelCachePolicy` | `0e99e2d1a034` |
| `rawmongo:studio/cache/DataCacheManifest.js` | `DataCacheManifest` | `940c956f831e` |

## Related pages

- [Cache Tags and Generations](/docs/1.x/rawmongo/cache/cache-tags-and-generations)
- [Cache Failure Policy](/docs/1.x/rawmongo/cache/cache-failure-policy)
