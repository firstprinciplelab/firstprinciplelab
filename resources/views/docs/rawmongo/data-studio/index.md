---
id: "rawmongo-data-studio"
title: "What Data Studio Is"
description: "What Data Studio Is module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# What Data Studio Is

Data Studio is RawMongo’s design, analysis, testing, generation, and operational control plane. It does not replace the native driver, ORM, migrator, or production runtime. It consumes their canonical contracts so teams can understand and validate the complete data architecture without creating a parallel source of truth.

## Requirements and topology

Read-only discovery, compilation, manifest generation, static analysis, stories, and many previews can run without a live MongoDB server. Schema drift, query plans, collection/index inspection, cache/outbox state, migrations, and mutation workflows require the appropriate connection and topology. The local Studio server should remain loopback-bound, token-protected, and read-only unless a deliberate authorization policy enables guarded mutations.

## Core workflow

```text
definitions
→ registry and discovery
→ contract compilers
→ deterministic manifest
→ analyzers and plans
→ previews, stories, scenarios, snapshots
→ guarded operations and diagnostics
```

## What Data Studio models

- models, variables, schemas, relations, factories, seeds, migrations, queries, projections, observers, backfills, and stories;
- model/schema/index/relation/factory/validator-parity contracts;
- dependency and relation graphs;
- index coverage and model/schema parity;
- actual-vs-desired schema drift;
- explain-plan policy and query budgets;
- migration safety and backfill ownership;
- cache generations, query-cache state, outbox backlog, and runtime model diagnostics.

## Safety model

Data Studio definitions and command metadata declare whether work is static, application-booted, destructive, long-running, listener-owning, or background-owning. Destructive commands require `--apply`, a reason, environment policy, authorization, and a command lock where configured. Production mutation mode should remain disabled by default.

The Studio server should provide explicit security headers, timing-safe token authentication, bounded responses, no credential exposure, and deterministic shutdown. It must not become a general remote database administration endpoint.

## Command families

The exact command reference is generated from the current descriptors. Human-authored guidance is grouped into:

1. generators;
2. models and relations;
3. schemas and indexes;
4. migrations and backfills;
5. factories and seeds;
6. queries and plan analysis;
7. cache, events, and outbox;
8. manifests, stories, scenarios, snapshots, and testing;
9. operational diagnostics and the local Studio server.

## Runtime boundary

Studio discovery, source scanning, graph compilation, and manifest building belong to boot, authoring, CI, or explicit console workflows. They do not belong in request, WebSocket, Live action, change-stream, or worker hot paths. Production runtime code should consume frozen manifests, compiled definitions, and bounded snapshots.

Continue with [DataStudioManager](/docs/1.x/rawmongo/data-studio/data-studio-manager), [Registry and Discovery](/docs/1.x/rawmongo/data-studio/registry-and-discovery), and [Data Studio CLI](/docs/1.x/rawmongo/data-studio/cli/generators).
