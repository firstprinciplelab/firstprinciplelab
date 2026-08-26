---
id: "rawmongo-data-studio-analysis-slow-query-inspection"
title: "Slow Query Inspection"
description: "Understand Slow Query Inspection within Analysis, including topology, correctness, failure, and production behavior."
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
# Slow Query Inspection

Understand Slow Query Inspection within Analysis, including topology, correctness, failure, and production behavior.

> **Book:** Data Studio  
> **Section:** Analysis  
> **Layer:** Data Studio control plane  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Slow Query Inspection** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about slow query inspection. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryPlanAnalyzer, QueryPlanAst, SchemaDriftAnalyzer, normalizedCollectionOptions, normalizedIndex, IndexCoverageAnalyzer } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/analysis/QueryPlanAnalyzer.js` and is included to show the current contract shape without inventing an API.

````js
keysExamined: stats.keysExamined, returned: stats.returned, ratio: stats.keyRatio,
      }));
    }
    if (stats.executionTimeMillis != null && stats.executionTimeMillis > finite(policy.maxExecutionMs, 1_000)) {
      issues.push(issue(
        policy.rejectSlow === true ? 'error' : 'warning',
        'DATA_QUERY_SLOW',
        `Query took ${stats.executionTimeMillis}ms.`,
        { executionTimeMillis: stats.executionTimeMillis, maximum: finite(policy.maxExecutionMs, 1_000) },
      ));
    }
    if (stats.spills > 0 || stats.usedDisk) {
      issues.push(issue(
        policy.rejectDiskSpill === true ? 'error' : 'warning',
        'DATA_QUERY_DISK_SPILL',
        'Query plan spilled intermediate data to disk.',
        { spills: stats.spills, usedDisk: stats.usedDisk },
        ast.nodes.filter((node) => finite(node.details?.spills) > 0 || node.details?.usedDisk === true),
      ));
    }
    if (expensive.length) {
      issues.push(issue('info', 'DATA_QUERY_EXPENSIVE_AGGREGATION', 'Aggregation contains stages that deserve cardinality and index review.', {
        stages: expensive.map((node) => node.stage),
      }, expensive));
    }
    if (rejectedPlans.length > finite(policy.maxRejectedPlans, 8)) {
      issues.push(issue('info', 'DATA_QUERY_MANY_REJECTED_PLANS', `Planner evaluated ${rejectedPlans.length} rejected plans.`, { count: rejectedPlans.length }));
    }
    if (writes.length && policy.readOnly === true) {
      issues.push(issue('error', 'DATA_QUERY_WRITE_STAGE', 'Read-only query policy encountered a write execution stage.', { stages: writes.map((node) => node.stage) }, writes));
    }
    if (policy.requireIndex === true && !indexScans.length) {
      issues.push(issue('error', 'DATA_QUERY_INDEX_REQUIRED', 'Query policy requires an index scan but none was present.'));
    }

    const indexes = ast.indexes();
    const recommendations = [];
    if (collectionScans.length) recommendations.push('Add an index matching equality predicates, sort fields, then range predicates.');
    if (blockingSorts.length) recommendations.push('Extend a compound index so its key order can satisfy the requested sort.');
    if (stats.ratio > finite(policy.maxExaminedRatio, 100)) recommendations.push('Reduce scan selectivity or add a partial/compound index aligned with tenant and soft-delete predicates.');
    if (intersections.length) recommendations.push('Benchmark a single compound index against the current index intersection.');
    if (stats.usedDisk) recommendations.push('Reduce aggregation cardinality before sort/group stages or add supporting indexes.');

    return Object.freeze({
````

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/analysis/QueryPlanAnalyzer.js` | `QueryPlanAnalyzer`, `QueryPlanAst` | `a29b715a91c2` |
| `rawmongo:studio/analysis/SchemaDriftAnalyzer.js` | `SchemaDriftAnalyzer`, `normalizedCollectionOptions`, `normalizedIndex` | `6f262ff969b3` |
| `rawmongo:studio/analysis/IndexCoverageAnalyzer.js` | `IndexCoverageAnalyzer` | `7d5a33a26673` |
| `rawmongo:studio/analysis/SeedSafetyAnalyzer.js` | `SeedSafetyAnalyzer` | `a4886dc90d7c` |

## Related pages

- [Query Guard](/docs/1.x/rawmongo/data-studio/analysis/query-guard)
- [Query Benchmarking](/docs/1.x/rawmongo/data-studio/analysis/query-benchmarking)
