# RawNode BSON

RawNode BSON is a zero-runtime-dependency BSON codec for Node.js with a compatibility-preserving v1 surface and an enterprise runtime built for RawMongo, streaming systems, untrusted input boundaries, and high-throughput services.

Version 2 keeps the original `raw-bson` API and wire bytes while adding:

- Iterative serialization, deserialization, and size calculation for deeply nested documents.
- Reentrant-safe serialization with bounded reusable byte arenas.
- Compatibility, strict, production, RawMongo, and web profiles.
- Direct-target and leased zero-copy encoding APIs.
- Lazy BSON document and array views.
- Bounded encode/decode streams and async-sequence helpers.
- Optional worker-thread codec offload with queue, timeout, and abort controls.
- A segmented OP_MSG codec for RawMongo, including server-limit batching and CRC-32C.
- Fluent encoder and decoder builders.
- Structured errors, metrics, Prometheus output, diagnostics, health checks, CLI commands, and first-party TypeScript declarations.

## Requirements

- Node.js 20 or newer.
- No runtime npm dependencies.

## Compatibility-first usage

Existing CommonJS applications can continue unchanged:

```js
const BSON = require('raw-bson');

const bytes = BSON.serialize({
  name: 'RawNode',
  active: true,
});

const document = BSON.deserialize(bytes);
```

The same API is available through ESM:

```js
import BSON, { serialize, deserialize } from 'raw-bson';

const bytes = serialize({ framework: 'RawNode' });
const document = deserialize(bytes);
```

The default profile is `compat`. It preserves the original serialization defaults, duplicate-key behavior, accessor behavior, BSON wrappers, and byte representation.

## Enterprise runtime

```js
import { createBSON } from 'raw-bson';

const bson = createBSON({
  profile: 'production',
  toBSONAllowlist: [TrustedModel],
  limits: {
    maxDocumentBytes: 16 * 1024 * 1024,
    maxDepth: 128,
    maxKeys: 50_000,
    maxWorkUnits: 1_000_000,
  },
});

const bytes = bson.serialize({ safe: true });
const value = bson.deserialize(bytes);

await bson.close();
```

The production profile enables iterative traversal, duplicate-key rejection, canonical array checks, bounded work, cryptographically secure randomness without a weak fallback, and observability.

## Direct and leased encoding

Write BSON directly into a buffer owned by the caller:

```js
const target = Buffer.allocUnsafe(4096);
const result = BSON.serializeIntoBuffer(
  { orderId: 'ord_1001', total: 4999 },
  target,
  { index: 32 },
);

const documentBytes = target.subarray(32, result.nextIndex);
```

Lease an arena-backed buffer and avoid the final owned-buffer copy:

```js
const runtime = BSON.createBSON({ profile: 'rawmongo' });
const lease = runtime.serializeLeased({ insert: 'users', $db: 'app' });

try {
  socket.write(lease.bytes);
} finally {
  lease.release();
}
```

Leased bytes become invalid after `release()`. Call `toOwnedBuffer()` before release when the bytes must outlive the lease.

## Fluent API

```js
const encoder = runtime
  .encoder()
  .checkKeys()
  .ignoreUndefined();

const decoder = runtime
  .decoder()
  .promoteLongs(false)
  .bsonRegExp();

const bytes = encoder.encode({ value: 42 });
const value = decoder.decode(bytes);
```

## Lazy document views

```js
const view = runtime.view(bytes);

try {
  const id = view.getObjectId('_id');
  const selected = view.select(['name', 'status']);
  const nested = view.getView('profile');
  nested?.release();
} finally {
  view.release();
}
```

Views index BSON element boundaries and materialize only requested fields. Borrowed views must not outlive their source buffer. Use `retain()` or `toOwnedBuffer()` when ownership must be extended.

## Streams and async sequences

```js
const decodeStream = BSON.createDecodeStream({
  maxDocumentBytes: 16 * 1024 * 1024,
});

source.pipe(decodeStream).on('data', (document) => {
  // One complete BSON document.
});
```

```js
for await (const document of BSON.decodeBsonSequence(chunks)) {
  // Bounded document-by-document decoding.
}
```

## RawMongo integration

```js
import { createBSON } from 'raw-bson';
import { RawMongoBsonCodec } from 'raw-bson/rawmongo';

const runtime = createBSON({ profile: 'rawmongo' });
const codec = new RawMongoBsonCodec(runtime);

codec.negotiate({
  maxBsonObjectSize: 16 * 1024 * 1024,
  maxMessageSizeBytes: 48 * 1024 * 1024,
  maxWriteBatchSize: 100_000,
});

const message = codec.encodeOpMsg(
  { insert: 'users', ordered: false, $db: 'app' },
  { identifier: 'documents', documents },
);

await message.writeToAsync(socket);
```

The OP_MSG body, section prefix, and BSON documents remain separate socket segments. RawMongo therefore avoids creating an additional aggregate section buffer and another full message buffer. `encodeOpMsgBatches()` and `planWriteBatches()` honor negotiated server limits.

## Worker offload

```js
const runtime = BSON.createBSON({
  profile: 'production',
  workers: {
    enabled: true,
    size: 2,
    maxQueued: 32,
    timeoutMs: 30_000,
  },
});

const bytes = await runtime.serializeAsync(largeDocument, {
  forceWorker: true,
  signal,
});
```

Small documents should stay on the synchronous fast path. Workers are intended for large CPU-heavy operations and use bounded queues.

## Extended JSON and on-demand subpaths

```js
import { parse, stringify } from 'raw-bson/ejson';
import { parseToElements } from 'raw-bson/on-demand';
```

The historical misspelled internal file remains available to existing internal consumers, while the supported public subpath is `raw-bson/ejson`.

## Profiles

| Profile | Purpose |
|---|---|
| `compat` | Original defaults and fastest general compatibility path |
| `strict` | Reject accessors, custom serializers, duplicate keys, and noncanonical arrays |
| `production` | Strict limits, allowlisted `toBSON()`, health, metrics, and diagnostics |
| `rawmongo` | MongoDB-size defaults and low-copy driver integration |
| `web` | Smaller memory ceilings for constrained runtimes |

## CLI

```bash
rawnode-bson doctor --json
rawnode-bson compat --json
rawnode-bson bench --iterations=100000 --json
rawnode-bson inspect ./documents.bson --json
rawnode-bson profiles --json
```

RawNode Console integration also registers `bson:doctor`, `bson:compat`, `bson:bench`, and `bson:inspect` through `BsonServiceProvider`.

## Validation

```bash
npm run check
npm test
npm run check:types
npm run check:consumer
npm run ci:zero-deps
npm run bench:core -- --iterations=100000 --rounds=5
```

`npm run check:consumer` packs the project, installs the tarball into a clean temporary consumer, and validates both CommonJS and ESM imports.

## Important `Long` note

BSON int64 stores 64 data bits but no signedness flag. An unsigned `Long` preserves its bits across a BSON round trip, but deserialization returns the normal signed interpretation. Call `toUnsigned()` when the application owns an unsigned schema.

## Documentation

- [Architecture](docs/architecture.md)
- [RawMongo integration](docs/rawmongo-integration.md)
- [Security](SECURITY.md)
- [Performance](docs/performance.md)
- [Operations and release checklist](docs/operations.md)
- [Compatibility](COMPATIBILITY.md)
- [Upgrade guide](UPGRADE.md)

## License

MIT
