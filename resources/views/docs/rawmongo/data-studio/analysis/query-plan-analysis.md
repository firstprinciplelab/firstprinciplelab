---
id: "rawmongo-data-studio-analysis-query-plan-analysis"
title: "Query Plan Analysis"
description: "Understand Query Plan Analysis within Analysis, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-analysis"
pageType: "concept"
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
# Query Plan Analysis

Understand Query Plan Analysis within Analysis, including topology, correctness, failure, and production behavior.

> **Book:** Data Studio  
> **Section:** Analysis  
> **Layer:** Data Studio control plane  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Query Plan Analysis** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about query plan analysis. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryPlanAnalyzer, QueryPlanAst, SchemaDriftAnalyzer, normalizedCollectionOptions, normalizedIndex, IndexCoverageAnalyzer } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/093-query-plan-analysis/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryPlanAnalyzer } from '#rawmongo/studio';

export async function main() {
    const explain = { queryPlanner: { winningPlan: { stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: 'tenant_email' } } }, executionStats: { nReturned: 10, totalDocsExamined: 10, totalKeysExamined: 10, executionTimeMillis: 3 } };
const report = new QueryPlanAnalyzer().analyze(explain, { maxExaminedRatio: 10, maxExecutionMs: 100 });
assert.equal(report.ok, true);
assert.equal(report.stats.ratio, 1);
print('query-plan-analysis', report);
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryPlanAnalyzer`, `QueryPlanAst`, `SchemaDriftAnalyzer`, `normalizedCollectionOptions`, `normalizedIndex`, `IndexCoverageAnalyzer`, `SeedSafetyAnalyzer`.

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
- Relevant source-read environment keys: `APP_ENV`, `NODE_ENV`.

## Testing

```bash
node --check resources/docs/rawmongo/examples/093-query-plan-analysis/index.js
node resources/docs/rawmongo/examples/093-query-plan-analysis/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/analysis/QueryPlanAnalyzer.js` | `QueryPlanAnalyzer`, `QueryPlanAst` | `a29b715a91c2` |
| `rawmongo:studio/analysis/SchemaDriftAnalyzer.js` | `SchemaDriftAnalyzer`, `normalizedCollectionOptions`, `normalizedIndex` | `6f262ff969b3` |
| `rawmongo:studio/analysis/IndexCoverageAnalyzer.js` | `IndexCoverageAnalyzer` | `7d5a33a26673` |
| `rawmongo:studio/analysis/SeedSafetyAnalyzer.js` | `SeedSafetyAnalyzer` | `a4886dc90d7c` |

## Related pages

- [Schema Drift](/docs/1.x/rawmongo/data-studio/analysis/schema-drift)
- [Query Plan Policy](/docs/1.x/rawmongo/data-studio/analysis/query-plan-policy)
