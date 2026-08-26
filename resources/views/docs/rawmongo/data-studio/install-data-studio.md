---
id: "rawmongo-data-studio-install-data-studio"
title: "Install Data Studio"
description: "Install Data Studio module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-intro"
pageType: "module"
layer: "studio"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Install Data Studio

Install Data Studio module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Data Studio  
> **Section:** Data Studio — Introduction  
> **Layer:** Data Studio control plane  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Install Data Studio** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about install data studio. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioManager, createDataStudio, installDataStudio, DataDefinitionRegistry } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/DataStudioManager.js` and is included to show the current contract shape without inventing an API.

````js
studio(options = {}) { if (!this._server) this._server = new DataStudioServer({ manager: this, host: options.host || this.config.studio.host, port: options.port ?? this.config.studio.port, token: options.token, readOnly: this.config.studio.readOnly, allowRemote: options.allowRemote ?? this.config.studio.allowRemote }); return this._server; }
  async close() { await this._server?.close?.(); this._server = null; }
}

function readConfig(app) { const config = resolveService(app, ['config'], null); try { return config?.get?.('data-studio') || config?.get?.('dataStudio') || {}; } catch { return {}; } }
function mergeConfig(base, overrides) { const output = clone(base); for (const [key, value] of Object.entries(overrides || {})) output[key] = value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object' ? { ...output[key], ...value } : value; return output; }
export function createDataStudio(options = {}) { return new DataStudioManager(options); }
export default DataStudioManager;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioManager`, `createDataStudio`, `installDataStudio`, `DataDefinitionRegistry`.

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
| `rawmongo:studio/DataStudioManager.js` | `DataStudioManager`, `createDataStudio` | `ec41894b26f1` |
| `rawmongo:studio/index.js` | `installDataStudio` | `e071e85f8b5f` |
| `rawmongo:studio/registry/DataDefinitionRegistry.js` | `DataDefinitionRegistry` | `090df139aa52` |

## Related pages

- [Runtime vs Studio Boundary](/docs/1.x/rawmongo/data-studio/runtime-vs-studio-boundary)
- [DataStudioManager](/docs/1.x/rawmongo/data-studio/data-studio-manager)
