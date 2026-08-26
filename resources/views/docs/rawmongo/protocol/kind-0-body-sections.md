---
id: "rawmongo-protocol-kind-0-body-sections"
title: "Kind 0 Body Sections"
description: "Kind 0 Body Sections module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Kind 0 Body Sections

Kind 0 Body Sections module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** Protocol  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Kind 0 Body Sections** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about kind 0 body sections. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
if (kind === 0) {
        if (remaining < 4) throw new RawMongoProtocolError('Protocol: truncated Kind 0 section');
        const size = reader.peekInt32LE();
        if (size < 5 || size > remaining || size > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: invalid BSON size ${size}`);
        const bytes = reader.readBytes(size); remaining -= size;
        const document = BSON.deserialize(this._ensureBsonBuffer(bytes));
        if (body !== null) throw new RawMongoProtocolError('Protocol: OP_MSG contains multiple Kind 0 bodies');
        body = document;
        for (const sequence of pending) documentPathAssign(body, sequence.identifier, sequence.documents, { maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        pending.length = 0;
        continue;
      }
      if (kind === 1) {
        if (remaining < 4) throw new RawMongoProtocolError('Protocol: truncated Kind 1 section');
        const sectionSize = reader.readInt32LE(); remaining -= 4;
        if (sectionSize < 5 || sectionSize - 4 > remaining) throw new RawMongoProtocolError(`Protocol: invalid document-sequence size ${sectionSize}`);
        let sectionRemaining = sectionSize - 4;
        const identifierInfo = this._readCStringIdentifier(reader, sectionRemaining);
        sectionRemaining -= identifierInfo.bytesRead; remaining -= identifierInfo.bytesRead;
        const documents = [];
        while (sectionRemaining > 0) {
          if (sectionRemaining < 4) throw new RawMongoProtocolError('Protocol: truncated BSON in document sequence');
          const size = reader.peekInt32LE();
          if (size < 5 || size > sectionRemaining || size > this.maxBsonObjectSize) throw new RawMongoProtocolError(`Protocol: invalid document size ${size}`);
          documents.push(reader.readBytes(size));
          sequenceDocumentCount++;
          if (sequenceDocumentCount > (options.maxSequenceDocuments || this.maxSequenceDocuments)) {
            throw new RawMongoProtocolError(`Protocol: document-sequence count exceeds ${options.maxSequenceDocuments || this.maxSequenceDocuments}`);
          }
          sectionRemaining -= size; remaining -= size;
        }
        const identifier = validateDocumentSequenceIdentifier(identifierInfo.identifier, { maxBytes: this.maxIdentifierBytes, maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        if (Array.isArray(sequences[identifier])) sequences[identifier].push(...documents);
        else sequences[identifier] = documents;
        if (body) documentPathAssign(body, identifier, documents, { maxDepth: options.maxIdentifierDepth || this.maxIdentifierDepth });
        else pending.push({ identifier, documents });
        continue;
      }
      throw new RawMongoProtocolError(`Protocol: unknown section kind ${kind}`);
    }
    let checksum = null;
    if (hasChecksum) {
      const actual = checksumReader?.suspend?.();
      checksum = reader.readUInt32LE();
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

- [Message Headers and Flags](/docs/1.x/rawmongo/protocol/message-headers-and-flags)
- [Kind 1 Document Sequences](/docs/1.x/rawmongo/protocol/kind-1-document-sequences)
