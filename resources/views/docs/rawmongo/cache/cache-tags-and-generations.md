---
id: "rawmongo-cache-cache-tags-and-generations"
title: "Cache Tags and Generations"
description: "Understand Cache Tags and Generations within Query Cache, including topology, correctness, failure, and production behavior."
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
# Cache Tags and Generations

Understand Cache Tags and Generations within Query Cache, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Query Cache  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Cache Tags and Generations** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about cache tags and generations. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
this._generations.set(tag, value);
    }

    // Use RawNode Cache generational tags when available, without requiring it.
    try {
      if (typeof this.cache.flushTags === 'function') await this.cache.flushTags(list);
      else if (typeof this.cache.repository === 'function') await this.cache.repository().flushTags(list);
    } catch { /* generation bump already invalidated local fingerprints */ }
    this._stats.invalidations += list.length;
    return list.length;
  }

  invalidateForCommand(dbName, command, options = {}) {
    const collection = command?.insert ?? command?.update ?? command?.delete ?? command?.findAndModify
      ?? command?.create ?? command?.drop ?? command?.createIndexes ?? command?.dropIndexes ?? null;
    const tags = [`db:${dbName}`];
    if (collection && typeof collection === 'string') tags.push(`collection:${dbName}.${collection}`);
    return this.invalidate(tags, options);
  }

  async forget(baseKey, tags = []) { return this._delete(await this.key(baseKey, tags)); }
  snapshot() { return Object.freeze({ ...this._stats, inflight: this._inflight.size, pendingTransactions: this._pendingTransactions.size, generations: Object.fromEntries(this._generations) }); }
  async close() { this._inflight.clear(); this._pendingTransactions.clear(); this._transactionInvalidations = new WeakMap(); }

  _deferInvalidation(session, tags, options = {}) {
    let record = this._transactionInvalidations.get(session);
    if (!record) {
      record = { tags: new Set(), options: { ...options }, registeredAt: Date.now() };
      this._transactionInvalidations.set(session, record);
      this._pendingTransactions.add(session);
      session.afterCommit(async () => {
        const current = this._transactionInvalidations.get(session);
        this._transactionInvalidations.delete(session);
        this._pendingTransactions.delete(session);
        if (!current?.tags?.size) return 0;
        return this.invalidate(Array.from(current.tags), {
          ...current.options,
          session: null,
          immediate: true,
        });
      }, {
        name: 'rawmongo.query-cache.invalidate',
        policy: options.failurePolicy || options.policy || 'propagate',
      });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryCacheCoordinator`, `createQueryCache`, `QueryCacheDiagnostics`, `ModelCachePolicy`, `DataCacheManifest`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Security scopes, tenant identity, optimistic version, discriminator, and deletion state are composed separately from ordinary user predicates where required.
- Persistence plans should use targeted atomic operators and detect conflicting paths before delivery.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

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

- [Negative Caching](/docs/1.x/rawmongo/cache/negative-caching)
- [Transaction-Aware Invalidation](/docs/1.x/rawmongo/cache/transaction-aware-invalidation)
