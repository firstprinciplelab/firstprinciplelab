---
id: "rawmongo-protocol-segmented-wire-messages"
title: "Segmented Wire Messages"
description: "Segmented Wire Messages module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Segmented Wire Messages

Segmented Wire Messages module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Protocol  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Segmented Wire Messages** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about segmented wire messages. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
this.verifyChecksum = options.verifyChecksum === true;
    this.requireChecksum = options.requireChecksum === true;
    this.strictFlags = options.strictFlags === true;
    this.segmentedWire = options.segmentedWire !== false;
    this.segmentedThresholdBytes = Math.max(0, Number(options.segmentedThresholdBytes) || 64 * 1024);
    this._segmentedCodec = null;
    if (this.segmentedWire && typeof BSON.createRawMongoCodec === 'function') {
      try {
        this._segmentedCodec = BSON.createRawMongoCodec({
          maxMessageSizeBytes: this.maxMessageSizeBytes,
          maxBsonObjectSize: this.maxBsonObjectSize,
          maxWriteBatchSize: options.maxWriteBatchSize,
        });
      } catch { this._segmentedCodec = null; }
    }
    this._idScratch = Buffer.allocUnsafe(Math.min(this.maxIdentifierBytes, DEFAULT_MAX_IDENTIFIER));
    this._slab = null;
    this._slabOffset = 0;
  }

  nextRequestId() {
    this.requestCounter = (this.requestCounter + 1) & 0x7fffffff;
    if (this.requestCounter === 0) this.requestCounter = 1;
    return this.requestCounter;
  }

  encode(command, options = {}) {
    if (!command || typeof command !== 'object' || Array.isArray(command)) throw new RawMongoProtocolError('Protocol: command must be an object');
    const requestId = int32(options.wireRequestId ?? options.requestId ?? this.nextRequestId(), 'requestId');
    const responseTo = int32(options.responseTo ?? 0, 'responseTo');
    const section0 = BSON.serialize(command);
    if (section0.length < 5 || section0.length > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: command BSON size ${section0.length} exceeds limit ${this.maxBsonObjectSize}`);

    const sequences = [];
    if (Array.isArray(options.sequences)) {
      for (const entry of options.sequences) if (entry?.identifier && Array.isArray(entry.documents)) sequences.push(entry);
    }
    if (Array.isArray(options.documents) && options.documents.length && options.identifier) sequences.push({ identifier: options.identifier, documents: options.documents });

    if (this._segmentedCodec && sequences.length <= 1 && options.contiguous !== true) {
      const sequence = sequences[0] || null;
      let estimated = 0;
      try { estimated = typeof BSON.calculateObjectSize === 'function' ? BSON.calculateObjectSize(command) : 0; } catch {}
      const useSegmented = sequence || estimated >= this.segmentedThresholdBytes || options.segmented === true;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec`, `crc32c`, `assertBinaryBsonCodec`, `inspectBsonCodec`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`.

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
| `rawmongo:core/protocol.js` | `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec` | `fa4d06ad9056` |
| `rawmongo:core/crc32c.js` | `crc32c` | `1808848d44fa` |
| `rawmongo:runtime/bson-runtime.js` | `assertBinaryBsonCodec`, `inspectBsonCodec` | `49715d1835f5` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Wire Size Limits](/docs/1.x/rawmongo/protocol/wire-size-limits)
- [Protocol Errors](/docs/1.x/rawmongo/protocol/protocol-errors)
