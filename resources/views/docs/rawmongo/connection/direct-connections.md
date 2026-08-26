---
id: "rawmongo-connection-direct-connections"
title: "Direct Connections"
description: "Understand Direct Connections within URI & Connection Configuration, including topology, correctness, failure, and production behavior."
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
# Direct Connections

Understand Direct Connections within URI & Connection Configuration, including topology, correctness, failure, and production behavior.

> **Book:** Native Driver  
> **Section:** URI & Connection Configuration  
> **Layer:** native MongoDB driver  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Direct Connections** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about direct connections. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
if (options.directConnection === true && options.loadBalanced === true) {
    throw configurationError('directConnection and loadBalanced cannot both be true.');
  }
  if (options.loadBalanced === true) {
    if (parsed.hosts.length !== 1) throw configurationError('loadBalanced=true requires exactly one host.');
    if (options.replicaSet) throw configurationError('loadBalanced and replicaSet cannot be combined.');
    if (options.directConnection === true) throw configurationError('loadBalanced and directConnection cannot be combined.');
  }
  if (options.minPoolSize != null && options.maxPoolSize != null && options.minPoolSize > options.maxPoolSize) {
    throw configurationError('minPoolSize cannot exceed maxPoolSize.');
  }
  if (options.maxPoolSize === 0) throw configurationError('maxPoolSize must be at least 1.');
  if (options.maxConnecting === 0) throw configurationError('maxConnecting must be at least 1.');
  if (options.readPreference === 'primary' && Array.isArray(options.readPreferenceTags) && options.readPreferenceTags.length) {
    throw configurationError('readPreferenceTags cannot be used with primary read preference.');
  }
  return options;
}

function freezeParsed(parsed) {
  const frozenOptions = Object.freeze({ ...parsed.options });
  const frozenHosts = Object.freeze(parsed.hosts.map((host) => Object.freeze({ ...host })));
  return Object.freeze({
    ...parsed,
    hosts: frozenHosts,
    options: frozenOptions,
    duplicates: Object.freeze([...(parsed.duplicates || [])]),
    optionEntries: Object.freeze([...(parsed.optionEntries || [])]),
  });
}

export function parseMongoUri(uri, options = {}) {
  const input = String(uri || '').trim();
  const match = /^(mongodb(?:\+srv)?:\/\/)([^/?#]*)(?:\/([^?#]*))?(?:\?([^#]*))?(?:#.*)?$/i.exec(input);
  if (!match) throw configurationError('MongoDB URI must start with mongodb:// or mongodb+srv://');

  const scheme = match[1].slice(0, -3).toLowerCase();
  const isSrv = scheme === 'mongodb+srv';
  const authority = match[2];
  const dbName = decode(match[3] || '', 'database name') || 'test';
  const at = authority.lastIndexOf('@');
  const userInfo = at >= 0 ? authority.slice(0, at) : '';
  const hostText = at >= 0 ? authority.slice(at + 1) : authority;
  const separator = userInfo.indexOf(':');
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

- [Replica Set Options](/docs/1.x/rawmongo/connection/replica-set-options)
- [Load-Balanced Connections](/docs/1.x/rawmongo/connection/load-balanced-connections)
