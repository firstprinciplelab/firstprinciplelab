---
id: "rawmongo-integrations-canonical-service-bindings"
title: "Canonical Service Bindings"
description: "Understand Canonical Service Bindings within RawNode Framework Integration, including topology, correctness, failure, and production behavior."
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
# Canonical Service Bindings

Understand Canonical Service Bindings within RawNode Framework Integration, including topology, correctness, failure, and production behavior.

> **Book:** Framework Integration  
> **Section:** RawNode Framework Integration  
> **Layer:** RawNode framework integration  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

RawNode integration binds RawMongo into Foundation, request context, configuration, Cache, Validator, Events, Redis, Faker, Auth, Access, Session, HTTP, Live, Security, Monitor, and Console while keeping RawMongo’s own persistence contracts authoritative.

Within that architecture, **Canonical Service Bindings** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about canonical service bindings. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoServiceProvider, MongoContext, getMongoContext, runMongoContext, setMongoContextValue } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/010-application-service-provider/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoServiceProvider } from '#rawmongo/integrations';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const bindings = new Map();
const app = {
  singleton(key, factory) { bindings.set(key, { factory, value: undefined }); },
  bind(key, factory) { this.singleton(key, factory); },
  has(key) { return bindings.has(key); },
  resolve(key) {
    if (key === 'config') return { get(path) { if (path === 'rawmongo') return { enabled: true, database: 'cookbook', commands: false }; if (path === 'database.connections') return { mongodb: { host: '127.0.0.1', port: 27017, database: 'cookbook' } }; } };
    const entry = bindings.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  },
};
const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
const provider = new RawMongoServiceProvider(app, { client, commands: false });
provider.register();
assert.equal(app.resolve('rawmongo.client'), client);
assert.equal(typeof app.resolve('rawmongo.unitOfWork'), 'function');
await provider.boot();
await provider.teardown();
print('application-service-provider', { bindings: [...bindings.keys()].sort() });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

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

```bash
node --check resources/docs/rawmongo/examples/010-application-service-provider/index.js
node resources/docs/rawmongo/examples/010-application-service-provider/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:integrations/RawMongoServiceProvider.js` | `RawMongoServiceProvider` | `7691c3ab6271` |
| `rawmongo:config/database.js` | No public symbol inferred; see source excerpt. | `229e0ac5f766` |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:context.js` | `MongoContext`, `getMongoContext`, `runMongoContext`, `setMongoContextValue` | `fb1adc9b90cf` |

## Related pages

- [`config/rawmongo.js`](/docs/1.x/rawmongo/integrations/config-rawmongo-js)
- [Application Helpers](/docs/1.x/rawmongo/integrations/application-helpers)
