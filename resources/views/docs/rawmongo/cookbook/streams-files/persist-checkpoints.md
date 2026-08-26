---
id: "rawmongo-cookbook-streams-files-persist-checkpoints"
title: "Persist checkpoints"
description: "Complete Persist checkpoints through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-streams"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Persist checkpoints

Complete Persist checkpoints through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Change Stream & GridFS Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Persist checkpoints** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about persist checkpoints. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ChangeStream, isResumableChangeStreamError, GridFSBucket } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/change_stream.js` and is included to show the current contract shape without inventing an API.

````js
async _setResumeToken(token, source = 'change') {
    if (token == null) return;
    this.resumeToken = cloneToken(token);
    this.emit('resumeTokenChanged', { token: cloneToken(this.resumeToken), source });
    if (typeof this._checkpoint?.set === 'function') {
      try { await this._checkpoint.set(this._checkpointKey, cloneToken(this.resumeToken)); }
      catch (error) { this.emit('checkpointError', normalizeMongoError(error, { phase: 'changeStreamCheckpointSave' })); }
    }
  }

  async _captureToken(change = null) {
    const token = change?._id ?? this.cursor?.postBatchResumeToken ?? this.cursor?.getResumeToken?.();
    if (token != null) await this._setResumeToken(token, change?._id ? 'change' : 'postBatch');
  }

  async _resume(error) {
    if (this.isClosed || (this._invalidated && this.options.resumeAfterInvalidate !== true) || !isResumableChangeStreamError(error)) throw error;
    if (this._resumePromise) return this._resumePromise;
    if (this._resumeAttempts >= this._maxResumeAttempts) throw error;

    this._resumePromise = (async () => {
      this._resumeAttempts += 1;
      const attempt = this._resumeAttempts;
      const attemptPayload = { attempt, error, resumeToken: cloneToken(this.resumeToken) };
      this.emit('resumeAttempt', attemptPayload);
      this._emitClient('changeStreamResumeAttempt', attemptPayload);
      const previous = this.cursor;
      this.cursor = null;
      await previous?.close?.().catch(() => {});
      if (this._resumeDelayMS > 0) {
        await abortableSleep(this._resumeDelayMS, { deadline: this._deadline, signal: this._deadline.signal, phase: 'changeStreamResumeBackoff' });
      }
      await this._initCursor({ resuming: true });
      if (this._invalidated && this.options.resumeAfterInvalidate === true) this._invalidated = false;
      const resumePayload = { attempt, resumeToken: cloneToken(this.resumeToken) };
      this.emit('resume', resumePayload);
      this._emitClient('changeStreamResume', resumePayload);
      return this.cursor;
    })();

    try { return await this._resumePromise; }
    finally { this._resumePromise = null; }
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `ChangeStream`, `isResumableChangeStreamError`, `GridFSBucket`.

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

- **Events:** `change`, `checkpointError`, `close`, `error`, `file`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:gridfs/bucket.js` | `GridFSBucket` | `c522925d8fdc` |

## Related pages

- [Resume a change stream](/docs/1.x/rawmongo/cookbook/streams-files/resume-a-change-stream)
- [Upload and download a file](/docs/1.x/rawmongo/cookbook/streams-files/upload-and-download-a-file)
