---
id: "rawmongo-data-studio-cli-queries"
title: "Queries"
description: "Reference the source-derived RawMongo contracts for Queries."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-cli"
pageType: "reference"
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
# Queries

Reference the source-derived RawMongo contracts for Queries.

> **Book:** Data Studio  
> **Section:** Data Studio CLI  
> **Layer:** Data Studio control plane  
> **Page type:** `reference`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Queries** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about queries. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioCommand, createDataStudioCommands, SlowQueryInspector, QueryPlanPolicy } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/console/DataStudioCommands.js` and is included to show the current contract shape without inventing an API.

````js
add('db:queries','db:queries','List reusable query definitions.', async ({ manager }) => ({ ok: true, queries: await manager.list('query') }));
  add('db:query:show','db:query:show {name}','Show one query definition.', async ({ input, manager }) => ({ ok: true, query: await manager.show('query', input._[0]) }));
  add('db:query:explain','db:query:explain {name}','Explain and analyze a query definition.', async ({ input, manager }) => manager.queryExplain(input._[0]));
  add('db:query:lint','db:query:lint {name}','Lint a query plan.', async ({ input, manager }) => manager.queryExplain(input._[0]));
  add('db:query:benchmark','db:query:benchmark {name} {--iterations=10}','Benchmark a query definition with bounded iterations.', async ({ input, manager }) => { const definition = await manager.show('query', input._[0]); const model = definition.model; if (!model?.query) return { ok: false, error: 'model-query-unavailable' }; return manager.queryBenchmarks.run(() => model.query().where?.(definition.filter || {}).limit?.(definition.limit || 100).get?.(), { iterations: Math.min(Number(option(input,'iterations') || 10), manager.config.limits.queryBenchmarkIterations) }); });
  add('db:slow-queries','db:slow-queries','Inspect slow RawMongo command telemetry.', async ({ manager }) => manager.slowQueries.inspect());

  add('db:cache:status','db:cache:status','Inspect RawMongo query-cache and L2 status.', async ({ manager }) => ({ ok: true, cache: manager.cache.inspect(), queryCache: manager.queryCache.inspect() }));
  add('db:cache:model','db:cache:model {model}','Inspect one model cache policy.', async ({ input, manager }) => ({ ok: true, model: input._[0], policy: (await manager.show('model', input._[0])).cache, runtime: manager.cache.inspect(input._[0]) }));
  add('db:cache:invalidate','db:cache:invalidate {model} {--reason=} {--apply}','Invalidate model query-cache generations.', async ({ input, manager }) => { manager.assertMutation('cache:invalidate', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const cache = resolveService(manager.app, ['mongo.cache.coordinator','mongo.cache'], null); if (!cache?.invalidateModel && !cache?.invalidate) throw new Error('Cache invalidation is unavailable.'); return await (cache.invalidateModel?.(input._[0]) ?? cache.invalidate?.(input._[0])); });
  add('db:cache:generations','db:cache:generations','Inspect query-cache generations.', async ({ manager }) => manager.cache.generations());

  add('db:observers','db:observers','List model observers.', async ({ manager }) => ({ ok: true, observers: await manager.list('observer') }));
  add('db:events','db:events {model?}','List model event contracts.', async ({ input, manager }) => { const models = input._[0] ? [await manager.show('model', input._[0])] : await manager.list('model'); return { ok: true, events: models.map((model) => ({ model: model.id, events: model.events })) }; });
  add('db:uow:doctor','db:uow:doctor','Diagnose RawMongo Unit of Work services.', async ({ manager }) => ({ ok: Boolean(resolveService(manager.app, ['mongo.unit-of-work','rawmongo.unit-of-work'], null)), unitOfWork: redact(resolveService(manager.app, ['mongo.unit-of-work','rawmongo.unit-of-work'], null)?.snapshot?.() || null) }));
  add('db:outbox:status','db:outbox:status','Inspect RawMongo/Events outbox status.', async ({ manager }) => manager.outbox.status());
  add('db:outbox:failed','db:outbox:failed','List failed outbox entries.', async ({ manager }) => manager.outbox.failed());
  add('db:outbox:replay','db:outbox:replay {id} {--reason=} {--apply}','Replay one failed outbox entry.', async ({ input, manager }) => { manager.assertMutation('outbox:replay', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); return manager.outbox.replay(input._[0], { reason: option(input,'reason') }); });
  add('db:outbox:work','db:outbox:work {--once}','Run the explicit Data outbox worker.', async ({ input, manager }) => { const worker = resolveService(manager.app, ['mongo.outbox.worker','events.outbox.publisher'], null); if (!worker) throw new Error('Outbox worker is unavailable.'); if (bool(option(input,'once'))) return await (worker.flush?.() ?? worker.tick?.()); return await worker.start?.({ signal: input.raw?.signal || input.raw?.abortSignal }); }, { processMode: 'long-running', allowBackgroundStart: true, remoteAllowed: false });

  add('db:manifest:build','db:manifest:build {--write} {--refresh}','Compile the deterministic Data Studio manifest.', async ({ input, manager }) => bool(option(input,'write')) ? manager.writeManifest({ refresh: bool(option(input,'refresh')) }) : manager.buildManifest({ refresh: bool(option(input,'refresh')) }));
  add('db:manifest:verify','db:manifest:verify {--required}','Verify the stored Data Studio manifest.', async ({ input, manager }) => manager.verifyManifest({ required: bool(option(input,'required')) }));
  add('db:manifest:diff','db:manifest:diff','Compare stored and current Data Studio manifests.', async ({ manager }) => manager.manifest.diff({ profile: manager.config.profile, refresh: true }));
  add('db:manifest:fingerprint','db:manifest:fingerprint','Print the current Data Studio build fingerprint.', async ({ manager }) => { const manifest = await manager.buildManifest({ refresh: true }); return { ok: true, buildId: manifest.buildId }; });
  add('db:optimize','db:optimize','Validate and persist the production Data Studio manifest.', async ({ manager }) => { const validation = await manager.validate(null, { all: true, strict: true, refresh: true }); if (!validation.ok) return { ok: false, validation }; return await manager.writeManifest({ refresh: false }); });

  add('db:stories','db:stories {subject?}','List deterministic data stories.', async ({ input, manager }) => { await manager.stories.discover(); return { ok: true, stories: manager.stories.list(input._[0]) }; });
  add('db:story:show','db:story:show {subject} {story=default}','Show one deterministic data story.', async ({ input, manager }) => ({ ok: true, story: await manager.stories.get(input._[0], input._[1] || 'default') }));
  add('db:scenario','db:scenario {subject} {story=default}','Run a deterministic data scenario.', async ({ input, manager }) => manager.scenarios.run(input._[0], input._[1] || 'default'));
  add('db:snapshots','db:snapshots {subject} {story=default} {--update}','Compare or update a data snapshot.', async ({ input, manager }) => { const record = await manager.stories.get(input._[0], input._[1] || 'default'); return manager.snapshots.compare(input._[0], input._[1] || 'default', record.value, { update: bool(option(input,'update')) }); });

  add('db:config','db:config','Print redacted Data Studio configuration.', async ({ manager }) => ({ ok: true, config: manager.configSnapshot() }));
  add('db:connections','db:connections','Inspect RawMongo connections.', async ({ manager }) => ({ ok: true, connections: redact(manager.mongo()?.connections?.() || manager.mongo()?.snapshot?.()?.connections || []) }));
  add('db:topology','db:topology','Inspect RawMongo topology.', async ({ manager }) => ({ ok: true, topology: redact(manager.mongo()?.snapshot?.()?.topology || manager.mongo()?.topology?.() || null) }));
  add('db:pool','db:pool','Inspect RawMongo connection-pool state.', async ({ manager }) => ({ ok: true, pool: redact(manager.mongo()?.snapshot?.()?.pool || null) }));
  add('db:clear','db:clear {--reason=} {--apply}','Clear Data Studio preview and snapshot caches.', async ({ input, manager }) => manager.clear({ apply: bool(option(input,'apply')), reason: option(input,'reason') }));
  add('db:studio','db:studio {--host=127.0.0.1} {--port=0} {--token=}','Start the explicit token-protected local Data Studio.', async ({ input, manager }) => { const server = manager.studio({ host: option(input,'host'), port: option(input,'port') == null ? undefined : Number(option(input,'port')), token: option(input,'token') }); const signal = input.raw?.signal || input.raw?.abortSignal || null; const address = await server.start({ signal }); if (signal) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); return address; }, { processMode: 'long-running', allowTransportStart: true, allowBackgroundStart: true, remoteAllowed: false });
  return Object.freeze(commands);
}
export default createDataStudioCommands;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioCommand`, `createDataStudioCommands`, `SlowQueryInspector`, `QueryPlanPolicy`.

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

## Source-derived operational names

- **Commands:** `db:cache:generations`, `db:cache:invalidate`, `db:cache:model`, `db:cache:status`, `db:clear`, `db:config`, `db:connections`, `db:events`, `db:factories`, `db:factory:preview`, `db:factory:show`, `db:factory:validate`, `db:index:apply`, `db:index:coverage`, `db:index:plan`, `db:indexes`, `db:lint`, `db:manifest:build`, `db:manifest:diff`, `db:manifest:fingerprint`, `db:manifest:verify`, `db:migrate:lock`, `db:migrate:plan`, `db:migrate:repair`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/console/DataStudioCommands.js` | `DataStudioCommand`, `createDataStudioCommands` | `2cde44694b42` |
| `rawmongo:studio/console/index.js` | `DataStudioCommand`, `createDataStudioCommands` | `fa21cd96f5e1` |
| `rawmongo:studio/queries/SlowQueryInspector.js` | `SlowQueryInspector` | `2cdfb576dc0b` |
| `rawmongo:studio/queries/QueryPlanPolicy.js` | `QueryPlanPolicy` | `20f8c4001b26` |

## Related pages

- [Factories and Seeds](/docs/1.x/rawmongo/data-studio/cli/factories-and-seeds)
- [Cache and Events](/docs/1.x/rawmongo/data-studio/cli/cache-and-events)
