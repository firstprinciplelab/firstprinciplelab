---
id: "rawmongo-cookbook-orm-use-soft-deletes"
title: "Use soft deletes"
description: "Complete Use soft deletes through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-orm"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Use soft deletes

Complete Use soft deletes through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** ORM Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Use soft deletes** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about use soft deletes. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Model, QueryBuilder, WritePlan, writePlan, FieldProtector } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/model.js` and is included to show the current contract shape without inventing an API.

````js
await this._runCommittedHook("forceDelete", this);
        return true;
    }

    async restore(options = {}) {
        const ctor = this.constructor;
        if (!ctor.softDeletes) throw new Error("restore() requires Model.softDeletes = true");
        if (!this._doc || !this._doc._id) return false;

        if (!this.$locals) this.$locals = Object.create(null);
        this.$locals.options = options;
        await ctor._runHooks("pre", "restore", this);

        const planner = this._identityPlanner(options);
        const plan = planner.build({
            ...options,
            operation: "restore",
            includeTenant: true,
            includeVersion: true,
            deletedState: "deleted",
        });
        const field = ctor.deletedAt || "deletedAt";
        const now = new Date();
        this._doc[field] = null;
        const update = { $set: { [field]: null } };

        if (ctor.timestamps) {
            const updatedAt = ctor.updatedAt || "updatedAt";
            this._doc[updatedAt] = now;
            update.$set[updatedAt] = now;
        }
        if (plan.versionField) update.$inc = { [plan.versionField]: 1 };

        const persisted = await this._getCollection().updateOne(plan.filter, update, options);
        planner.assertResult(persisted, plan, { verb: "restored" });
        if (plan.versionField) this._doc[plan.versionField] = plan.expectedVersion + 1;
        this._original = deepClone(this._doc || {});
        await this._runCommittedHook("restore", this);
        return true;
    }

    // ==========================================
    // Accessors & Mutators (Virtual Fields)
    // ==========================================
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Model`, `QueryBuilder`, `WritePlan`, `writePlan`, `FieldProtector`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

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

- **Errors:** `RAWMONGO_COLLECTION_BYTE_LIMIT`, `RAWMONGO_COLLECTION_DOCUMENT_LIMIT`, `RAWMONGO_DETERMINISTIC_ENCRYPTION_UNSAFE`, `RAWMONGO_FIELD_ENVELOPE_UNSUPPORTED`, `RAWMONGO_FIELD_KEY_ID_REQUIRED`, `RAWMONGO_FIELD_KEY_MISSING`, `RAWMONGO_FIELD_KEY_WEAK`, `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_PROTECTED_FIELD_OPERATOR_DENIED`, `RAWMONGO_SOLE_MULTIPLE`, `RAWMONGO_SOLE_NOT_FOUND`, `RAWMONGO_WRITE_OPERATOR_UNSUPPORTED`, `RAWMONGO_WRITE_PATH_BLOCKED`, `RAWMONGO_WRITE_PATH_CONFLICT`, `RAWMONGO_WRITE_PATH_INVALID`, `RAWMONGO_WRITE_PLAN_EMPTY`, `RAWMONGO_WRITE_PLAN_MIXED_MODES`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |
| `rawmongo:orm/write-plan.js` | `WritePlan`, `writePlan` | `f35c55513654` |
| `rawmongo:orm/field-protection.js` | `FieldProtector` | `87c08333125c` |

## Related pages

- [Add optimistic concurrency](/docs/1.x/rawmongo/cookbook/orm/add-optimistic-concurrency)
- [Define scopes](/docs/1.x/rawmongo/cookbook/orm/define-scopes)
