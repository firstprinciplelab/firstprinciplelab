# Compatibility Contract

RawNode BSON 2 is an additive enterprise release. The default root entry retains the v1 call patterns and BSON wire representation.

## Preserved root API

The immutable v1 contract contains 31 exports, including every BSON wrapper, `serialize`, `serializeWithBufferAndIndex`, `deserialize`, `calculateObjectSize`, `setInternalBufferSize`, `deserializeStream`, `serializeInto`, EJSON, and on-demand parsing.

The release suite verifies that every v1 export remains present and compares generated v1 and v2 BSON byte sequences across randomized documents.

## Preserved defaults

The `compat` profile retains:

- `checkKeys: false`
- `serializeFunctions: false`
- `ignoreUndefined: true`
- `promoteValues: true`
- `promoteLongs: true`
- `promoteBuffers: false`
- relaxed duplicate-key last-write behavior
- normal JavaScript object prototypes
- accessor and `toBSON()` invocation

## Immutable legacy entry

Applications that require the exact historical implementation can use:

```js
const legacy = require('raw-bson/legacy');
```

The legacy subpath is a frozen v1 snapshot and exposes only the original 31-export contract.

## Intentional corrections in the main entry

The main v2 entry corrects exact 64-bit `Long` string parsing at signed and unsigned boundaries. Normal v1 values remain unchanged. The frozen legacy subpath retains the historical parser for forensic or regression use.

The root-document nonzero-offset serializer behavior is also corrected in the enterprise direct-target API. The existing `serializeWithBufferAndIndex()` return contract remains the index of the last written byte.

## Wire compatibility

BSON type bytes, little-endian integers, string lengths, nested-document lengths, terminators, binary subtypes, Extended JSON wrappers, ObjectId bytes, Decimal128 bytes, and OP_MSG BSON payloads remain wire compatible.

## Unsigned `Long`

Signedness is not represented in BSON int64. The two 32-bit words survive a round trip, but the deserialized `Long` uses the signed interpretation. Applications with an unsigned schema should call `toUnsigned()`.

## Compatibility gates

A compatibility release must pass:

- all v1 golden fixtures;
- randomized byte-for-byte differential serialization;
- all 31 legacy exports;
- CommonJS and ESM constructor identity checks;
- installed-package consumer checks;
- direct-target offset checks;
- reentrant `toBSON()` checks;
- EJSON and BSON wrapper round trips.
