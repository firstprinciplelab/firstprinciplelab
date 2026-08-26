---
id: "rawmongo-learn-article-platform-transaction"
title: "Publish inside a Transaction"
description: "Build Publish inside a Transaction through supported, topology-aware RawMongo contracts."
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
# Publish inside a Transaction

Build Publish inside a Transaction through supported, topology-aware RawMongo contracts.

> **Book:** Article Platform Tutorial  
> **Section:** Progressive Tutorial — Article Platform  
> **Layer:** complete application composition  
> **Page type:** `tutorial`  
> **Stability:** `public`

## What it is

The Article Platform tutorial is intentionally cumulative. Each chapter extends one application, preserves earlier decisions, and adds only the topology or operational capability required by the current step.

Within that architecture, **Publish inside a Transaction** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Follow this page in sequence and preserve the setup and cleanup shown here before moving to the next chapter.

Use this page when the application or operator needs to make a deliberate decision about publish inside a transaction. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
this.metricsCollector?.gauge?.('open_cursors', this._openCursors.size);
    this.metricsCollector?.gauge?.('active_sessions', this._activeSessions.size);
    return this.metricsCollector.snapshot();
  }
  exportPrometheus() { return this.metricsCollector.prometheus(); }
  async health(options = {}) { return rawMongoHealth(this, options); }
  capabilities() { return this.s.topology?.capabilities?.() || Object.freeze({ topologyType: 'Unknown', sessions: false, transactions: false, retryableWrites: false, logicalSessionTimeoutMinutes: null }); }
  get topology() { return this.s.topology; }
  get connected() { return this.s.connected; }
  profile() { return this.options.profile; }
  runWithContext(context, callback) { return runMongoContext(context, callback); }

  diagnostics() {
    return {
      uri: redactUri(this.url),
      state: this.state,
      connected: this.s.connected,
      closedAt: this._closedAt,
      startup: this._startupReport,
      defaultDb: this.s.defaultDb,
      hosts: this.s.hosts,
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
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoClient`, `Collection`, `Model`, `QueryBuilder`.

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

- [Add Optimistic Concurrency](/docs/1.x/rawmongo/learn/article-platform/optimistic-concurrency)
- [Emit a Domain Event through the Outbox](/docs/1.x/rawmongo/learn/article-platform/outbox-domain-event)
