---
id: "rawmongo-data-studio-design-index-plans"
title: "Index Plans"
description: "Complete Index Plans through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-design"
pageType: "how-to"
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
# Index Plans

Complete Index Plans through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Data Studio  
> **Section:** Design & Development Workflows  
> **Layer:** Data Studio control plane  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Index Plans** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about index plans. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataGenerator, DataScenario, FakeClock, MemoryCollection, MemoryCursor, MemoryDb } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/generation/DataGenerator.js` and is included to show the current contract shape without inventing an API.

````js
'use strict';

import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DataGenerationError } from '../errors/DataStudioError.js';
import { assertNoSymlinkEscape, bool, digest, exists, rootOf, safeRelative, within } from '../support/index.js';
import { DataPresetRegistry } from './DataPresetRegistry.js';
import * as Templates from './DataTemplates.js';

export class DataGenerator {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root); this.generation = options.generation || null; this.presets = options.presets || new DataPresetRegistry(); }

  async generate(kind, name, options = {}) {
    const preset = this.presets.get(options.preset || 'default') || {};
    const context = Templates.templateContext(name, { ...preset, ...options });
    const writes = buildWrites(kind, context, options);
    if (!writes.length) throw new DataGenerationError(`Unsupported data artifact kind: ${kind}`);
    const plan = this.generation?.plan ? this.generation.plan(`data:${kind}:${context.base}`, { metadata: { generator: 'data-studio', kind, name: context.base } }) : new FallbackPlan(this.root, `data:${kind}:${context.base}`);
    for (const entry of writes) {
      const target = this.generation?.path ? this.generation.path(entry.path) : within(this.root, entry.path);
      await assertNoSymlinkEscape(this.root, target);
      if (this.generation?.write) this.generation.write(plan, entry.path, entry.content, { overwrite: options.force === true, force: options.force === true });
      else plan.write(target, entry.content, { overwrite: options.force === true, force: options.force === true });
    }
    return await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
  }
}

function buildWrites(kind, ctx, options) {
  const timestamp = utcTimestamp(); const story = options.storyName || (typeof options.story === 'string' ? options.story : 'default');
  const map = {
    model: [{ path: `app/Models/${ctx.base}.js`, content: Templates.modelTemplate(ctx) }],
    definition: [{ path: `app/Data/Definitions/${ctx.base}DataDefinition.js`, content: Templates.definitionTemplate(ctx) }],
    schema: [{ path: `database/schemas/${ctx.kebab}.js`, content: Templates.schemaTemplate(ctx) }],
    migration: [{ path: `database/migrations/${timestamp}_create_${ctx.collection}_collection.js`, content: Templates.migrationTemplate(ctx, timestamp) }],
    factory: [{ path: `app/Factories/${ctx.base}Factory.js`, content: Templates.factoryTemplate(ctx) }],
    seed: [{ path: `app/Seeds/${ctx.base}Seed.js`, content: Templates.seedTemplate(ctx) }],
    repository: [{ path: `app/Repositories/${ctx.base}Repository.js`, content: Templates.repositoryTemplate(ctx) }],
    observer: [{ path: `app/Observers/${ctx.base}Observer.js`, content: Templates.observerTemplate(ctx) }],
    validator: [{ path: `app/Validators/${ctx.base}DataValidator.js`, content: Templates.validatorTemplate(ctx) }],
    event: [{ path: `app/Events/${ctx.base}Created.js`, content: Templates.eventTemplate(ctx) }],
    query: [{ path: `app/Data/Queries/Active${ctx.base}Query.js`, content: Templates.queryTemplate(ctx) }],
    projection: [{ path: `app/Data/Projections/${ctx.base}SummaryProjection.js`, content: Templates.projectionTemplate(ctx) }],
    scope: [{ path: `app/Data/Scopes/Active${ctx.base}Scope.js`, content: Templates.scopeTemplate(ctx) }],
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataGenerator`, `DataScenario`, `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter`.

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

- **Events:** `close`, `open`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/generation/DataGenerator.js` | `DataGenerator` | `1a8a5d30fa57` |
| `rawmongo:studio/testing/DataScenario.js` | `DataScenario` | `312321898e18` |
| `rawmongo:topology/index.js` | No public symbol inferred; see source excerpt. | `cf9d5be650a6` |
| `rawmongo:testing/index.js` | `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter` | `39918a6f58ec` |

## Related pages

- [Schema Plans](/docs/1.x/rawmongo/data-studio/design/schema-plans)
- [Factory Registry](/docs/1.x/rawmongo/data-studio/design/factory-registry)
