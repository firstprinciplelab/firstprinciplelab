---
id: "rawmongo-data-studio-runtime-vs-studio-boundary"
title: "Runtime vs Studio Boundary"
description: "Runtime vs Studio Boundary module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Runtime vs Studio Boundary

Runtime vs Studio Boundary module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Data Studio  
> **Section:** Data Studio — Introduction  
> **Layer:** Data Studio control plane  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Runtime vs Studio Boundary** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about runtime vs studio boundary. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioManager, createDataStudio, installDataStudio, DataDefinitionRegistry, assertBinaryBsonCodec, inspectBsonCodec } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/DataStudioManager.js` and is included to show the current contract shape without inventing an API.

````js
async queryExplain(name, options = {}) { const definition = await this.show('query', name, options); const model = definition.model || (definition.modelName ? resolveService(this.app, [definition.modelName], null) : null); const query = typeof model?.query === 'function' ? model.query() : null; if (!query) return Object.freeze({ ok: false, query: definition, error: 'model-query-unavailable' }); let builder = query; for (const [field, value] of Object.entries(definition.filter || {})) builder = builder.where?.(field, value) || builder; if (definition.sort) builder = builder.orderBy?.(definition.sort) || builder; if (definition.limit) builder = builder.limit?.(definition.limit) || builder; const explain = await (builder.explain?.(options) ?? builder.toCollection?.()?.find?.(definition.filter || {}).explain?.()); return Object.freeze({ ok: true, definition, explain: redact(explain), analysis: this.analyzers.query.analyze(explain || {}, options.policy || {}) }); }

  runtimeSnapshot() { const mongo = this.mongo(); return Object.freeze({ available: Boolean(mongo), manager: redact(mongo?.snapshot?.() || null), health: redact(mongo?.health?.() || null) }); }
  configSnapshot() { return redact(this.config); }
  metrics() { return Object.freeze({ uptimeMs: Date.now() - this.startedAt, definitions: this.registry.size(), stories: this.stories.records?.size || 0, ...this.counters }); }
  async health() { const manifest = this.config.manifest.required ? await this.verifyManifest({ required: true }).catch((error) => ({ ok: false, error: error.message })) : { ok: true, required: false }; return Object.freeze({ ok: this.config.enabled && manifest.ok !== false, enabled: this.config.enabled, profile: this.config.profile, manifest, registry: this.registry.snapshot(), runtime: this.runtimeSnapshot() }); }
  async doctor(options = {}) { try { await this.discover({ refresh: options.refresh }); const validation = await this.validate(null, { all: true, strict: true }); const lint = await this.lint(); const manifest = options.requireManifest ? await this.verifyManifest({ required: true }) : await this.manifest.verify({ required: false }); return Object.freeze({ ok: validation.ok && lint.ok && manifest.ok !== false, health: await this.health(), validation, lint, manifest, runtime: this.runtimeSnapshot(), config: this.configSnapshot() }); } catch (error) { this.counters.errors++; return Object.freeze({ ok: false, error: { name: error.name, code: error.code || null, message: error.message } }); } }

  assertMutation(operation, options = {}) { if (!this.config.safety.cliMutations && options.allowMutation !== true) throw new DataMutationDeniedError(operation, { reason: 'DATA_STUDIO_CLI_MUTATIONS is disabled' }); if (this.config.safety.requireReason && !options.reason) throw new DataMutationDeniedError(operation, { reason: 'A mutation reason is required' }); if (options.apply !== true) throw new DataMutationDeniedError(operation, { reason: '--apply is required' }); return true; }
  async clear(options = {}) { this.assertMutation('clear', options); await Promise.all([this.config.storage.previews, this.config.storage.snapshots].map((relative) => rm(path.resolve(this.root, relative), { recursive: true, force: true }))); return { ok: true, cleared: [this.config.storage.previews, this.config.storage.snapshots] }; }
  studio(options = {}) { if (!this._server) this._server = new DataStudioServer({ manager: this, host: options.host || this.config.studio.host, port: options.port ?? this.config.studio.port, token: options.token, readOnly: this.config.studio.readOnly, allowRemote: options.allowRemote ?? this.config.studio.allowRemote }); return this._server; }
  async close() { await this._server?.close?.(); this._server = null; }
}

function readConfig(app) { const config = resolveService(app, ['config'], null); try { return config?.get?.('data-studio') || config?.get?.('dataStudio') || {}; } catch { return {}; } }
function mergeConfig(base, overrides) { const output = clone(base); for (const [key, value] of Object.entries(overrides || {})) output[key] = value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object' ? { ...output[key], ...value } : value; return output; }
export function createDataStudio(options = {}) { return new DataStudioManager(options); }
export default DataStudioManager;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioManager`, `createDataStudio`, `installDataStudio`, `DataDefinitionRegistry`, `assertBinaryBsonCodec`, `inspectBsonCodec`.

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
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |

## Related pages

- [What Data Studio Is](/docs/1.x/rawmongo/data-studio)
- [Install Data Studio](/docs/1.x/rawmongo/data-studio/install-data-studio)
