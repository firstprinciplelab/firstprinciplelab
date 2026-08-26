---
id: "rawmongo-learn-article-platform-query-builder"
title: "Query with `QueryBuilder`"
description: "Build Query with `QueryBuilder` through supported, topology-aware RawMongo contracts."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "tutorial"
group: "article-platform"
pageType: "tutorial"
layer: "application"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Query with `QueryBuilder`

Build Query with `QueryBuilder` through supported, topology-aware RawMongo contracts.

> **Book:** Article Platform Tutorial  
> **Section:** Progressive Tutorial — Article Platform  
> **Layer:** complete application composition  
> **Page type:** `tutorial`  
> **Stability:** `public`

## What it is

The Article Platform tutorial is intentionally cumulative. Each chapter extends one application, preserves earlier decisions, and adds only the topology or operational capability required by the current step.

Within that architecture, **Query with `QueryBuilder`** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Follow this page in sequence and preserve the setup and cleanup shown here before moving to the next chapter.

Use this page when the application or operator needs to make a deliberate decision about query with `querybuilder`. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoClient, Collection, Model, QueryBuilder } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/mongo_client.js` and is included to show the current contract shape without inventing an API.

````js
profile: this.options.profile,
      topology: this.s.topology?.snapshot?.() || null,
      pool: this.s.pool?.snapshot?.() || null,
      sessions: this._sessionPool.snapshot(),
      capabilities: this.capabilities(),
      metrics: this.metrics(),
      queryCache: this.queryCache?.snapshot?.() || null,
      resources: this.resourceBudgets?.snapshot?.() || null,
      commandDescriptors: this.commandDescriptors?.snapshot?.() || null,
      tracing: this.tracer?.snapshot?.() || null,
      flightRecorder: this.flightRecorder?.snapshot?.() || null,
      extensions: this.extensions?.snapshot?.() || null,
      tls: this.tlsPolicy?.snapshot?.() || { enabled: false },
      options: {
        retryReads: this.options.retryReads === true,
        retryWrites: this.options.retryWrites === true,
        redaction: this._redactCommands,
        slowCommandMS: this._slowCommandMS,
        timeoutMS: this.options.timeoutMS,
        serverSelectionTimeoutMS: this.options.serverSelectionTimeoutMS,
      },
    };
  }

  redactUri(uri = this.url) { return redactUri(uri); }
  static async connect(url, options = {}) { const client = new this(url, options); await client.connect(); return client; }
  async [Symbol.asyncDispose]() { await this.close(); }
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoClient`, `Collection`, `Model`, `QueryBuilder`.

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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_COLLECTION_BYTE_LIMIT`, `RAWMONGO_COLLECTION_DOCUMENT_LIMIT`, `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_SOLE_MULTIPLE`, `RAWMONGO_SOLE_NOT_FOUND`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |

## Related pages

- [Attributes, Casts, and Validation](/docs/1.x/rawmongo/learn/article-platform/attributes-casts-validation)
- [Authors, Categories, and Relations](/docs/1.x/rawmongo/learn/article-platform/relations)
