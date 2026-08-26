---
id: "rawmongo-collection-queries-pipeline-updates"
title: "Pipeline Updates"
description: "Understand Pipeline Updates within Query Documents & Updates, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "query-documents"
pageType: "concept"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Pipeline Updates

Understand Pipeline Updates within Query Documents & Updates, including topology, correctness, failure, and production behavior.

> **Book:** Native Driver  
> **Section:** Query Documents & Updates  
> **Layer:** native MongoDB driver  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Pipeline Updates** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about pipeline updates. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Collection, changedPaths, deepClone, deepEqual, deletePath, getPath } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/collection.js` and is included to show the current contract shape without inventing an API.

````js
return {
            async find(filter, options) {
                const cursor = self.find(filter, options);
                return cursor.explain(verbosity);
            },
            async aggregate(pipeline, options) {
                const cursor = self.aggregate(pipeline, options);
                return cursor.explain(verbosity);
            },
            async count(filter, options) {
                const cmd = { count: self.collectionName, query: filter, ...options };
                return self.execute({ explain: cmd, verbosity });
            },
        };
    }

    // ==========================================
    // 🧩 Sharding (Stubs/Passthroughs)
    // ==========================================

    async getShardDistribution() {
        const stats = await this.stats();
        if (!stats.shards) return "Collection is not sharded.";
        return stats.shards;
    }

    async getShardVersion() {
        return this.client.executeCommand("admin", {
            getShardVersion: `${this.dbName}.${this.collectionName}`,
        });
    }

    /**
     * Calculate metrics regarding the shard key.
     */
    async analyzeShardKey(key) {
        return this.client.executeCommand("admin", {
            analyzeShardKey: `${this.dbName}.${this.collectionName}`,
            key: key,
        });
    }

    /**
     * Configure query analyzer.
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Collection`, `changedPaths`, `deepClone`, `deepEqual`, `deletePath`, `getPath`, `setPath`, `canonicalHash`, `canonicalize`, `DEFAULT_REDACT_FIELDS`, `commandName`, `redactCommand`, `redactObject`, `redactUri`, `redactValue`, `shouldRedactKey`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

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
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:utils/document.js` | `changedPaths`, `deepClone`, `deepEqual`, `deletePath`, `getPath`, `setPath` | `bf1addf10ce7` |
| `rawmongo:utils/canonical.js` | `canonicalHash`, `canonicalize` | `f3978b26a8d4` |
| `rawmongo:utils/redact.js` | `DEFAULT_REDACT_FIELDS`, `commandName`, `redactCommand`, `redactObject`, `redactUri`, `redactValue`, `shouldRedactKey` | `b93fd3a74446` |

## Related pages

- [Array Filters](/docs/1.x/rawmongo/collection/queries/array-filters)
- [Replacement Documents](/docs/1.x/rawmongo/collection/queries/replacement-documents)
