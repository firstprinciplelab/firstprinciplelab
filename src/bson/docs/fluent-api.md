# Fluent API

## Encoder

```js
const encoder = bson.encoder()
  .checkKeys()
  .functions(false)
  .ignoreUndefined()
  .minimumBuffer(64 * 1024)
  .limits({ maxDepth: 128 });

const owned = encoder.encode(document);
const leased = encoder.lease(document);
const size = encoder.sizeOf(document);
encoder.into(document, target, 32);
```

## Decoder

```js
const decoder = bson.decoder()
  .promoteValues()
  .promoteLongs(false)
  .promoteBuffers(false)
  .bigInt64()
  .bsonRegExp()
  .utf8(true);

const object = decoder.decode(bytes);
const view = decoder.view(bytes);
```

Builders are immutable and safe to retain as application singletons.
