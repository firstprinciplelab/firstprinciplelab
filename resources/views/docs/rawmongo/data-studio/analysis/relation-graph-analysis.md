---
id: "rawmongo-data-studio-analysis-relation-graph-analysis"
title: "Relation Graph Analysis"
description: "Understand Relation Graph Analysis within Analysis, including topology, correctness, failure, and production behavior."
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
# Relation Graph Analysis

Understand Relation Graph Analysis within Analysis, including topology, correctness, failure, and production behavior.

> **Book:** Data Studio  
> **Section:** Analysis  
> **Layer:** Data Studio control plane  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Relation Graph Analysis** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about relation graph analysis. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
nodeId = nodes.length;
      const node = Object.freeze({
        id: nodeId,
        stage,
        path,
        parent,
        relation,
        details: frozen(nodeDetails(value)),
      });
      nodes.push(node);
      if (parent == null) roots.push(nodeId);
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === 'rejectedPlans' || key === 'cachedPlan') continue;
      if (Array.isArray(child)) {
        for (let index = 0; index < child.length; index++) {
          const item = child[index];
          if (item && typeof item === 'object') visit(item, `${path}.${key}[${index}]`, nodeId, key);
        }
      } else if (child && typeof child === 'object') {
        visit(child, `${path}.${key}`, nodeId, key);
      }
    }
    return nodeId;
  };

  const candidates = [
    explain.queryPlanner?.winningPlan,
    explain.queryPlanner?.winningPlan?.queryPlan,
    explain.executionStats?.executionStages,
    explain.stages,
    explain.shards,
    explain,
  ].filter(Boolean);
  for (let index = 0; index < candidates.length; index++) visit(candidates[index], `$root[${index}]`);

  const execution = explain.executionStats
    || explain.stages?.at?.(-1)?.$cursor?.executionStats
    || explain.queryPlanner?.winningPlan?.executionStats
    || {};
  const planner = explain.queryPlanner || explain.stages?.find?.((entry) => entry?.$cursor)?.$cursor?.queryPlanner || {};
  const server = explain.serverInfo || {};
  const shards = explain.shards || {};
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryPlanAnalyzer`, `QueryPlanAst`, `SchemaDriftAnalyzer`, `normalizedCollectionOptions`, `normalizedIndex`, `IndexCoverageAnalyzer`, `RelationGraphAnalyzer`.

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
| `rawmongo:studio/analysis/QueryPlanAnalyzer.js` | `QueryPlanAnalyzer`, `QueryPlanAst` | `a29b715a91c2` |
| `rawmongo:studio/analysis/SchemaDriftAnalyzer.js` | `SchemaDriftAnalyzer`, `normalizedCollectionOptions`, `normalizedIndex` | `6f262ff969b3` |
| `rawmongo:studio/analysis/IndexCoverageAnalyzer.js` | `IndexCoverageAnalyzer` | `7d5a33a26673` |
| `rawmongo:studio/analysis/RelationGraphAnalyzer.js` | `RelationGraphAnalyzer` | `87aa4cb46258` |

## Related pages

- [Dependency Graph](/docs/1.x/rawmongo/data-studio/analysis/dependency-graph)
- [Index Coverage](/docs/1.x/rawmongo/data-studio/analysis/index-coverage)
