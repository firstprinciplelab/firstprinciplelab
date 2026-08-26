# Protocol Guide

## V2 header

```text
0               4 5
+---------------+-+
| payload bytes |T|
+---------------+-+
```

The payload length is UInt32 big-endian. The type byte identifies JSON, binary, control, stream, typed compressed JSON, or error data.

## Event envelope

```js
{ e: 'event:name', d: payload, i: acknowledgementRequestId }
{ a: acknowledgementResponseId, d: response }
```

Array envelopes remain supported for RawNode Live compatibility.

## Negotiation

Control frames advertise protocol versions, capabilities, codecs, compression algorithms, and typed-compression support. The negotiated result is per connection.

Features are never assumed merely because they exist in the library.

## V3

V3 adds:

- Versioned frame headers
- Frame flags
- Codec and compression identity
- Stream ID
- Message/correlation ID
- Deadlines and cancellation
- Checksums
- Multiplexed stream registry

The current V3 primitives are available as stable subpath exports for protocol adapters and future application profiles. V1/V2 remain the default compatibility path.

## Delivery semantics

Transport admission and application completion are separate:

- A local capacity error before admission is safe to classify as `not_admitted`.
- A disconnect after bytes enter the socket may be `ambiguous`.
- ACK success confirms the peer application produced a response, not durable storage unless the handler defines that contract.
- Pub/Sub is transient.
- Redis Streams is at-least-once.

Do not claim exactly-once delivery without application idempotency and durable state.
