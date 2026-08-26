# Upgrading from RawNode BSON 1

## No-code upgrade

Existing code can continue to import and call `raw-bson` as before. The root package starts in the `compat` profile.

```js
const BSON = require('raw-bson');
const bytes = BSON.serialize(document);
const output = BSON.deserialize(bytes);
```

## Enable production hardening deliberately

Production mode changes policy, not wire format:

```js
const bson = BSON.createBSON({
  profile: 'production',
  toBSONAllowlist: [User, Order],
});
```

Review these changes before enabling it:

- Enumerable getters are rejected rather than executed.
- Duplicate keys are rejected.
- Array indexes must be canonical.
- `toBSON()` is allowed only for configured constructors.
- Depth, key, array, string, binary, document, and work budgets are enforced.
- Secure randomness fails closed if the runtime cannot supply cryptographic bytes.

## Move RawMongo to the integrated codec

Create one `rawmongo` runtime per process or worker and negotiate limits from the selected MongoDB server:

```js
const runtime = BSON.createBSON({ profile: 'rawmongo' });
const codec = BSON.createRawMongoCodec();
codec.negotiate(helloResponse);
```

Prefer `encodeOpMsg()`, `encodeOpMsgBatches()`, document views, and leased encoding over concatenating BSON result buffers manually.

## Adopt ownership-aware APIs

`serialize()` returns an owned byte array and is always safe to retain.

`serializeLeased()` and RawMongo `WireMessage` segments are borrowed resources. Release them after the socket flush or convert them to owned buffers.

## Worker guidance

Do not move every codec operation to workers. Use `serializeAsync()` and `deserializeAsync()` for large operations or explicit offline/bulk workloads. Worker queues are bounded and aborting an in-flight operation replaces the worker.

## TypeScript

The package now supplies strict NodeNext declarations. Replace local ambient declarations with the package declarations and import specialized APIs from documented subpaths.
