---
id: "rawmongo-protocol-crc-32-c-checksums"
title: "CRC-32C Checksums"
description: "CRC-32C Checksums module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# CRC-32C Checksums

CRC-32C Checksums module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Protocol  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **CRC-32C Checksums** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about crc-32c checksums. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
const flags = buffer.readUInt32LE(16);
    const verifyChecksum = options.verifyChecksum ?? this.verifyChecksum;
    if ((flags & OP_MSG_FLAGS.CHECKSUM_PRESENT) && verifyChecksum) {
      if (buffer.length < 24) throw new RawMongoProtocolError('Protocol: checksum flag on truncated message');
      const expected = buffer.readUInt32LE(buffer.length - 4);
      const actual = crc32c(buffer.subarray(0, buffer.length - 4));
      if (actual !== expected) throw new RawMongoProtocolError(`Protocol: CRC-32C checksum mismatch (expected=${expected}, actual=${actual})`);
    }
    // A contiguous buffer can be verified in one CRC pass. Disable the
    // incremental reader checksum here so the common path does not hash the
    // same message twice; chunked socket readers still use incremental CRC.
    const message = this.decodeFromReader(
      new BufferReader(buffer),
      buffer.length,
      verifyChecksum ? { ...options, verifyChecksum: false } : options,
    );
    return options.lazyDocuments === true ? message : this.materializeCursorBatches(message);
  }

  materializeCursorBatches(message) {
    if (!message || typeof message !== 'object') return message;
    const sequences = message.documentSequences;
    if (sequences) {
      for (const identifier of Object.keys(sequences)) {
        const documents = sequences[identifier];
        for (let i = 0; i < documents.length; i++) documents[i] = materializeValue(documents[i], this);
        documentPathAssign(message, identifier, documents, { append: false, maxDepth: this.maxIdentifierDepth });
      }
    }
    const cursor = message.cursor;
    if (cursor && typeof cursor === 'object') {
      if (Array.isArray(cursor.firstBatch)) cursor.firstBatch = this._materializeBatch(cursor.firstBatch);
      if (Array.isArray(cursor.nextBatch)) cursor.nextBatch = this._materializeBatch(cursor.nextBatch);
    }
    return message;
  }

  negotiate(hello = {}) {
    if (Number.isFinite(hello.maxMessageSizeBytes) && hello.maxMessageSizeBytes > 0) this.maxMessageSizeBytes = hello.maxMessageSizeBytes;
    if (Number.isFinite(hello.maxBsonObjectSize) && hello.maxBsonObjectSize > 0) this.maxBsonObjectSize = hello.maxBsonObjectSize;
    this._segmentedCodec?.negotiate?.(hello);
    return Object.freeze({ maxMessageSizeBytes: this.maxMessageSizeBytes, maxBsonObjectSize: this.maxBsonObjectSize });
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `OP_MSG`, `OP_MSG_FLAGS`, `WireProtocol`, `isIovec`, `crc32c`, `assertBinaryBsonCodec`, `inspectBsonCodec`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`.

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
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |

## Related pages

- [Kind 1 Document Sequences](/docs/1.x/rawmongo/protocol/kind-1-document-sequences)
- [Fragmented Frames](/docs/1.x/rawmongo/protocol/fragmented-frames)
