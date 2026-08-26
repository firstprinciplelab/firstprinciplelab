---
id: "rawmongo-cookbook-connections-connect-with-host-and-port-configuration"
title: "Connect with host and port configuration"
description: "Complete Connect with host and port configuration through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-connections"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Connect with host and port configuration

Complete Connect with host and port configuration through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Connection Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Connect with host and port configuration** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about connect with host and port configuration. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoUri, parseMongoUri, MongoClient, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/011-uri-resolution-and-redaction/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { resolveMongoUri, redactUri } from '#rawmongo';

export async function main() {
    const resolved = await resolveMongoUri('mongodb://user:secret@127.0.0.1:27017/cookbook?authSource=admin&replicaSet=rs0');
assert.equal(resolved.dbName, 'cookbook');
assert.equal(resolved.options.authSource, 'admin');
assert.equal(resolved.options.replicaSet, 'rs0');
const safe = redactUri('mongodb://user:secret@127.0.0.1:27017/cookbook?authSource=admin');
assert.equal(safe.includes('secret'), false);
print('uri-resolution-and-redaction', { hosts: resolved.hosts, redacted: safe });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoUri`, `parseMongoUri`, `MongoClient`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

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

- **Errors:** `RAWMONGO_ABORTED`, `RAWMONGO_AUTHENTICATION_ERROR`, `RAWMONGO_BACKPRESSURE`, `RAWMONGO_CACHE_INVALIDATION_ERROR`, `RAWMONGO_CHANGE_STREAM_ERROR`, `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_COMMAND_ERROR`, `RAWMONGO_CONCURRENCY_CONFLICT`, `RAWMONGO_CONFIGURATION_ERROR`, `RAWMONGO_CONNECTION_ERROR`, `RAWMONGO_CURSOR_ERROR`, `RAWMONGO_DUPLICATE_KEY`, `RAWMONGO_ERROR`, `RAWMONGO_IDENTITY_CONFLICT`, `RAWMONGO_MIGRATION_ERROR`, `RAWMONGO_NETWORK_ERROR`, `RAWMONGO_OBSERVER_ERROR`, `RAWMONGO_OUTCOME_UNKNOWN`, `RAWMONGO_POOL_CLOSED`, `RAWMONGO_POOL_TIMEOUT`, `RAWMONGO_POST_COMMIT_AGGREGATE_ERROR`, `RAWMONGO_POST_COMMIT_ERROR`, `RAWMONGO_POST_DELIVERY_ERROR`, `RAWMONGO_PROTOCOL_ERROR`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/011-uri-resolution-and-redaction/index.js
node resources/docs/rawmongo/examples/011-uri-resolution-and-redaction/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:errors.js` | `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError` | `0ca273d4d89b` |

## Related pages

- [Connect with a URI](/docs/1.x/rawmongo/cookbook/connections/connect-with-a-uri)
- [Add a named connection](/docs/1.x/rawmongo/cookbook/connections/add-a-named-connection)
