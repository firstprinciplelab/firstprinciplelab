---
id: "rawmongo-connection-database-selection"
title: "Database Selection"
description: "Understand Database Selection within URI & Connection Configuration, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "connection"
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
# Database Selection

Understand Database Selection within URI & Connection Configuration, including topology, correctness, failure, and production behavior.

> **Book:** Native Driver  
> **Section:** URI & Connection Configuration  
> **Layer:** native MongoDB driver  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Database Selection** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about database selection. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoUri, parseMongoUri, AuthMechanismRegistry, MongoX509Auth, PlainAuth, ScramSHA1 } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/uri.js` and is included to show the current contract shape without inventing an API.

````js
]);
  if (!records.length) throw configurationError(`No SRV records found for ${hostname}`);

  const maxHosts = Number(parsed.options.srvMaxHosts || options.srvMaxHosts || 0);
  let selectedRecords = records.slice();
  if (maxHosts > 0 && selectedRecords.length > maxHosts) {
    // Fisher-Yates keeps selection unbiased while remaining zero-dependency.
    for (let index = selectedRecords.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [selectedRecords[index], selectedRecords[swap]] = [selectedRecords[swap], selectedRecords[index]];
    }
    selectedRecords = selectedRecords.slice(0, maxHosts);
  }

  const hosts = selectedRecords.map((record) => {
    const host = validateSrvTarget(hostname, record.name);
    const port = Number(record.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw configurationError(`Invalid SRV port for ${host}`);
    return Object.freeze({ host, port, address: `${host}:${port}`, priority: record.priority, weight: record.weight, ttl: record.ttl });
  });

  const txtRaw = flattenTxt(txtRecords);
  const txt = parseQuery(txtRaw, { strict: true, source: 'TXT', allowed: SRV_TXT_OPTIONS });
  const mergedOptions = { ...txt.options, ...parsed.options };
  validateOptions(mergedOptions, { ...parsed, hosts });

  const ttlValues = records.map((record) => Number(record.ttl)).filter(Number.isFinite);
  const srvMinTTL = ttlValues.length ? Math.max(60, Math.min(...ttlValues)) : 60;

  return freezeParsed({
    ...parsed,
    hosts,
    options: mergedOptions,
    duplicates: [...parsed.duplicates, ...txt.duplicates],
    optionEntries: [...(parsed.optionEntries || []), ...txt.entries],
    srvMinTTL,
  });
}

export const MongoUri = Object.freeze({ parse: parseMongoUri, resolve: resolveMongoUri });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoUri`, `parseMongoUri`, `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername`, `normalizeMechanism`.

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
- Relevant source-read environment keys: `APP_ENV`, `APP_NAME`, `DATABASE_URL`, `DB_CONNECTION`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `DB_URI`, `DB_USER`, `MONGODB_URI`, `MONGO_ANALYTICS_DATABASE`, `MONGO_ANALYTICS_URI`, `MONGO_APP_NAME`, `MONGO_AUDIT_COLLECTION`, `MONGO_AUDIT_DATABASE`, `MONGO_AUDIT_ENABLED`, `MONGO_AUDIT_INCLUDE_VALUES`, `MONGO_AUDIT_KEY_ID`, `MONGO_AUDIT_MINIMUM_KEY_BYTES`, `MONGO_AUDIT_REDACT_FIELDS`, `MONGO_AUDIT_REQUIRED`, `MONGO_AUDIT_REQUIRE_TRANSACTION`, `MONGO_AUDIT_SECRET` and 198 more.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:config/database.js` | No public symbol inferred; see source excerpt. | `229e0ac5f766` |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:core/auth.js` | `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername` | `0d2ecc84ddfb` |

## Related pages

- [Host Lists and Ports](/docs/1.x/rawmongo/connection/host-lists-and-ports)
- [Credentials and Authentication Source](/docs/1.x/rawmongo/connection/credentials-and-authentication-source)
