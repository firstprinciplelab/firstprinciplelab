---
id: "rawmongo-integrations-configuration-ownership"
title: "Configuration Ownership"
description: "Understand Configuration Ownership within RawNode Framework Integration, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "integrations"
group: "integrations"
pageType: "concept"
layer: "integration"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Configuration Ownership

Understand Configuration Ownership within RawNode Framework Integration, including topology, correctness, failure, and production behavior.

> **Book:** Framework Integration  
> **Section:** RawNode Framework Integration  
> **Layer:** RawNode framework integration  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

RawNode integration binds RawMongo into Foundation, request context, configuration, Cache, Validator, Events, Redis, Faker, Auth, Access, Session, HTTP, Live, Security, Monitor, and Console while keeping RawMongo’s own persistence contracts authoritative.

Within that architecture, **Configuration Ownership** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about configuration ownership. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoServiceProvider, MongoContext, getMongoContext, runMongoContext, setMongoContextValue } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `integrations/RawMongoServiceProvider.js` and is included to show the current contract shape without inventing an API.

````js
} else this.fieldProtector = this.options.fieldProtector || null;

    const audit = this.settings.orm?.audit || {};
    if (audit.enabled === true) {
      const secret = audit.secret || audit.key;
      if (!secret && audit.required === true) {
        throw new RawMongoConfigurationError('RawMongo tamper-evident audit is required but no purpose-specific key is configured.', {
          code: 'RAWMONGO_AUDIT_KEY_REQUIRED',
        });
      }
      if (secret) {
        this.auditChain = this.options.auditChain || new RawMongoAuditChain({
          secret,
          keyId: audit.keyId,
          stream: audit.stream,
          minimumKeyBytes: audit.minimumKeyBytes,
        });
        this.auditLedger = this.options.auditLedger || new RawMongoAuditLedger(this.client, {
          chain: this.auditChain,
          dbName: audit.database || database,
          collection: audit.collection,
          stateCollection: audit.stateCollection,
          stream: audit.stream,
          requireTransaction: audit.requireTransaction !== false,
        });
        this.auditTrail = this.options.auditTrail || new AuditTrail(this.client, {
          dbName: audit.database || database,
          collection: audit.collection,
          includeValues: audit.includeValues === true,
          redactFields: audit.redactFields,
          chain: this.auditChain,
          ledger: this.auditLedger,
        });
      }
    }

    this._bindSingleton('mongoClient', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.client', () => this.client, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.manager', () => this.manager, { replace: this.options.replace === true });
    this._bindSingleton('rawmongo.connection', () => (name = null) => this.manager.client(name));
    this._bindSingleton('rawmongo.db', () => (name = null, dbName = null, options = {}) => this.manager.db(name, dbName, options));
    this._bindSingleton('rawmongo.model', () => (ModelClass, options = {}) => this.manager.model(ModelClass, options));
    this._bindSingleton('rawmongo.diagnostics', () => () => ({ manager: this.manager.snapshot(), client: this.client.diagnostics?.() || null }));
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoServiceProvider`, `MongoContext`, `getMongoContext`, `runMongoContext`, `setMongoContextValue`.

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

- **Errors:** `RAWMONGO_AUDIT_KEY_REQUIRED`, `RAWMONGO_CONFIGURATION_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:integrations/RawMongoServiceProvider.js` | `RawMongoServiceProvider` | `7691c3ab6271` |
| `rawmongo:config/database.js` | No public symbol inferred; see source excerpt. | `229e0ac5f766` |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:context.js` | `MongoContext`, `getMongoContext`, `runMongoContext`, `setMongoContextValue` | `fb1adc9b90cf` |

## Related pages

- [RawMongoServiceProvider](/docs/1.x/rawmongo/integrations)
- [`config/database.js`](/docs/1.x/rawmongo/integrations/config-database-js)
