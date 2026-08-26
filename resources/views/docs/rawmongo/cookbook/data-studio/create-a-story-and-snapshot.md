---
id: "rawmongo-cookbook-data-studio-create-a-story-and-snapshot"
title: "Create a story and snapshot"
description: "Complete Create a story and snapshot through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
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
# Create a story and snapshot

Complete Create a story and snapshot through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Data Studio Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Create a story and snapshot** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about create a story and snapshot. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { backfillTemplate, castTemplate, definitionTemplate, eventTemplate, factoryTemplate, migrationTemplate } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/095-data-stories-and-snapshots/index.js`.

```js
'use strict';

import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assert, isMain, print } from '../_shared.mjs';
import { DataStoryDefinition, DataSnapshotManager } from '#rawmongo/studio';

class Story extends DataStoryDefinition {
  static id = 'users.default';
  static subject = 'users';
  static story = 'default';
  static data = Object.freeze({ users: [{ id: 'u1', name: 'Ada' }] });
  static expected = Object.freeze({ count: 1 });
}

export async function main() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawmongo-snapshot-'));
  try {
    const definition = Story.describe();
    const manager = new DataSnapshotManager({ root, path: 'snapshots' });
    const result = await manager.compare(
      definition.subject,
      definition.story,
      { definition, output: definition.data },
      { update: true },
    );
    assert.equal(result.ok, true);
    assert.equal(result.updated, true);
    print('data-stories-and-snapshots', { definition, snapshot: result });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `backfillTemplate`, `castTemplate`, `definitionTemplate`, `eventTemplate`, `factoryTemplate`, `migrationTemplate`, `modelTemplate`, `observerTemplate`, `projectionTemplate`, `queryTemplate`, `repositoryTemplate`, `schemaTemplate`, `scopeTemplate`, `seedTemplate`, `storyTemplate`, `templateContext`, `testTemplate`, `validatorTemplate`.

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
node --check resources/docs/rawmongo/examples/095-data-stories-and-snapshots/index.js
node resources/docs/rawmongo/examples/095-data-stories-and-snapshots/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/generation/DataTemplates.js` | `backfillTemplate`, `castTemplate`, `definitionTemplate`, `eventTemplate`, `factoryTemplate`, `migrationTemplate`, `modelTemplate`, `observerTemplate` | `eaabf794b504` |
| `rawmongo:studio/testing/DataSnapshotManager.js` | `DataSnapshotManager` | `cf8ab02fbdb6` |
| `rawmongo:studio/registry/DataStoryLoader.js` | `DataStoryLoader` | `25687922ce99` |
| `rawmongo:studio/contracts/DataStoryDefinition.js` | `DataStoryDefinition` | `c32ffec4a44b` |

## Related pages

- [Run deterministic seeds](/docs/1.x/rawmongo/cookbook/data-studio/run-deterministic-seeds)
- [Start the local Studio server](/docs/1.x/rawmongo/cookbook/data-studio/start-the-local-studio-server)
