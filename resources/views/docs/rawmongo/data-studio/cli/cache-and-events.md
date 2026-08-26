---
id: "rawmongo-data-studio-cli-cache-and-events"
title: "Cache and Events"
description: "Reference the source-derived RawMongo contracts for Cache and Events."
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
# Cache and Events

Reference the source-derived RawMongo contracts for Cache and Events.

> **Book:** Data Studio  
> **Section:** Data Studio CLI  
> **Layer:** Data Studio control plane  
> **Page type:** `reference`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Cache and Events** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about cache and events. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioCommand, createDataStudioCommands, OutboxDiagnostics, ModelEventProjector } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/console/DataStudioCommands.js` and is included to show the current contract shape without inventing an API.

````js
function metadata(name, overrides = {}) {
  const generator = NO_BOOT_PREFIXES.some((prefix) => name.startsWith(prefix));
  const noBoot = generator || STATIC.has(name);
  const listener = LISTENER.has(name); const background = BACKGROUND.has(name); const destructive = DESTRUCTIVE.has(name);
  return {
    name, namespace: name.split(':')[0], boot: noBoot ? 'none' : 'application', requires: noBoot ? [] : ['mongo','bson'], optional: ['faker','cache','redis','events','validator','logger'],
    processMode: listener || background ? 'long-running' : 'finite', allowTransportStart: listener, allowTransportAutoStart: false, allowBackgroundStart: background, allowBackgroundAutoStart: false,
    destructive, remoteAllowed: !destructive && !listener && !background, lock: destructive ? { enabled: true, key: name, ttlMs: 60_000 } : null,
    sensitiveOptions: ['token','uri','password','secret','data','filter','pipeline'], outputFormats: ['text','json'], ...overrides,
  };
}

export class DataStudioCommand {
  constructor({ name, signature = name, description = '', manager, handler, metadata: overrides = {} }) { this.name = name; this.signature = signature; this.description = description; this.manager = manager; this.handler = handler; const meta = metadata(name, overrides); Object.assign(this, meta); this.meta = meta; }
  async handle(payload = {}, io = null) { const input = inputOf(payload); const value = await this.handler({ input, io, manager: this.manager, command: this }); return output(io, value); }
  async run(payload = {}, io = null) { return this.handle(payload, io); }
}

const GENERATORS = [
  ['make:data-model','make:data-model {name} {--preset=default} {--collection=} {--tenant} {--cache} {--schema} {--migration} {--factory} {--seed} {--repository} {--observer} {--validator} {--event} {--story} {--test} {--all} {--dry-run} {--diff} {--force}','Generate a complete RawMongo model feature.','data-model'],
  ['make:data-schema','make:data-schema {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}','Generate a desired-state RawMongo schema.','schema'],
  ['make:data-migration','make:data-migration {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}','Generate a context-injected RawMongo migration.','migration'],
  ['make:data-definition','make:data-definition {name} {--collection=} {--tenant} {--cache} {--dry-run} {--diff} {--force}','Generate a Data Studio model definition.','definition'],
  ['make:data-factory','make:data-factory {name} {--tenant} {--dry-run} {--diff} {--force}','Generate a RawNode Faker/RawMongo factory.','factory'],
  ['make:data-seed','make:data-seed {name} {--dry-run} {--diff} {--force}','Generate a bounded idempotent data seed.','seed'],
  ['make:data-repository','make:data-repository {name} {--dry-run} {--diff} {--force}','Generate a RawMongo repository.','repository'],
  ['make:data-observer','make:data-observer {name} {--dry-run} {--diff} {--force}','Generate a model observer.','observer'],
  ['make:data-validator','make:data-validator {name} {--tenant} {--dry-run} {--diff} {--force}','Generate a data validator contract.','validator'],
  ['make:data-event','make:data-event {name} {--dry-run} {--diff} {--force}','Generate a model domain event.','event'],
  ['make:data-query','make:data-query {name} {--dry-run} {--diff} {--force}','Generate a reusable query definition.','query'],
  ['make:data-projection','make:data-projection {name} {--dry-run} {--diff} {--force}','Generate an event projection definition.','projection'],
  ['make:data-scope','make:data-scope {name} {--dry-run} {--diff} {--force}','Generate a reusable model query scope.','scope'],
  ['make:data-cast','make:data-cast {name} {--dry-run} {--diff} {--force}','Generate a custom RawMongo cast.','cast'],
  ['make:data-backfill','make:data-backfill {name} {--collection=} {--dry-run} {--diff} {--force}','Generate a resumable backfill definition.','backfill'],
  ['make:data-story','make:data-story {subject} {story=default} {--tenant} {--dry-run} {--diff} {--force}','Generate a deterministic data story.','story'],
  ['make:data-test','make:data-test {name} {--collection=} {--dry-run} {--diff} {--force}','Generate a Data Studio contract test.','test'],
];

function generationHandler(kind) { return async ({ input, manager }) => { const name = input._[0] || option(input,'name'); if (!name) throw new TypeError('A data artifact name is required.'); return await manager.generate(kind, name, { preset: option(input,'preset') || 'default', collection: option(input,'collection'), tenant: bool(option(input,'tenant')), cache: bool(option(input,'cache')), schema: bool(option(input,'schema')), migration: bool(option(input,'migration')), factory: bool(option(input,'factory')), seed: bool(option(input,'seed','seeder')), repository: bool(option(input,'repository')), observer: bool(option(input,'observer')), validator: bool(option(input,'validator')), event: bool(option(input,'event')), story: kind === 'story' ? (input._[1] || 'default') : bool(option(input,'story')), storyName: kind === 'story' ? (input._[1] || 'default') : 'default', test: bool(option(input,'test')), all: bool(option(input,'all')), dryRun: bool(option(input,'dry-run','dryRun')), diff: option(input,'diff') !== false, force: bool(option(input,'force')) }); }; }

export function createDataStudioCommands({ manager } = {}) {
  const commands = GENERATORS.map(([name, signature, description, kind]) => new DataStudioCommand({ name, signature, description, manager, handler: generationHandler(kind) }));
  const add = (name, signature, description, handler, meta = {}) => commands.push(new DataStudioCommand({ name, signature, description, manager, handler, metadata: meta }));
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioCommand`, `createDataStudioCommands`, `OutboxDiagnostics`, `ModelEventProjector`.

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
| `rawmongo:studio/events/OutboxDiagnostics.js` | `OutboxDiagnostics` | `6b3c293e5176` |
| `rawmongo:studio/events/ModelEventProjector.js` | `ModelEventProjector` | `8dc1addf7ff6` |

## Related pages

- [Queries](/docs/1.x/rawmongo/data-studio/cli/queries)
- [Manifests and Testing](/docs/1.x/rawmongo/data-studio/cli/manifests-and-testing)
