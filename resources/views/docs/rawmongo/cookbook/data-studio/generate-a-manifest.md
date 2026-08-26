---
id: "rawmongo-cookbook-data-studio-generate-a-manifest"
title: "Generate a manifest"
description: "Complete Generate a manifest through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-studio"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Generate a manifest

Complete Generate a manifest through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Data Studio Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Generate a manifest** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about generate a manifest. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataManifestValidator, DataManifestManager, captureRawMongoSurface, compareRawMongoSurface } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/096-data-studio-manifest/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataManifestCompiler } from '#rawmongo/studio';

export async function main() {
  const compiler = new DataManifestCompiler();
  const manifest = compiler.compile([
    {
      kind: 'model',
      id: 'users',
      version: '1.0.0',
      collection: 'users',
      fields: {},
      indexes: [],
      relations: {},
      tenancy: {},
    },
  ], { generatedAt: '2026-08-05T00:00:00.000Z' });
  assert.equal(manifest.schemaVersion >= 1, true);
  assert.equal(typeof manifest.buildId, 'string');
  print('data-studio-manifest', manifest);
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataManifestValidator`, `DataManifestManager`, `captureRawMongoSurface`, `compareRawMongoSurface`.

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

```bash
node --check resources/docs/rawmongo/examples/096-data-studio-manifest/index.js
node resources/docs/rawmongo/examples/096-data-studio-manifest/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/manifest/DataManifestValidator.js` | `DataManifestValidator` | `21be401cb905` |
| `rawmongo:studio/manifest/DataManifestManager.js` | `DataManifestManager` | `9f22caba4acb` |
| `rawmongo:compat/manifest.js` | `captureRawMongoSurface`, `compareRawMongoSurface` | `1e0a044357dd` |
| `rawmongo:MANIFEST.json` | No public symbol inferred; see source excerpt. | `52cbd0fda132` |

## Related pages

- [Define a data model contract](/docs/1.x/rawmongo/cookbook/data-studio/define-a-data-model-contract)
- [Analyze relation indexes](/docs/1.x/rawmongo/cookbook/data-studio/analyze-relation-indexes)
