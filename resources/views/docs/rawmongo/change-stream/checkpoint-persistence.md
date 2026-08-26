---
id: "rawmongo-change-stream-checkpoint-persistence"
title: "Checkpoint Persistence"
description: "Checkpoint Persistence module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "change-stream"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["replica-set", "sharded"]
capabilities: ["change-streams"]
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Checkpoint Persistence

Checkpoint Persistence module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Change Stream  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Checkpoint Persistence** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about checkpoint persistence. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `replica-set`, `sharded`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: `change-streams`

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ChangeStream, isResumableChangeStreamError, ModelIdentityPlanner, buildModelIdentityFilter } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/change_stream.js` and is included to show the current contract shape without inventing an API.

````js
async clearCheckpoint() {
    this.resumeToken = null;
    this._invalidatedToken = null;
    this._invalidated = false;
    this.startAfter = null;
    this._initialResumeAfter = null;
    if (typeof this._checkpoint?.delete === 'function') await this._checkpoint.delete(this._checkpointKey);
  }

  async close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      if (this.isClosed) return;
      this.isClosed = true;
      const cursor = this.cursor;
      this.cursor = null;
      await cursor?.close?.().catch(() => {});
      this.emit('close');
      this._emitClient('changeStreamClosed', { resumeToken: cloneToken(this.resumeToken), lastError: this._lastError });
    })();
    return this._closePromise;
  }

  get closed() { return this.isClosed === true; }
  get lastError() { return this._lastError; }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export { isResumableChangeStreamError };
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `ChangeStream`, `isResumableChangeStreamError`, `ModelIdentityPlanner`, `buildModelIdentityFilter`.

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

## Source-derived operational names

- **Errors:** `RAWMONGO_TENANT_MISMATCH`, `RAWMONGO_TENANT_REQUIRED`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:orm/identity-planner.js` | `ModelIdentityPlanner`, `buildModelIdentityFilter` | `cf144b422fb7` |

## Related pages

- [Resume Attempts](/docs/1.x/rawmongo/change-stream/resume-attempts)
- [Async Iteration](/docs/1.x/rawmongo/change-stream/async-iteration)
