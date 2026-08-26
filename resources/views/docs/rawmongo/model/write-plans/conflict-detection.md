---
id: "rawmongo-model-write-plans-conflict-detection"
title: "Conflict Detection"
description: "Understand Conflict Detection within Write Plans, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "write-plans"
pageType: "concept"
layer: "orm"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Conflict Detection

Understand Conflict Detection within Write Plans, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Write Plans  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Conflict Detection** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about conflict detection. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { WritePlan, writePlan, Model, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/write-plan.js` and is included to show the current contract shape without inventing an API.

````js
addToSet(path, value, options = {}) { return this._operator('$addToSet', path, options.each ? { $each: options.each } : value); }
  rename(from, to) {
    if (this.pipelineStages) throw new RawMongoConfigurationError('WritePlan cannot mix update operators with an update pipeline.', { code: 'RAWMONGO_WRITE_PLAN_MIXED_MODES' });
    const source = assertPath(from, 'rename source');
    const target = assertPath(to, 'rename target');
    this._assertNoConflict(source, '$rename');
    this._assertNoConflict(target, '$rename');
    this.operators.$rename ||= Object.create(null);
    this.operators.$rename[source] = target;
    this.reservedPaths.push(source, target);
    return this;
  }
  currentDate(path, type = true) { return this._operator('$currentDate', path, type === 'timestamp' ? { $type: 'timestamp' } : type === 'date' ? { $type: 'date' } : true); }

  pipeline(stages = []) {
    if (Object.keys(this.operators).length) throw new RawMongoConfigurationError('WritePlan cannot mix an update pipeline with update operators.', { code: 'RAWMONGO_WRITE_PLAN_MIXED_MODES' });
    if (!Array.isArray(stages) || stages.some((stage) => !plain(stage) || Object.keys(stage).length !== 1)) throw new TypeError('WritePlan.pipeline(stages) requires one-key stage objects.');
    this.pipelineStages = deepClone(stages);
    return this;
  }

  upsert(enable = true) { this.options.upsert = enable !== false; return this; }
  many(enable = true) { this.options.multi = enable !== false; return this; }
  one() { this.options.multi = false; return this; }
  arrayFilters(filters) { if (!Array.isArray(filters)) throw new TypeError('arrayFilters must be an array.'); this.options.arrayFilters = deepClone(filters); return this; }
  collation(value) { this.options.collation = deepClone(value); return this; }
  hint(value) { this.options.hint = deepClone(value); return this; }
  deadline(timeoutMS) { this.options.timeoutMS = Math.max(1, Number(timeoutMS)); return this; }
  session(value) { this.options.session = value; return this; }
  comment(value) { this.options.comment = value; return this; }
  destructive(intent) { this.options.intent = intent instanceof DestructiveIntent ? intent : new DestructiveIntent(intent || {}); return this; }
  allowAll(reason, options = {}) { this.options.intent = new DestructiveIntent({ reason, operation: 'updateMany', namespace: `${this.collection.dbName}.${this.collection.collectionName}`, ...options }); return this.many(); }

  expectMatches(value) {
    if (plain(value)) this.expected = { ...value };
    else this.expected = { exact: Number(value) };
    return this;
  }
  expectAtLeast(value) { this.expected = { minimum: Number(value) }; return this; }
  expectAtMost(value) { this.expected = { maximum: Number(value) }; return this; }

  audit(reason, options = {}) {
    if (!reason || !String(reason).trim()) throw new TypeError('WritePlan.audit(reason) requires a reason.');
    this.auditContext = { reason: String(reason).trim(), actor: options.actor || null, operationId: options.operationId || randomUUID(), metadata: { ...(options.metadata || {}) } };
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `WritePlan`, `writePlan`, `Model`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_WRITE_OPERATOR_UNSUPPORTED`, `RAWMONGO_WRITE_PATH_BLOCKED`, `RAWMONGO_WRITE_PATH_CONFLICT`, `RAWMONGO_WRITE_PATH_INVALID`, `RAWMONGO_WRITE_PLAN_EMPTY`, `RAWMONGO_WRITE_PLAN_MIXED_MODES`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/write-plan.js` | `WritePlan`, `writePlan` | `f35c55513654` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Pipeline Updates](/docs/1.x/rawmongo/model/write-plans/pipeline-updates)
- [Upsert Planning](/docs/1.x/rawmongo/model/write-plans/upsert-planning)
