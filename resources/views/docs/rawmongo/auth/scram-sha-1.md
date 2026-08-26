---
id: "rawmongo-auth-scram-sha-1"
title: "SCRAM-SHA-1"
description: "SCRAM-SHA-1 module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "driver-auth"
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
# SCRAM-SHA-1

SCRAM-SHA-1 module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Driver Authentication  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **SCRAM-SHA-1** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about scram-sha-1. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AuthMechanismRegistry, MongoX509Auth, PlainAuth, ScramSHA1, ScramSHA256, createAuthMechanism } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/auth.js` and is included to show the current contract shape without inventing an API.

````js
/** Bounded, freezeable first-party mechanism registry. */
export class AuthMechanismRegistry {
  constructor(options = {}) {
    this._mechanisms = new Map();
    this._frozen = false;
    this.register('SCRAM-SHA-256', (mechanismOptions) => new ScramSHA256(mechanismOptions));
    this.register('SCRAM-SHA-1', (mechanismOptions) => new ScramSHA1(mechanismOptions));
    this.register('MONGODB-X509', () => new MongoX509Auth());
    this.register('PLAIN', () => new PlainAuth());
    for (const [name, factory] of Object.entries(options.mechanisms || {})) {
      this.register(name, factory, { replace: true });
    }
    if (options.freeze === true) this.freeze();
  }

  register(name, factory, options = {}) {
    if (this._frozen) throw new RawMongoConfigurationError('Authentication mechanism registry is frozen.');
    const normalized = normalizeMechanism(name);
    if (typeof factory !== 'function') throw new TypeError('Authentication mechanism factory must be a function.');
    if (this._mechanisms.has(normalized) && options.replace !== true) {
      throw new RawMongoConfigurationError(`Authentication mechanism already registered: ${normalized}`);
    }
    this._mechanisms.set(normalized, factory);
    return this;
  }

  has(name) { return this._mechanisms.has(normalizeMechanism(name)); }
  names() { return Object.freeze(Array.from(this._mechanisms.keys())); }
  freeze() { this._frozen = true; return this; }
  create(name, options = {}) {
    const normalized = normalizeMechanism(name);
    const factory = this._mechanisms.get(normalized);
    if (!factory) throw new RawMongoConfigurationError(`Unsupported MongoDB authentication mechanism: ${normalized}`);
    const value = factory(options);
    if (!value || typeof value.execute !== 'function') {
      throw new RawMongoConfigurationError(`Authentication mechanism factory '${normalized}' did not return an execute-capable mechanism.`);
    }
    return value;
  }
}

export const defaultAuthMechanisms = new AuthMechanismRegistry({ freeze: true });

export function createAuthMechanism(name, options = {}, registry = defaultAuthMechanisms) {
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername`, `normalizeMechanism`, `MongoUri`, `parseMongoUri`, `AbstractCursor`, `Admin`, `AggregationCursor`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`.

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

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/auth.js` | `AuthMechanismRegistry`, `MongoX509Auth`, `PlainAuth`, `ScramSHA1`, `ScramSHA256`, `createAuthMechanism`, `defaultAuthMechanisms`, `escapeUsername` | `0d2ecc84ddfb` |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [SCRAM-SHA-256](/docs/1.x/rawmongo/auth/scram-sha-256)
- [X.509](/docs/1.x/rawmongo/auth/x-509)
