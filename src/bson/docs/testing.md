# Testing

The release suite includes:

- Public export and option-contract tests.
- Byte-for-byte v1 compatibility fixtures.
- All BSON value families.
- Exact signed and unsigned 64-bit boundaries.
- Reentrant `toBSON()` behavior.
- Deep iterative documents.
- Accessor and `toBSON()` security policies.
- Duplicate keys, canonical arrays, malformed sizes and UTF-8.
- Arbitrary stream split points.
- Worker serialization and deserialization.
- Document and array views.
- RawMongo OP_MSG, batching, ownership and CRC-32C.
- Installed CommonJS and ESM package consumers.
- Strict TypeScript declaration consumers.

Use `raw-bson/testing` for deterministic fixtures, recording, and malformed input generation.
