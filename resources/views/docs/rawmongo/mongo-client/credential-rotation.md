---
id: "rawmongo-mongo-client-credential-rotation"
title: "Credential Rotation"
description: "Credential Rotation module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "mongo-client"
pageType: "module"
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
# Credential Rotation

Credential Rotation module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** MongoClient  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Credential Rotation** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about credential rotation. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoClient, AbstractCursor, Admin, AggregationCursor, ChangeStream, ClientSession } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/mongo_client.js` and is included to show the current contract shape without inventing an API.

````js
authSource: this.options.authSource,
      authMechanism: this.options.authMechanism,
    }, {
      clear: options.clear !== false,
      reason: 'credentialsRotated',
    });
    this.emit('credentialsRotated', {
      username: auth.username || null,
      authSource: this.options.authSource || null,
      mechanism: auth.mechanism || this.options.authMechanism || 'SCRAM-SHA-256',
      poolsCleared: options.clear !== false,
    });
    return this;
  }

  /** Rotate CA/certificate/key/SNI policy without replacing the client facade. */
  async rotateTlsContext(tlsOptions = {}, options = {}) {
    if (!tlsOptions || typeof tlsOptions !== 'object' || Array.isArray(tlsOptions)) {
      throw new TypeError('rotateTlsContext(tlsOptions) expects an object.');
    }
    const mergedTls = { ...(this.options.tlsOptions || {}), ...tlsOptions };
    this.tlsPolicy = createMongoTlsPolicy(mergedTls, {
      profile: this.options.profile,
      allowInsecureTls: options.allowInsecureTls ?? this.options.allowInsecureTls,
    });
    this.rawOptions = { ...this.rawOptions, tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy };
    this.options = { ...this.options, tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy };
    this.s.topology?.updateConnectionOptions?.({ tls: true, tlsOptions: mergedTls, tlsPolicy: this.tlsPolicy }, {
      clear: options.clear !== false,
      reason: 'tlsContextRotated',
    });
    this.emit('tlsContextRotated', {
      servername: mergedTls.servername || this.options.servername || null,
      rejectUnauthorized: mergedTls.rejectUnauthorized ?? this.options.rejectUnauthorized ?? true,
      poolsCleared: options.clear !== false,
    });
    return this;
  }

  async _executeCommandOnce(dbName, command, options = {}) {
    if (!this._executor) throw new RawMongoConnectionError('Client must be connected before running operations');
    return this._executor.execute(dbName, command, { ...options, retry: false, retries: 0 });
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoClient`, `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor`, `GridFSBucket`, `TRANSACTION_STATES`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`.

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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`
- **Events:** `credentialsRotated`, `observerError`, `serverDescriptionChanged`, `serverError`, `serverRemoved`, `serverSelectionFailed`, `serverSelectionStarted`, `serverSelectionSucceeded`, `srvRecordDiscovery`, `tlsContextRotated`, `topologyClosed`, `topologyConfigurationChanged`, `topologyDescriptionChanged`, `topologyError`, `topologyOpening`, `topologyReady`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:driver/client.js` | `MongoClient` | `d3c529ada2e5` |
| `rawmongo:public/driver.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor` | `49c536bdfe18` |
| `rawmongo:topology/topology.js` | `SingleTopologyAdapter`, `Topology` | `e7a267ac811a` |

## Related pages

- [Metrics, Tracing, and Flight Recording](/docs/1.x/rawmongo/mongo-client/metrics-tracing-and-flight-recording)
- [TLS Context Rotation](/docs/1.x/rawmongo/mongo-client/tls-context-rotation)
