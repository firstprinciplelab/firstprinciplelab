---
id: "rawmongo-protocol-protocol-errors"
title: "Protocol Errors"
description: "Protocol Errors module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "protocol"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Protocol Errors

Protocol Errors module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Protocol  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Protocol Errors** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about protocol errors. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { OP_MSG, OP_MSG_FLAGS, WireProtocol, isIovec, crc32c, assertBinaryBsonCodec } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/protocol.js` and is included to show the current contract shape without inventing an API.

````js
'use strict';

import BSON from '#bson';
import { crc32c } from './crc32c.js';
import { RawMongoProtocolError } from '../errors.js';

export const OP_MSG = 2013;
export const OP_MSG_FLAGS = Object.freeze({ CHECKSUM_PRESENT: 1 << 0, MORE_TO_COME: 1 << 1, EXHAUST_ALLOWED: 1 << 16 });
const DEFAULT_SLAB_BYTES = 64 * 1024;
const MAX_SLAB_BYTES = 256 * 1024;
const DEFAULT_MAX_MESSAGE = 64 * 1024 * 1024;
const DEFAULT_MAX_BSON = 16 * 1024 * 1024;
const DEFAULT_MAX_IDENTIFIER = 1024;
const DEFAULT_MAX_SECTIONS = 128;
const DEFAULT_MAX_SEQUENCE_DOCUMENTS = 100_000;
const DEFAULT_MAX_IDENTIFIER_DEPTH = 32;
const REQUIRED_FLAG_MASK = 0x0000ffff;
const KNOWN_REQUIRED_FLAGS = OP_MSG_FLAGS.CHECKSUM_PRESENT | OP_MSG_FLAGS.MORE_TO_COME;
const BLOCKED_PATH_PARTS = new Set(['__proto__', 'prototype', 'constructor']);

export function isIovec(value) {
  return value !== null && typeof value === 'object' && value.__iovec === 1 && Array.isArray(value.parts);
}

class BufferReader {
  constructor(buffer) { this.b = buffer; this.o = 0; }
  peekInt32LE() { this._need(4); return this.b.readInt32LE(this.o); }
  readInt32LE() { const value = this.peekInt32LE(); this.o += 4; return value; }
  readUInt32LE() { this._need(4); const value = this.b.readUInt32LE(this.o); this.o += 4; return value; }
  readUInt8() { this._need(1); return this.b[this.o++]; }
  readBytes(n) { this._need(n); const output = this.b.subarray(this.o, this.o + n); this.o += n; return output; }
  skip(n) { this._need(n); this.o += n; }
  _need(n) { if (!Number.isSafeInteger(n) || n < 0 || this.o + n > this.b.length) throw new RawMongoProtocolError('Protocol: truncated message'); }
}

function crcParts(value, seed) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return crc32c(value, seed);
  if (isIovec(value)) {
    let output = seed;
    for (const part of value.parts) output = crc32c(part, output);
    return output;
  }
  throw new RawMongoProtocolError('Protocol: checksum reader received an unsupported byte view.');
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec`, `crc32c`, `assertBinaryBsonCodec`, `inspectBsonCodec`, `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError`, `RawMongoConfigurationError`, `RawMongoConnectionError`, `RawMongoCursorError`.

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

- **Errors:** `RAWMONGO_ABORTED`, `RAWMONGO_AUTHENTICATION_ERROR`, `RAWMONGO_BACKPRESSURE`, `RAWMONGO_CACHE_INVALIDATION_ERROR`, `RAWMONGO_CHANGE_STREAM_ERROR`, `RAWMONGO_COMMAND_ERROR`, `RAWMONGO_CONCURRENCY_CONFLICT`, `RAWMONGO_CONFIGURATION_ERROR`, `RAWMONGO_CONNECTION_ERROR`, `RAWMONGO_CURSOR_ERROR`, `RAWMONGO_DUPLICATE_KEY`, `RAWMONGO_ERROR`, `RAWMONGO_IDENTITY_CONFLICT`, `RAWMONGO_MIGRATION_ERROR`, `RAWMONGO_NETWORK_ERROR`, `RAWMONGO_OBSERVER_ERROR`, `RAWMONGO_OUTCOME_UNKNOWN`, `RAWMONGO_POOL_CLOSED`, `RAWMONGO_POOL_TIMEOUT`, `RAWMONGO_POST_COMMIT_AGGREGATE_ERROR`, `RAWMONGO_POST_COMMIT_ERROR`, `RAWMONGO_POST_DELIVERY_ERROR`, `RAWMONGO_PROTOCOL_ERROR`, `RAWMONGO_QUERY_PLAN_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/protocol.js` | `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec` | `fa4d06ad9056` |
| `rawmongo:core/crc32c.js` | `crc32c` | `1808848d44fa` |
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |
| `rawmongo:errors.js` | `DELIVERY_STATES`, `RawMongoAbortError`, `RawMongoAuthenticationError`, `RawMongoBackpressureError`, `RawMongoCacheInvalidationError`, `RawMongoChangeStreamError`, `RawMongoCommandError`, `RawMongoConcurrencyError` | `0ca273d4d89b` |

## Related pages

- [Segmented Wire Messages](/docs/1.x/rawmongo/protocol/segmented-wire-messages)
- [RawMongo Cookbook](/docs/1.x/rawmongo/cookbook)
