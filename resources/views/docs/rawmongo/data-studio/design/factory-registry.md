---
id: "rawmongo-data-studio-design-factory-registry"
title: "Factory Registry"
description: "Complete Factory Registry through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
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
# Factory Registry

Complete Factory Registry through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Data Studio  
> **Section:** Design & Development Workflows  
> **Layer:** Data Studio control plane  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Factory Registry** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about factory registry. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataGenerator, DataScenario, Factory, FactoryRegistry, FieldProtector, Model } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/generation/DataGenerator.js` and is included to show the current contract shape without inventing an API.

````js
cast: [{ path: `app/Data/Casts/${ctx.base}Cast.js`, content: Templates.castTemplate(ctx) }],
    backfill: [{ path: `database/backfills/${ctx.base}Backfill.js`, content: Templates.backfillTemplate(ctx) }],
    story: [{ path: `resources/data/stories/${ctx.kebab}/${story}.js`, content: Templates.storyTemplate(ctx, story) }],
    test: [{ path: `tests/Data/Models/${ctx.base}.test.js`, content: Templates.testTemplate(ctx) }],
  };
  if (kind !== 'data-model') return map[kind] || [];
  const selected = options.all ? Object.keys(map) : ['model','definition', ...(options.schema ? ['schema'] : []), ...(options.migration ? ['migration'] : []), ...(options.factory ? ['factory'] : []), ...(options.seed || options.seeder ? ['seed'] : []), ...(options.repository ? ['repository'] : []), ...(options.observer ? ['observer'] : []), ...(options.validator ? ['validator'] : []), ...(options.event ? ['event'] : []), ...(options.story ? ['story'] : []), ...(options.test ? ['test'] : [])];
  return [...new Set(selected)].flatMap((entry) => map[entry] || []);
}
function utcTimestamp() { const date = new Date(); const pad = (v,n=2) => String(v).padStart(n,'0'); return `${date.getUTCFullYear()}${pad(date.getUTCMonth()+1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}${pad(date.getUTCMilliseconds(),3)}`; }

class FallbackPlan {
  constructor(root, name) { this.root = root; this.name = name; this.operations = []; }
  write(target, content, options = {}) { this.operations.push({ type: 'write', target, content, options }); return this; }
  async execute(options = {}) {
    const inspected = [];
    for (const operation of this.operations) { const present = await exists(operation.target); const before = present ? await readFile(operation.target, 'utf8') : ''; const same = present && before === operation.content; if (present && !same && operation.options.force !== true && !options.dryRun) throw new DataGenerationError(`Generation target exists: ${path.relative(this.root, operation.target)}`); inspected.push({ type: 'write', relative: path.relative(this.root, operation.target).split(path.sep).join('/'), action: same ? 'unchanged' : present ? 'replace' : 'create', bytes: Buffer.byteLength(operation.content), sha256: digest(operation.content) }); }
    if (options.dryRun) return Object.freeze({ ok: true, dryRun: true, name: this.name, operations: Object.freeze(inspected) });
    for (const operation of this.operations) { await mkdir(path.dirname(operation.target), { recursive: true }); await writeFile(operation.target, operation.content, { flag: operation.options.force === true ? 'w' : 'wx' }).catch(async (error) => { if (error.code === 'EEXIST' && operation.options.force === true) await writeFile(operation.target, operation.content); else throw error; }); }
    return Object.freeze({ ok: true, dryRun: false, name: this.name, operations: Object.freeze(inspected) });
  }
}
export default DataGenerator;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataGenerator`, `DataScenario`, `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`, `RawMongoManager`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`.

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
| `rawmongo:studio/generation/DataGenerator.js` | `DataGenerator` | `1a8a5d30fa57` |
| `rawmongo:studio/testing/DataScenario.js` | `DataScenario` | `312321898e18` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:orm/factory.js` | `Factory`, `FactoryRegistry`, `ModelFactory` | `c7644f97ecf2` |

## Related pages

- [Index Plans](/docs/1.x/rawmongo/data-studio/design/index-plans)
- [Factory Preview](/docs/1.x/rawmongo/data-studio/design/factory-preview)
