# RawMongo Integration

## Goal

The RawMongo advantage is not only a faster standalone `serialize()` call. It is the removal of complete allocations and copies across BSON, OP_MSG, socket writes, cursor decoding, and model projection.

## Segmented OP_MSG

```text
segment 0: 16-byte MongoDB header + flags + kind-0 marker
segment 1: leased BSON command body
segment 2: kind-1 section prefix and identifier
segment 3..N: leased BSON documents
optional final segment: CRC-32C
```

`WireMessage.writeTo()` uses socket corking when available and writes the segments directly. `writeToAsync()` releases leases after the final flush callback. `toBuffer()` remains available for compatibility and debugging, but it performs the aggregate copy explicitly.

## Server limits

Call `codec.negotiate(helloResponse)` after server selection. The codec tracks:

- `maxBsonObjectSize`
- `maxMessageSizeBytes`
- `maxWriteBatchSize`

`planWriteBatches()` considers the command body, section prefix, encoded document lengths, checksum bytes, message bytes, and document count. `encodeOpMsgBatches()` produces bounded messages without first materializing one oversized message.

## Cursor decoding

Use `decodeOpMsg(input, { views: true })` when RawMongo can retain the owning network buffer until the returned views are consumed. Materialize only required fields or hydrate models from a projection plan.

Use normal object decoding when the network buffer will be recycled immediately.

## Recommended connection flow

```js
const codec = new RawMongoBsonCodec(runtime);
codec.negotiate(selectedServer.description);

for (const message of codec.encodeOpMsgBatches(command, documents, {
  identifier: 'documents',
})) {
  const accepted = message.writeTo(socket, { releaseOnFlush: true });
  if (!accepted) await once(socket, 'drain');
}
```

Do not encode unlimited future batches while the socket is backpressured. Bound queued messages and queued bytes in the connection layer.

## Checksums

Set `checksum: true` when the negotiated server and deployment policy require OP_MSG CRC-32C. Decoding verifies checksums by default when the checksum flag is present.

## Integration performance metric

Track userland copied bytes in addition to operations per second. A segmented message can have the same BSON encode speed as a general codec while avoiding the section-aggregation and final-message copies entirely.
