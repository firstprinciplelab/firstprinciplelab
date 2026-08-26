# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 9 — String and Hash Command Helpers**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `src/redis/core/encoders.js`, `src/redis/core/parser.js`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents the immediate string and hash command helpers exposed by `KeyMutationChain`:

```js
append(value)
strlen()
getRange(start, end)
setRange(offset, value)

hset(fieldOrObject, value = undefined)
hget(field)
hgetall()
hdel(...fields)
hexists(field)
hincrBy(field, amount)
hincrByFloat(field, amount)
```

These methods differ from the chain’s `SET` and counter builders:

* They execute immediately.
* They do not require `save()` or `exec()`.
* They do not become pending state for `toCommand()`.
* They do not consume pending `SET` or counter state.
* They do not reset the chain.
* Except for `hgetall()`, they pass the retained client’s result through without chain-level normalization.

The exact command arrays are constructed directly by the methods and submitted through the chain’s internal command executor. 

---

# **2. What Problem Do These Helpers Solve?**

A chain already carries one Redis key:

```js
const chain = redis.chain('profile:42');
```

Without key-centered helpers, every operation would require repeating that key in a raw command:

```js
await redis.sendCommand([
  'HGET',
  'profile:42',
  'displayName',
]);
```

The helpers retain the single-key mental model:

```js
await chain.hget('displayName');
```

```txt
KeyMutationChain
    key = profile:42
          │
          ├── append(value)
          │      └── APPEND profile:42 value
          │
          ├── getRange(start, end)
          │      └── GETRANGE profile:42 start end
          │
          ├── hset(field, value)
          │      └── HSET profile:42 field value
          │
          └── hgetall()
                 └── HGETALL profile:42
                         │
                         ▼
              client.sendCommand(args)
                         │
                         ▼
                     Redis server
```

The chain supplies key association and selected local normalization. The retained client still owns encoding, admission, transport, reply parsing, command policy, timeouts, and connection lifecycle.

---

# **3. Public API Summary**

| Method                        | Classification                  | Command intent                  | Local preprocessing                           | Return                                      |
| ----------------------------- | ------------------------------- | ------------------------------- | --------------------------------------------- | ------------------------------------------- |
| `append(value)`               | Immediate command terminator    | `APPEND key value`              | None                                          | Promise of client result                    |
| `strlen()`                    | Immediate command terminator    | `STRLEN key`                    | None                                          | Promise of client result                    |
| `getRange(start, end)`        | Immediate command terminator    | `GETRANGE key start end`        | None                                          | Promise of client result                    |
| `setRange(offset, value)`     | Immediate command terminator    | `SETRANGE key offset value`     | None                                          | Promise of client result                    |
| `hset(fieldOrObject, value)`  | Validating immediate terminator | `HSET key ...fields`            | Pair selection or hash flattening             | Promise, or synchronous preprocessing error |
| `hget(field)`                 | Immediate command terminator    | `HGET key field`                | None                                          | Promise of client result                    |
| `hgetall()`                   | Normalizing async terminator    | `HGETALL key`                   | Alternating array → null-prototype object     | Promise of normalized object                |
| `hdel(...fields)`             | Immediate command terminator    | `HDEL key ...fields`            | Rest-argument collection                      | Promise of client result                    |
| `hexists(field)`              | Immediate command terminator    | `HEXISTS key field`             | None                                          | Promise of client result                    |
| `hincrBy(field, amount)`      | Validating immediate terminator | `HINCRBY key field amount`      | Positive-safe-integer conversion              | Promise, or synchronous validation error    |
| `hincrByFloat(field, amount)` | Validating immediate terminator | `HINCRBYFLOAT key field amount` | Finite numeric conversion and stringification | Promise, or synchronous validation error    |

All are public instance APIs. Their Promise results are public-by-return values.

---

# **4. Shared Immediate-Execution Model**

The methods submit their command through the chain’s internal asynchronous execution path:

```txt
public helper
     │
     ├── optional synchronous preprocessing
     │
     ▼
_executeCommand(commandArray)
     │
     ├── assert client.sendCommand exists
     ├── update optional chain metrics
     ├── invoke optional chain callbacks
     └── await client.sendCommand(commandArray)
               │
               ▼
        return or rethrow result
```

The executor:

1. Requires a client exposing `sendCommand(args)`.
2. Creates a redacted callback preview.
3. Increments `commands` when chain metrics are enabled.
4. Awaits the client Promise.
5. Increments either `successes` or `errors`.
6. Returns the client result unchanged.
7. Rethrows the original client or Redis error unchanged. 

## **4.1 Promise timing**

For helpers without local preprocessing:

```js
append()
strlen()
getRange()
setRange()
hget()
hdel()
hexists()
```

the public method returns the Promise from `_executeCommand()`.

Client-capability, encoding, connection, and Redis failures therefore surface as Promise rejections.

Some helpers perform work before calling `_executeCommand()`:

```js
hset()
hincrBy()
hincrByFloat()
```

Those methods can throw synchronously before any Promise is returned.

## **4.2 No automatic reset**

Execution does not clear:

* A pending `SET` value.
* TTL state.
* `NX` or `XX`.
* The old-value flag.
* A pending counter operation.
* `ifNew()`.
* JSON GET parsing mode.

```js
const chain = redis
  .chain('example')
  .text('pending-value')
  .ex(60);

await chain.append(':suffix');

console.log(chain.toCommand());
// ['SET', 'example', 'pending-value', 'EX', 60]
```

The `APPEND` has already executed, while the `SET` remains pending.

## **4.3 No previewable immediate-command state**

These methods do not store their commands as fluent state.

```js
const chain = redis
  .chain('example')
  .text('pending');

await chain.append(':suffix');

console.log(chain.toCommand());
// Describes the pending SET, not the earlier APPEND.
```

`preview()`, `dryRun()`, and `debug()` cannot preview a future `APPEND`, `HSET`, or `SETRANGE` call before it executes.

---

# **5. String Helper Overview**

| Method                    | Command array                      |
| ------------------------- | ---------------------------------- |
| `append(value)`           | `['APPEND', key, value]`           |
| `strlen()`                | `['STRLEN', key]`                  |
| `getRange(start, end)`    | `['GETRANGE', key, start, end]`    |
| `setRange(offset, value)` | `['SETRANGE', key, offset, value]` |

The chain performs no string-specific decoding for any of these methods.

---

# **6. `append(value)`**

## **6.1 Signature**

```js
append(value)
```

## **6.2 Command**

```js
[
  'APPEND',
  chain.key,
  value,
]
```

The supplied value is placed into the command array unchanged.

```js
const result = await redis
  .chain('audit:42')
  .append('\ncompleted');
```

## **6.3 Input behavior**

`append()` does not:

* Call `String(value)` locally.
* Call `JSON.stringify()`.
* Validate null or undefined through `_setValue()`.
* Require a string.
* Copy a Buffer.
* Inspect the pending chain value.
* Apply a configured TTL.
* Apply `NX` or `XX`.

Actual argument encoding belongs to the client.

With the current standard `RawNodeRedis` path:

* Strings are encoded as UTF-8.
* Buffers are sent as binary command arguments.
* Finite numbers are converted to numeric strings.
* Booleans become `true` or `false`.
* `null` becomes the bytes for `null` under the encoder defaults.
* `undefined` is rejected by the encoder defaults.
* Unsupported objects fall back to ordinary `String(value)` conversion because strict type mode is disabled in the canonical encoder.

This means:

```js
await chain.append({
  active: true,
});
```

does not append JSON. With the current encoder defaults, the object ordinarily becomes:

```txt
[object Object]
```

Explicitly serialize application objects first when JSON text is intended:

```js
await chain.append(
  JSON.stringify({
    active: true,
  }),
);
```

## **6.4 Redis request and reply separation**

| Layer                     | Behavior                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['APPEND', key, value]`                                                                                               |
| Redis normally replies    | ⚠️ External Redis behavior: the resulting string length; a missing key is created as an empty string before the append |
| Chain exposes             | The client/parser result unchanged                                                                                     |

Redis documents an integer reply containing the resulting string length. ([Redis][1])

With the current parser’s ordinary integer handling, a safely representable result is normally a JavaScript number.

## **6.5 Repetition and concurrency**

`APPEND` is a mutation. Repeating the call appends the value again:

```js
await chain.append('A');
await chain.append('A');
```

The chain does not deduplicate calls or add an idempotency token.

Each call is one Redis command. Any single-command atomicity is **⚠️ external Redis behavior**; the chain does not create a wider transaction around multiple appends.

## **6.6 Observability redaction**

Execution callback previews replace the appended value:

```js
[
  'APPEND',
  chain.key,
  '[redacted]',
]
```

The key remains visible.

This redaction occurs through the internal positional redactor regardless of the chain’s `redact` option. 

---

# **7. `strlen()`**

## **7.1 Signature**

```js
strlen()
```

## **7.2 Command**

```js
[
  'STRLEN',
  chain.key,
]
```

## **7.3 Redis request and reply separation**

| Layer                     | Behavior                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['STRLEN', key]`                                                                               |
| Redis normally replies    | ⚠️ External Redis behavior: the stored string’s byte length, or `0` when the key does not exist |
| Chain exposes             | The client/parser result unchanged                                                              |

Redis returns an error when the key holds a non-string value. ([Redis][2])

The chain does not convert the result to:

* A Boolean.
* A byte-size object.
* A character count.
* A duration.
* A string.

## **7.4 Byte length, not JavaScript character count**

Redis strings are byte sequences. The returned length is controlled by Redis and does not necessarily equal JavaScript’s UTF-16 `string.length`.

For example, a UTF-8 encoded character can occupy more than one byte.

The chain performs no character-count calculation.

## **7.5 Pending state**

`strlen()` asks Redis about the currently stored server value. It does not inspect a locally pending `.text()`, `.json()`, or `.buffer()` value.

```js
const chain = redis
  .chain('example')
  .text('pending');

const serverLength = await chain.strlen();
```

`serverLength` reflects Redis before the pending `SET` is saved.

---

# **8. `getRange(start, end)`**

## **8.1 Signature**

```js
getRange(start, end)
```

## **8.2 Command**

```js
[
  'GETRANGE',
  chain.key,
  start,
  end,
]
```

The chain passes `start` and `end` to the client unchanged.

It does not locally require:

* Integers.
* Safe integers.
* Non-negative values.
* `start <= end`.
* JavaScript numbers rather than numeric strings.

Invalid or unsupported offsets are delegated to the client encoder and Redis.

## **8.3 Redis range behavior**

Redis defines both offsets as inclusive and allows negative offsets to count backward from the end. Out-of-range requests are clipped to the available string. ([Redis][3])

```js
const tail = await redis
  .chain('log:42')
  .getRange(-16, -1);
```

## **8.4 Redis request and reply separation**

| Layer                     | Behavior                                                                     |
| ------------------------- | ---------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['GETRANGE', key, start, end]`                                              |
| Redis normally replies    | ⚠️ External Redis behavior: a bulk string containing the selected byte range |
| Chain exposes             | The client/parser result unchanged                                           |

With the current parser’s default:

```js
returnBuffers: true
```

a bulk-string result is ordinarily exposed as a `Buffer`. With `returnBuffers: false`, the parser decodes it as UTF-8 text. 

```js
const raw = await chain.getRange(0, 15);

const text = Buffer.isBuffer(raw)
  ? raw.toString('utf8')
  : raw;
```

## **8.5 Binary ranges**

Because Redis strings are byte-oriented, `getRange()` can retrieve binary slices.

The chain does not:

* Decode binary payloads.
* Validate UTF-8.
* Parse JSON.
* Copy or transform a Buffer result.

The result shape belongs to the retained client and parser.

---

# **9. `setRange(offset, value)`**

## **9.1 Signature**

```js
setRange(offset, value)
```

## **9.2 Command**

```js
[
  'SETRANGE',
  chain.key,
  offset,
  value,
]
```

Neither argument receives chain-level validation.

The method does not locally require:

* A non-negative integer offset.
* A string value.
* A Buffer value.
* A finite number.
* A maximum size.

The current client encoder and Redis remain responsible for accepting or rejecting the command.

## **9.3 Redis range behavior**

Redis overwrites bytes starting at the supplied zero-based offset. When the offset extends beyond the current string length, Redis pads the gap with zero bytes. A missing key is treated as an empty string. Redis returns the resulting string length. ([Redis][4])

## **9.4 Redis request and reply separation**

| Layer                     | Behavior                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['SETRANGE', key, offset, value]`                                                     |
| Redis normally replies    | ⚠️ External Redis behavior: an integer containing the string length after modification |
| Chain exposes             | The client/parser result unchanged                                                     |

## **9.5 Large-offset warning**

Redis documents that a very large offset can require allocation and zero-filling of intermediate bytes. That server-side allocation can be expensive and can block Redis while the memory is established. ([Redis][4])

The chain does not impose a smaller offset limit or estimate the server allocation.

## **9.6 Observability redaction**

Execution callback previews preserve the key and offset but redact the replacement value:

```js
[
  'SETRANGE',
  chain.key,
  offset,
  '[redacted]',
]
```

The offset can reveal the layout of a structured binary value even though the bytes are hidden.

---

# **10. String Helper Comparison**

| Concern                           | `append()` |     `strlen()` |   `getRange()` | `setRange()` |
| --------------------------------- | ---------: | -------------: | -------------: | -----------: |
| Mutates Redis                     |        Yes |             No |             No |          Yes |
| Accepts a value                   |        Yes |             No |             No |          Yes |
| Accepts offsets                   |         No |             No |  Start and end |   One offset |
| Local argument validation         |         No |             No |             No |           No |
| Local result normalization        |         No |             No |             No |           No |
| Bulk-string result                |         No |             No |            Yes |           No |
| Integer result                    |        Yes |            Yes |             No |          Yes |
| Value redacted in chain callbacks |        Yes | Not applicable | Not applicable |          Yes |
| Uses pending `SET` value          |         No |             No |             No |           No |
| Clears chain state                |         No |             No |             No |           No |

---

# **11. Hash Helper Overview**

| Method                        | Command array                                            |
| ----------------------------- | -------------------------------------------------------- |
| `hset(field, value)`          | `['HSET', key, field, value]`                            |
| `hset(objectOrMapOrArray)`    | `['HSET', key, ...flattenedFields]`                      |
| `hget(field)`                 | `['HGET', key, field]`                                   |
| `hgetall()`                   | `['HGETALL', key]`                                       |
| `hdel(...fields)`             | `['HDEL', key, ...fields]`                               |
| `hexists(field)`              | `['HEXISTS', key, field]`                                |
| `hincrBy(field, amount)`      | `['HINCRBY', key, field, normalizedAmount]`              |
| `hincrByFloat(field, amount)` | `['HINCRBYFLOAT', key, field, String(normalizedAmount)]` |

Hash values are not automatically serialized or parsed as JSON.

---

# **12. `hset(fieldOrObject, value = undefined)`**

## **12.1 Signature**

```js
hset(fieldOrObject, value = undefined)
```

`hset()` has two runtime modes:

```txt
pair mode
object-flattening mode
```

The selection condition is exact:

```js
value === undefined &&
typeof fieldOrObject === 'object' &&
!Buffer.isBuffer(fieldOrObject)
```

When that condition is true, the first argument is passed to the internal hash flattener.

Otherwise, the method uses pair mode:

```js
[fieldOrObject, value]
```

The mode-selection and helper methods are confirmed directly by the current implementation.

---

# **13. HSET Pair Mode**

## **13.1 Example**

```js
await redis
  .chain('profile:42')
  .hset('displayName', 'Ada');
```

Command:

```js
[
  'HSET',
  'profile:42',
  'displayName',
  'Ada',
]
```

## **13.2 Pair-mode input handling**

Pair mode performs no local field or value validation.

It accepts the arguments as supplied and delegates their encoding.

```js
await chain.hset(
  Buffer.from('binary-field'),
  Buffer.from([0x01, 0x02]),
);
```

## **13.3 Omitted value caveat**

For a non-object first argument, omitting the second argument selects pair mode:

```js
chain.hset('field');
```

The constructed command is:

```js
[
  'HSET',
  chain.key,
  'field',
  undefined,
]
```

With the current standard client, the canonical encoder rejects the undefined argument and `RawNodeRedis.sendCommand()` returns a rejected Promise carrying:

```txt
code: REDIS_COMMAND_ENCODE_FAILED
cause.code: RESP_ENCODER_UNDEFINED_ARGUMENT
```

The client wraps encoder failures before command admission. 

The same issue occurs with a Buffer field and no value:

```js
chain.hset(
  Buffer.from('field'),
);
```

Buffer fields are explicitly excluded from object mode.

---

# **14. HSET Map Mode**

## **14.1 Example**

```js
await redis
  .chain('profile:42')
  .hset(new Map([
    ['displayName', 'Ada'],
    ['status', 'active'],
  ]));
```

Command:

```js
[
  'HSET',
  'profile:42',
  'displayName',
  'Ada',
  'status',
  'active',
]
```

## **14.2 Map field validation**

Map entries are iterated in insertion order.

The flattener rejects a Map field only when it is exactly:

```txt
undefined
null
''
```

The generated synchronous error is:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_VALUE
command: HSET
message: Hash field must be non-empty.
```

Other field forms—including an empty Buffer—are not rejected by this local check.

Values receive no local validation or conversion.

## **14.3 Empty Map**

An empty Map is accepted locally and flattens to no field/value arguments:

```js
chain.hset(new Map());
```

The resulting command is:

```js
[
  'HSET',
  chain.key,
]
```

Redis requires at least one field/value pair, so the eventual server response is expected to be an external Redis syntax or arity error.

The chain does not prevalidate this condition.

---

# **15. HSET Flat-Array Mode**

## **15.1 Example**

```js
await redis
  .chain('profile:42')
  .hset([
    'displayName', 'Ada',
    'status', 'active',
  ]);
```

The array must contain an even number of items.

```txt
[field, value, field, value, ...]
```

## **15.2 Validation**

An odd-length array throws synchronously:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_VALUE
command: HSET
message: Hash field array must contain an even number of items.
```

```js
chain.hset([
  'field-a',
  'value-a',
  'field-b',
]);
// Synchronous CHAIN_INVALID_VALUE
```

## **15.3 Copy behavior**

The flattener returns:

```js
input.slice()
```

Therefore:

* A new outer array is created.
* Nested objects and Buffers remain shared references.
* No field validation occurs.
* No value validation occurs.

An empty array is accepted locally and produces `HSET key` with no pairs.

---

# **16. HSET Object Mode**

## **16.1 Plain-object example**

```js
await redis
  .chain('profile:42')
  .hset({
    displayName: 'Ada',
    status: 'active',
  });
```

The flattener uses:

```js
Object.entries(input)
```

Resulting command:

```js
[
  'HSET',
  'profile:42',
  'displayName',
  'Ada',
  'status',
  'active',
]
```

## **16.2 Object values are raw**

This does not perform JSON serialization:

```js
await chain.hset({
  settings: {
    theme: 'dark',
  },
});
```

The value object is forwarded to the client. Under the current encoder’s non-strict fallback, it ordinarily becomes:

```txt
[object Object]
```

Explicitly serialize values that should contain JSON:

```js
await chain.hset({
  settings: JSON.stringify({
    theme: 'dark',
  }),
});
```

## **16.3 Object detection is broader than “plain object”**

The executable condition checks only:

```js
typeof input === 'object'
```

after the Map and Array branches.

It does not require a plain object.

Consequently:

| Input         | Executable behavior                                        |
| ------------- | ---------------------------------------------------------- |
| Plain object  | Flattened with `Object.entries()`                          |
| `Uint8Array`  | Enumerable indexes can become hash fields                  |
| `ArrayBuffer` | Usually produces no enumerable entries                     |
| `Date`        | Usually produces no enumerable entries                     |
| `Set`         | Usually produces no enumerable entries                     |
| `null`        | Rejected by the final invalid-input branch                 |
| Buffer        | Excluded from object mode and treated as a pair-mode field |

This broad detection is confirmed behavior, not a recommendation to use arbitrary object types.

## **16.4 Validation asymmetry**

Map mode validates exact null, undefined, and empty-string field names.

Plain-object mode does not repeat that validation. Object property names are taken directly from `Object.entries()`, including an empty-string property name when present.

Flat-array mode also does not validate individual fields.

---

# **17. HSET Result Semantics**

| Layer                     | Behavior                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HSET', key, field, value, ...]`                                                                                  |
| Redis normally replies    | ⚠️ External Redis behavior: the number of fields newly added; updating existing fields does not increase that count |
| Chain exposes             | Client/parser result unchanged                                                                                      |

Redis accepts multiple field/value pairs and returns an integer count of newly added fields. ([Redis][5])

The chain does not return:

```js
{
  added,
  updated,
}
```

It also does not convert the result to Boolean.

## **17.1 HSET callback redaction**

Execution callback previews retain field names but redact value positions:

```js
[
  'HSET',
  chain.key,
  'displayName',
  '[redacted]',
  'status',
  '[redacted]',
]
```

Field names and the Redis key remain visible.

---

# **18. `hget(field)`**

## **18.1 Signature**

```js
hget(field)
```

## **18.2 Command**

```js
[
  'HGET',
  chain.key,
  field,
]
```

The field is forwarded without chain-level validation or conversion.

## **18.3 Redis request and reply separation**

| Layer                     | Behavior                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HGET', key, field]`                                                                                     |
| Redis normally replies    | ⚠️ External Redis behavior: the field value as a bulk string, or null when the key or field does not exist |
| Chain exposes             | Client/parser result unchanged                                                                             |

Redis documents a bulk-string value or a null reply. ([Redis][6])

With the current parser default:

```js
returnBuffers: true
```

an existing value is ordinarily a Buffer.

```js
const raw = await redis
  .chain('profile:42')
  .hget('displayName');

const displayName = Buffer.isBuffer(raw)
  ? raw.toString('utf8')
  : raw;
```

## **18.4 No JSON parsing**

`hget()` does not consult the chain’s `_parse` mode.

```js
const value = await redis
  .chain('profile:42')
  .asJson()
  .hget('settings');
```

`asJson()` affects `get()`, not `hget()`.

A JSON hash value must be parsed explicitly:

```js
const text = Buffer.isBuffer(value)
  ? value.toString('utf8')
  : value;

const settings =
  text == null
    ? null
    : JSON.parse(text);
```

---

# **19. `hgetall()`**

## **19.1 Signature**

```js
async hgetall()
```

## **19.2 Command**

```js
[
  'HGETALL',
  chain.key,
]
```

After awaiting the client result, `hgetall()` calls the internal hash-response decoder.

## **19.3 Normalized return shape**

When the raw result is an alternating JavaScript array:

```js
[
  field1,
  value1,
  field2,
  value2,
]
```

the method returns:

```js
Object.create(null)
```

populated as:

```js
{
  [stringField1]: value1,
  [stringField2]: value2,
}
```

The object has no `Object.prototype`.

```js
const hash = await chain.hgetall();

console.log(Object.getPrototypeOf(hash));
// null
```

The exact decoder and flattener are internal machinery rather than stable standalone APIs. 

## **19.4 Field conversion**

Field names are converted as follows:

| Raw field       | Returned property name                       |
| --------------- | -------------------------------------------- |
| Buffer          | UTF-8 string                                 |
| `Uint8Array`    | UTF-8 string over the represented byte range |
| Any other value | `String(value)`                              |

Values are preserved unchanged.

With default Buffer replies:

```js
const hash = await chain.hgetall();

for (const [field, rawValue] of Object.entries(hash)) {
  const value = Buffer.isBuffer(rawValue)
    ? rawValue.toString('utf8')
    : rawValue;

  console.log(field, value);
}
```

## **19.5 Binary field-name limitation**

Binary hash field names are not retained as Buffers in the returned object.

They are decoded as UTF-8 property names. Consequently:

* Original byte identity is lost.
* Invalid UTF-8 sequences can be replaced during decoding.
* Different byte sequences can potentially collapse to the same JavaScript property name.
* The returned object cannot represent two fields that decode to the same property string independently.

Use `hget(field)` when exact binary field identity is required.

## **19.6 Non-array result behavior**

The decoder begins with:

```js
const out = Object.create(null);

if (!Array.isArray(raw)) {
  return out;
}
```

Therefore, any non-array client result becomes an empty null-prototype object.

It does not throw for:

```txt
null
Map
plain object
string
Buffer
```

## **19.7 RESP3 compatibility caveat**

Redis documents:

* An alternating array reply for RESP2.
* A map reply for RESP3. ([Redis][7])

The current RawNode RESP3 parser exposes maps as:

* A `Map` by default.
* A null-prototype object when `mapsAsObjects: true`.

`KeyMutationChain#hgetall()` recognizes neither shape; it normalizes arrays only. Therefore, when the current parser exposes a native RESP3 HGETALL map, this chain resolves to an empty null-prototype object and discards the map entries. The parser’s default map behavior and the chain’s array-only decoder establish this limitation.

> **RESP3 limitation**
>
> `hgetall()` is currently RESP2-array-shaped. Do not rely on it to preserve HGETALL data through an unmodified RESP3 map reply.

A raw client call can preserve the parser result:

```js
const raw = await redis.sendCommand([
  'HGETALL',
  'profile:42',
]);
```

The exact shape then depends on the parser configuration.

## **19.8 Odd-array behavior**

For a custom compatible client that returns an odd-length array:

```js
[
  'field-a',
  'value-a',
  'field-b',
]
```

the decoder sets:

```js
out['field-b'] = undefined;
```

It does not validate the alternating-array length.

## **19.9 Redis request and reply separation**

| Layer                     | Behavior                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HGETALL', key]`                                                                                      |
| Redis normally replies    | ⚠️ External Redis behavior: all fields and values; RESP2 uses an array and RESP3 uses a map             |
| Chain exposes             | Alternating arrays become a null-prototype object; any non-array becomes an empty null-prototype object |

---

# **20. `hdel(...fields)`**

## **20.1 Signature**

```js
hdel(...fields)
```

## **20.2 Command**

```js
[
  'HDEL',
  chain.key,
  ...fields,
]
```

Example:

```js
const removed = await redis
  .chain('profile:42')
  .hdel(
    'temporary',
    'legacy',
  );
```

## **20.3 Redis request and reply separation**

| Layer                     | Behavior                                                          |
| ------------------------- | ----------------------------------------------------------------- |
| RawNode Redis chain sends | `['HDEL', key, ...fields]`                                        |
| Redis normally replies    | ⚠️ External Redis behavior: the number of existing fields removed |
| Chain exposes             | Client/parser result unchanged                                    |

Redis ignores requested fields that do not exist and removes the hash key when no fields remain. ([Redis][8])

## **20.4 Empty field list**

The chain permits:

```js
chain.hdel();
```

This constructs:

```js
[
  'HDEL',
  chain.key,
]
```

There is no local “at least one field” check.

Redis command arity validation is therefore deferred to the server.

## **20.5 No field flattening**

Unlike `hset()`, `hdel()` does not flatten arrays.

```js
chain.hdel([
  'field-a',
  'field-b',
]);
```

passes the array as one command argument. Under the current non-strict encoder fallback, that array ordinarily becomes:

```txt
field-a,field-b
```

Use separate arguments:

```js
chain.hdel(
  'field-a',
  'field-b',
);
```

---

# **21. `hexists(field)`**

## **21.1 Signature**

```js
hexists(field)
```

## **21.2 Command**

```js
[
  'HEXISTS',
  chain.key,
  field,
]
```

The field is not locally validated.

## **21.3 Redis request and reply separation**

| Layer                     | Behavior                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HEXISTS', key, field]`                                                                               |
| Redis normally replies    | ⚠️ External Redis behavior: integer `1` when present and `0` when absent or when the key does not exist |
| Chain exposes             | Client/parser result unchanged                                                                          |

Redis documents integer `0` and `1` replies. ([Redis][9])

The chain does not convert the result to Boolean.

```js
const result = await chain.hexists('displayName');

const exists = result === 1;
```

A custom client could expose a different integer representation, so application normalization should account for the retained client contract where necessary.

---

# **22. `hincrBy(field, amount)`**

## **22.1 Signature**

```js
hincrBy(field, amount)
```

## **22.2 Validation**

The amount is converted with:

```js
Number(amount)
```

It is accepted only when:

```js
Number.isSafeInteger(n) && n > 0
```

| Input                                  | Result                                           |
| -------------------------------------- | ------------------------------------------------ |
| `5`                                    | Accepted as `5`                                  |
| `'5'`                                  | Accepted as `5`                                  |
| `true`                                 | Accepted as `1`                                  |
| `10n`                                  | Accepted when conversion is safely representable |
| `0`                                    | Rejected                                         |
| `-1`                                   | Rejected                                         |
| `1.5`                                  | Rejected                                         |
| `NaN`                                  | Rejected                                         |
| `Infinity`                             | Rejected                                         |
| Greater than `Number.MAX_SAFE_INTEGER` | Rejected                                         |
| Symbol                                 | Native numeric-coercion error                    |

## **22.3 Validation error**

An invalid converted amount throws synchronously:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_VALUE
option: HINCRBY
message: HINCRBY must be a positive integer.
detail: { value: originalInput }
```

The field itself is not locally validated.

## **22.4 Command**

```js
[
  'HINCRBY',
  chain.key,
  field,
  normalizedAmount,
]
```

## **22.5 Redis request and reply separation**

| Layer                     | Behavior                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HINCRBY', key, field, n]`                                                                              |
| Redis normally replies    | ⚠️ External Redis behavior: the field’s resulting integer value; an absent field is initialized from zero |
| Chain exposes             | Client/parser result unchanged                                                                            |

Redis returns an integer reply containing the resulting field value. ([Redis][10])

## **22.6 Validation-metrics nuance**

`hincrBy()` uses the module-level integer helper, which constructs `KeyMutationChainError` directly.

It does not call the chain’s `_error()` method.

Consequently, this local validation failure does not:

* Increment the chain’s `validationErrors`.
* Invoke `chain:validation-error`.
* Attach `command: 'HINCRBY'`; the error uses the `option` property instead.

This differs from `hincrByFloat()`.

---

# **23. `hincrByFloat(field, amount)`**

## **23.1 Signature**

```js
hincrByFloat(field, amount)
```

## **23.2 Conversion**

The method performs:

```js
const n = Number(amount);
```

It requires:

```js
Number.isFinite(n)
```

The command argument is then:

```js
String(n)
```

## **23.3 Accepted values**

| Input    | Command argument |
| -------- | ---------------- |
| `1.25`   | `'1.25'`         |
| `'1.25'` | `'1.25'`         |
| `-0.5`   | `'-0.5'`         |
| `0`      | `'0'`            |
| `true`   | `'1'`            |
| `false`  | `'0'`            |
| `null`   | `'0'`            |

Rejected results include:

```txt
NaN
Infinity
-Infinity
undefined
non-numeric strings
```

A Symbol or custom coercion hook can cause a native synchronous error before the finite-number check.

## **23.4 Validation error**

A non-finite numeric conversion throws synchronously:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_VALUE
command: HINCRBYFLOAT
message: hincrByFloat(field, amount) expects a finite number.
```

This error is created through `_error()`, so it can increment `validationErrors` and invoke the validation callback path.

## **23.5 Command**

```js
[
  'HINCRBYFLOAT',
  chain.key,
  field,
  String(n),
]
```

## **23.6 Redis request and reply separation**

| Layer                     | Behavior                                                               |
| ------------------------- | ---------------------------------------------------------------------- |
| RawNode Redis chain sends | `['HINCRBYFLOAT', key, field, String(n)]`                              |
| Redis normally replies    | ⚠️ External Redis behavior: the resulting field value as a bulk string |
| Chain exposes             | Client/parser result unchanged                                         |

Redis permits a negative increment to decrease the field and returns the resulting value as a bulk string. ([Redis][11])

With the current parser default, that bulk string is ordinarily a Buffer:

```js
const raw = await chain
  .hincrByFloat('score', -0.25);

const score = Buffer.isBuffer(raw)
  ? Number(raw.toString('utf8'))
  : Number(raw);
```

The chain does not perform this numeric parsing itself.

---

# **24. HINCRBY Versus HINCRBYFLOAT**

| Concern                            | `hincrBy()`                    | `hincrByFloat()`  |
| ---------------------------------- | ------------------------------ | ----------------- |
| Numeric conversion                 | `Number(amount)`               | `Number(amount)`  |
| Required result                    | Positive safe integer          | Any finite number |
| Accepts zero                       | No                             | Yes               |
| Accepts negative                   | No                             | Yes               |
| Accepts fractional                 | No                             | Yes               |
| Command argument                   | Number                         | String            |
| Redis reply category               | Integer                        | Bulk string       |
| Chain normalization                | None                           | None              |
| Invalid amount error path          | Direct `KeyMutationChainError` | Chain `_error()`  |
| Chain validation metric increments | No                             | Yes               |
| Field validation                   | None                           | None              |

---

# **25. Hash Input-Encoding Boundary**

The chain validates only selected structural rules. Most hash fields and values reach the client unchanged.

With the current canonical encoder defaults:

| Argument type                            | Current encoding behavior          |
| ---------------------------------------- | ---------------------------------- |
| String                                   | UTF-8 Buffer                       |
| Buffer                                   | Used directly                      |
| `Uint8Array` and other ArrayBuffer views | Buffer view over represented bytes |
| `ArrayBuffer`                            | Buffer over supplied memory        |
| Finite number                            | Decimal string bytes               |
| BigInt                                   | Exact decimal string bytes         |
| Boolean                                  | `true` or `false` bytes            |
| `null`                                   | `null` bytes                       |
| `undefined`                              | Encoder error                      |
| Arbitrary object                         | `String(value)` fallback           |
| Non-finite number                        | Encoder error                      |

The standard client invokes `encodeCommandParts(args)` and wraps encoder failures as `REDIS_COMMAND_ENCODE_FAILED` before command admission.

> **No hash JSON codec**
>
> `hset()` does not reuse `.json()`, `_serializer`, `.asJson()`, or `.data()`. Each field value is a raw command argument.

---

# **26. Return-Shape Matrix**

Under the current RawNode parser’s ordinary defaults:

```js
{
  returnBuffers: true,
  bigint: false,
}
```

the expected client-side shapes are:

| Method               | Redis reply category | Typical current parser shape     | Chain normalization   |
| -------------------- | -------------------- | -------------------------------- | --------------------- |
| `append()`           | Integer              | Number                           | None                  |
| `strlen()`           | Integer              | Number                           | None                  |
| `getRange()`         | Bulk string          | Buffer                           | None                  |
| `setRange()`         | Integer              | Number                           | None                  |
| `hset()`             | Integer              | Number                           | None                  |
| `hget()`             | Bulk string or null  | Buffer or `null`                 | None                  |
| `hgetall()` in RESP2 | Array                | Array of Buffers/values          | Null-prototype object |
| `hgetall()` in RESP3 | Map                  | `Map` by parser default          | Becomes empty object  |
| `hdel()`             | Integer              | Number                           | None                  |
| `hexists()`          | Integer `0`/`1`      | Number                           | None                  |
| `hincrBy()`          | Integer              | Number when safely representable | None                  |
| `hincrByFloat()`     | Bulk string          | Buffer                           | None                  |

The parser defaults are established in `src/redis/core/parser.js`. 

## **26.1 Large integer replies**

The parser’s default `bigint` option is `false`.

If an integer reply exceeds `Number.MAX_SAFE_INTEGER`, the parser does not silently return an imprecise Number. Its behavior depends on the configured `bigint` policy; with `bigint: true`, oversized RESP integers can be returned as BigInt.

This is adjacent parser behavior rather than `KeyMutationChain` normalization.

---

# **27. Pending Fluent State and Immediate Helpers**

Immediate string and hash helpers are orthogonal to pending fluent state.

```js
const chain = redis
  .chain('profile:42')
  .json({
    active: true,
  })
  .ex(60)
  .nx();

await chain.hset(
  'lastAction',
  'login',
);

console.log(chain.toCommand());
```

The pending command remains:

```js
[
  'SET',
  'profile:42',
  '{"active":true}',
  'EX',
  60,
  'NX',
]
```

## **27.1 State-interaction matrix**

| Pending state          |           Used by string/hash helper? | Cleared afterward? |
| ---------------------- | ------------------------------------: | -----------------: |
| Pending `SET` value    |                                    No |                 No |
| TTL                    |                                    No |                 No |
| `NX` / `XX`            |                                    No |                 No |
| Old-value `GET` flag   |                                    No |                 No |
| Counter operation      |                                    No |                 No |
| `ifNew()`              |                                    No |                 No |
| GET JSON parse mode    |                                    No |                 No |
| Metrics configuration  | Yes, for `_executeCommand()` tracking |                 No |
| Observer configuration |                    Yes, for callbacks |                 No |

`asJson()` has no effect on `hget()` or `hgetall()`.

---

# **28. Metrics and Callback Behavior**

Each successfully attempted helper that reaches `_executeCommand()` can affect the chain-local counters:

```txt
commands
successes
errors
```

## **28.1 Successful helper**

A successful `hget()` ordinarily adds:

```txt
commands  +1
successes +1
```

## **28.2 Rejected command**

A client, encoding, connection, or Redis rejection ordinarily adds:

```txt
commands +1
errors   +1
```

## **28.3 Preprocessing failures**

Errors thrown before `_executeCommand()` do not increment `commands`.

| Failure                                    | `validationErrors` incremented? |
| ------------------------------------------ | ------------------------------: |
| Map empty/null/undefined field in `hset()` |                              No |
| Odd flat array in `hset()`                 |                              No |
| Invalid `hset()` object input              |                              No |
| Invalid `hincrBy()` amount                 |                              No |
| Non-finite `hincrByFloat()` amount         |                             Yes |

The first four errors are constructed directly rather than through `_error()`.

## **28.4 Callback previews**

| Command                       | Hidden in callback preview    | Still visible                 |
| ----------------------------- | ----------------------------- | ----------------------------- |
| `APPEND`                      | Appended value                | Key                           |
| `SETRANGE`                    | Replacement value             | Key and offset                |
| `HSET`                        | Each hash value               | Key and field names           |
| Other helpers in this chapter | Nothing positionally redacted | Key, fields, offsets, amounts |

These callbacks are documented fully in Chapter 12.

---

# **29. Synchronous Throws Versus Promise Rejections**

| Method           | Possible synchronous failure                        | Promise rejection paths                                          |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| `append()`       | None generated by public method                     | Missing client, encoder, connection, command policy, Redis error |
| `strlen()`       | None generated by public method                     | Same delegated paths                                             |
| `getRange()`     | None generated by public method                     | Same delegated paths                                             |
| `setRange()`     | None generated by public method                     | Same delegated paths                                             |
| `hset()`         | Hash flattening or native object/iterator error     | Encoding, connection, Redis error                                |
| `hget()`         | None generated by public method                     | Delegated failure                                                |
| `hgetall()`      | No public preprocessing before async call           | Delegated failure or native normalization failure in async flow  |
| `hdel()`         | None generated by public method                     | Delegated failure                                                |
| `hexists()`      | None generated by public method                     | Delegated failure                                                |
| `hincrBy()`      | Invalid integer conversion or native coercion error | Delegated execution failure                                      |
| `hincrByFloat()` | Non-finite conversion or native coercion error      | Delegated execution failure                                      |

`_executeCommand()` is async. Its internal client assertion therefore becomes a rejected Promise for helpers that have already entered that method.

---

# **30. Error Inventory for This Surface**

| Code / error                        | Trigger                                           | Failure form                          | Redis side effect before failure | Notes                                  |
| ----------------------------------- | ------------------------------------------------- | ------------------------------------- | -------------------------------- | -------------------------------------- |
| `CHAIN_INVALID_VALUE`               | Map field is `undefined`, `null`, or `''`         | Synchronous throw                     | None                             | Directly constructed error             |
| `CHAIN_INVALID_VALUE`               | HSET flat array has odd length                    | Synchronous throw                     | None                             | Directly constructed error             |
| `CHAIN_INVALID_VALUE`               | HSET object mode receives unsupported/falsy input | Synchronous throw                     | None                             | `null` reaches this path               |
| `CHAIN_INVALID_VALUE`               | `hincrBy()` amount is not a positive safe integer | Synchronous throw                     | None                             | Uses `option: HINCRBY`                 |
| `CHAIN_INVALID_VALUE`               | `hincrByFloat()` amount is non-finite             | Synchronous throw                     | None                             | Uses `command: HINCRBYFLOAT`           |
| Native coercion error               | `Number()` conversion throws                      | Synchronous original error            | None                             | Not wrapped                            |
| Native object/iterator error        | `Object.entries()` or Map iteration throws        | Synchronous original error            | None                             | Not wrapped                            |
| `CHAIN_CLIENT_MISSING_SEND_COMMAND` | Client lacks `sendCommand()`                      | Promise rejection                     | None                             | Created inside async executor          |
| `REDIS_COMMAND_ENCODE_FAILED`       | Standard client encoder rejects an argument       | Promise rejection                     | Command not admitted             | Retains encoder error as `cause`       |
| `REDIS_COMMAND_DENIED`              | Client command policy rejects command             | Promise rejection                     | Command not admitted             | Adjacent client behavior               |
| Redis wrong-type error              | Key contains an incompatible Redis type           | Promise rejection                     | Redis controls command outcome   | Message can vary                       |
| Redis numeric error                 | Hash field cannot be parsed for increment         | Promise rejection                     | Redis controls command outcome   | Applies to increment helpers           |
| Redis arity error                   | Empty HSET/HDEL argument list reaches Redis       | Promise rejection                     | No valid mutation expected       | Exact message is external              |
| Connection or timeout error         | Client cannot complete command                    | Promise rejection                     | Delivery can be ambiguous        | Exact delivery state belongs to client |
| RESP3 HGETALL map                   | `hgetall()` receives non-array map                | Successful resolution to empty object | Read already succeeded           | Data-shape loss, not an error          |

The chain rethrows delegated client and Redis errors rather than wrapping them as `KeyMutationChainError`.

---

# **31. Source-Valid Examples**

## **31.1 String append, length, and range read**

Prerequisite: a reachable Redis server at `127.0.0.1:6379`.

```js
import {
  Buffer,
} from 'node:buffer';

import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

await redis.connectAsync();

try {
  const chain = redis.chain('audit:42');

  await chain.del();

  const firstLength = await chain.append(
    Buffer.from('created'),
  );

  const finalLength = await chain.append(
    Buffer.from(':verified'),
  );

  const storedLength = await chain.strlen();
  const tailRaw = await chain.getRange(-8, -1);

  const tail = Buffer.isBuffer(tailRaw)
    ? tailRaw.toString('utf8')
    : tailRaw;

  console.log({
    firstLength,
    finalLength,
    storedLength,
    tail,
  });
} finally {
  await redis.close();
}
```

Commands:

```js
['DEL', 'audit:42']
['APPEND', 'audit:42', Buffer.from('created')]
['APPEND', 'audit:42', Buffer.from(':verified')]
['STRLEN', 'audit:42']
['GETRANGE', 'audit:42', -8, -1]
```

The range result is not decoded by the chain.

---

## **31.2 Binary range replacement**

```js
import {
  Buffer,
} from 'node:buffer';

const chain = redis.chain('binary:record:42');

await chain
  .buffer(Buffer.from([
    0x01,
    0x02,
    0x03,
    0x04,
  ]))
  .save();

const resultingLength = await chain.setRange(
  1,
  Buffer.from([
    0xaa,
    0xbb,
  ]),
);

const raw = await chain.getRange(0, -1);

console.log({
  resultingLength,
  bytes: Buffer.isBuffer(raw)
    ? [...raw]
    : raw,
});
```

The immediate `setRange()` does not consume or clear the pending Buffer used by the earlier `save()`.

---

## **31.3 Hash pair mode**

```js
const profile = redis.chain('profile:42');

const added = await profile.hset(
  'displayName',
  'Ada',
);

const rawName = await profile.hget(
  'displayName',
);

const displayName = Buffer.isBuffer(rawName)
  ? rawName.toString('utf8')
  : rawName;

console.log({
  added,
  displayName,
});
```

Commands:

```js
['HSET', 'profile:42', 'displayName', 'Ada']
['HGET', 'profile:42', 'displayName']
```

---

## **31.4 Hash object, Map, and flat-array forms**

```js
const profile = redis.chain('profile:42');

await profile.hset({
  status: 'active',
  region: 'west',
});

await profile.hset(new Map([
  ['role', 'member'],
  ['tier', 'standard'],
]));

await profile.hset([
  'language', 'en',
  'timezone', 'UTC',
]);
```

Commands:

```js
[
  'HSET',
  'profile:42',
  'status',
  'active',
  'region',
  'west',
]
```

```js
[
  'HSET',
  'profile:42',
  'role',
  'member',
  'tier',
  'standard',
]
```

```js
[
  'HSET',
  'profile:42',
  'language',
  'en',
  'timezone',
  'UTC',
]
```

---

## **31.5 Reading all hash fields safely**

For RESP2-shaped array replies:

```js
const rawProfile = await redis
  .chain('profile:42')
  .hgetall();

const profile = Object.create(null);

for (
  const [field, rawValue]
  of Object.entries(rawProfile)
) {
  profile[field] = Buffer.isBuffer(rawValue)
    ? rawValue.toString('utf8')
    : rawValue;
}

console.log(profile);
```

The returned `rawProfile` already has a null prototype. The second object is used here to make the value-decoding step explicit.

For a RESP3 client, use a raw command or verify the parser result shape before relying on `KeyMutationChain#hgetall()`.

---

## **31.6 Integer and floating-point hash counters**

```js
const metrics = redis.chain(
  'metrics:profile:42',
);

const visits = await metrics.hincrBy(
  'visits',
  1,
);

const rawScore = await metrics.hincrByFloat(
  'score',
  0.25,
);

const score = Buffer.isBuffer(rawScore)
  ? Number(rawScore.toString('utf8'))
  : Number(rawScore);

console.log({
  visits,
  score,
});
```

Commands:

```js
[
  'HINCRBY',
  'metrics:profile:42',
  'visits',
  1,
]
```

```js
[
  'HINCRBYFLOAT',
  'metrics:profile:42',
  'score',
  '0.25',
]
```

---

## **31.7 Explicit JSON values inside a hash**

```js
const settings = {
  theme: 'dark',
  compact: true,
};

await redis
  .chain('profile:42')
  .hset(
    'settings',
    JSON.stringify(settings),
  );

const raw = await redis
  .chain('profile:42')
  .hget('settings');

const text = Buffer.isBuffer(raw)
  ? raw.toString('utf8')
  : raw;

const parsed =
  text == null
    ? null
    : JSON.parse(text);

console.log(parsed);
```

`hset()` and `hget()` do not provide automatic JSON conversion.

---

# **32. Atomicity and Concurrency**

Each helper in this chapter submits one Redis command.

| Helper           | Chain command count |
| ---------------- | ------------------: |
| `append()`       |                   1 |
| `strlen()`       |                   1 |
| `getRange()`     |                   1 |
| `setRange()`     |                   1 |
| `hset()`         |                   1 |
| `hget()`         |                   1 |
| `hgetall()`      |                   1 |
| `hdel()`         |                   1 |
| `hexists()`      |                   1 |
| `hincrBy()`      |                   1 |
| `hincrByFloat()` |                   1 |

A multi-field `hset()` remains one command.

The chain does not wrap separate calls in:

* `MULTI`/`EXEC`.
* A pipeline.
* A Lua script.
* A lock.
* A compare-and-set sequence.

Another client can modify the same key between any two helper calls.

Any atomicity of one Redis command is **⚠️ external Redis behavior**.

---

# **33. Performance Characteristics**

## **33.1 String helpers**

Each string helper allocates a small JavaScript command array and delegates execution.

`getRange()` additionally returns data proportional to the selected range.

`setRange()` can cause substantial server-side allocation when an offset creates a large zero-filled gap. Redis documents this as a potentially blocking server operation for extreme offsets. ([Redis][4])

## **33.2 HSET flattening**

| Input form | Local work                                                   |
| ---------- | ------------------------------------------------------------ |
| Pair       | Two-element field/value array                                |
| Map        | One iteration over Map entries and one flat-array allocation |
| Flat array | One shallow `slice()`                                        |
| Object     | `Object.entries()` plus one flat-array construction          |

For `N` field/value pairs, flattening is linear in `N`.

## **33.3 HGETALL normalization**

`hgetall()`:

1. Awaits the complete server reply.
2. Allocates one null-prototype object.
3. Iterates the array two entries at a time.
4. Decodes each field name.
5. Retains each value reference.

Its local time and output allocation are linear in the number of returned field/value pairs.

Redis itself documents HGETALL as proportional to hash size. ([Redis][7])

## **33.4 Observability overhead**

When chain metrics or observability are enabled, `_executeCommand()` additionally performs:

* Counter updates.
* `Date.now()` timing.
* Slot calculation for callback payloads.
* Command-preview array copying and positional redaction.
* Observer and client-listener lookup/invocation.

## **33.5 Benchmark boundary**

> No benchmark result is established by this module. Measure chain construction, command compilation, JSON serialization, command latency, allocation rate, and event-loop delay in the deployment environment.

---

# **34. Security and Operational Safety**

## **34.1 Raw argument forwarding**

String values, hash fields, and hash values are forwarded to the client unless a method explicitly performs numeric conversion or hash flattening.

The chain does not apply:

* Schema validation.
* JSON sanitization.
* Secret detection.
* Tenant validation.
* Field-name allowlists.
* Payload-size limits of its own.

## **34.2 Redaction is incomplete by design**

Execution callback redaction hides:

* APPEND values.
* SETRANGE values.
* HSET values.

It does not hide:

* Redis keys.
* HSET field names.
* Range offsets.
* HINCRBY amounts.
* HINCRBYFLOAT amounts.
* Returned values.
* Errors from Redis.

Field names can therefore expose application structure or identifiers.

## **34.3 Object coercion**

Supplying arbitrary objects as raw string or hash values can invoke:

```js
String(value)
```

inside the current encoder fallback.

Custom:

* `toString()`
* `valueOf()`
* `Symbol.toPrimitive`
* Proxy traps

can execute application-controlled JavaScript during encoding.

## **34.4 Hash JSON values**

A hash value containing JSON remains untrusted application data when read.

`hget()` and `hgetall()` do not parse or validate it.

Callers are responsible for:

* UTF-8 decoding.
* `JSON.parse()`.
* Schema validation.
* Handling malformed payloads.

## **34.5 Null-prototype output**

`hgetall()` uses `Object.create(null)`, so returned field names do not inherit members such as:

```txt
constructor
toString
hasOwnProperty
```

This is a structural property of the returned object, not a complete security boundary. Field names and values remain untrusted data.

## **34.6 Large hashes and ranges**

A large HGETALL reply can allocate substantial memory in:

* Redis.
* The network/parser.
* The raw reply array.
* The normalized JavaScript object.

A large SETRANGE offset can require substantial server allocation. Apply application-level size and key-shape policies before invoking these helpers.

---

# **35. Confirmed Limitations**

| Limitation                                                    | Consequence                                                          |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| String/hash helpers execute immediately                       | They cannot be assembled with fluent `SET` state before execution    |
| `toCommand()` does not represent them                         | Inspection APIs show pending SET/counter state instead               |
| Immediate methods do not reset the chain                      | Existing fluent state remains active                                 |
| Most arguments receive no chain validation                    | Encoder and Redis errors occur later                                 |
| No helper-level JSON codec exists                             | Objects are not automatically serialized or parsed                   |
| `append()` accepts raw objects                                | Current encoder fallback can store `[object Object]`                 |
| Range offsets are not locally validated                       | Invalid offsets are delegated                                        |
| HSET object-mode detection is broad                           | Typed arrays and other objects can be flattened unexpectedly         |
| Map field validation is stricter than object/array validation | Input forms have asymmetric validation                               |
| Empty object, Map, or array is accepted locally               | Redis can reject the resulting `HSET key` command                    |
| Omitted pair-mode HSET value becomes `undefined`              | Current standard encoder rejects it                                  |
| `hdel()` permits zero fields locally                          | Redis arity validation is deferred                                   |
| `hdel()` does not flatten arrays                              | An array is one raw argument                                         |
| `hexists()` does not return Boolean                           | Client integer result is passed through                              |
| `hincrBy()` accepts only positive safe integers               | Zero, negatives, fractions, and unsafe integers are rejected locally |
| `hincrByFloat()` stores JavaScript’s numeric string           | No custom decimal formatter exists                                   |
| `hget()` ignores `asJson()`                                   | JSON parsing must be explicit                                        |
| `hgetall()` converts field names to UTF-8 strings             | Exact binary field identity is lost                                  |
| `hgetall()` preserves raw values                              | Buffer-to-string and JSON conversion are caller responsibilities     |
| `hgetall()` recognizes arrays only                            | RESP3 maps become an empty object                                    |
| Non-array HGETALL results do not cause an error               | Data-shape mismatch can be silent                                    |
| Chain callbacks do not redact keys or field names             | Diagnostics can expose key structure                                 |
| No helper batches multiple calls                              | Separate calls allow interleaving by other clients                   |

---

# **36. Chapter Invariants**

| Invariant                                                   | Confirmed behavior |
| ----------------------------------------------------------- | ------------------ |
| String helpers return the chain                             | No                 |
| Hash helpers return the chain                               | No                 |
| Helpers require `save()`                                    | No                 |
| Helpers require `exec()`                                    | No                 |
| Helpers execute through `_executeCommand()`                 | Yes                |
| Helpers clear pending fluent state                          | No                 |
| `append()` serializes objects as JSON                       | No                 |
| `strlen()` reads a pending local value                      | No                 |
| `getRange()` validates integer offsets locally              | No                 |
| `getRange()` decodes the reply as text                      | No                 |
| `setRange()` validates its offset locally                   | No                 |
| `setRange()` applies pending TTL state                      | No                 |
| HSET supports pair mode                                     | Yes                |
| HSET supports Map flattening                                | Yes                |
| HSET supports even-length flat arrays                       | Yes                |
| HSET requires a plain object in object mode                 | No                 |
| HSET validates every field in every input form              | No                 |
| HSET serializes nested values                               | No                 |
| HGET parses JSON when `asJson()` was called                 | No                 |
| HGETALL returns an ordinary-prototype object                | No                 |
| HGETALL preserves Buffer field names                        | No                 |
| HGETALL preserves values without conversion                 | Yes                |
| HGETALL handles RESP3 Map replies                           | No                 |
| HDEL flattens a supplied field array                        | No                 |
| HEXISTS returns a Boolean                                   | No                 |
| HINCRBY accepts zero                                        | No                 |
| HINCRBY accepts a negative amount                           | No                 |
| HINCRBYFLOAT accepts a negative amount                      | Yes                |
| HINCRBYFLOAT returns a parsed Number                        | No                 |
| HSET/APPEND/SETRANGE values are redacted in chain callbacks | Yes                |
| Redis keys and hash field names are redacted                | No                 |
| Client and Redis errors are wrapped as chain errors         | No                 |
| A successful helper automatically resets metrics            | No                 |
| A chain-specific cleanup call is required                   | No                 |

Reply: “Begin Chapter 10” to continue.

[1]: https://redis.io/docs/latest/commands/append/ "APPEND | Docs"
[2]: https://redis.io/docs/latest/commands/strlen/ "STRLEN | Docs"
[3]: https://redis.io/docs/latest/commands/getrange/ "GETRANGE | Docs"
[4]: https://redis.io/docs/latest/commands/setrange/ "SETRANGE | Docs"
[5]: https://redis.io/docs/latest/commands/hset/ "HSET | Docs"
[6]: https://redis.io/docs/latest/commands/hget/ "HGET | Docs"
[7]: https://redis.io/docs/latest/commands/hgetall/ "HGETALL | Docs"
[8]: https://redis.io/docs/latest/commands/hdel/ "HDEL | Docs"
[9]: https://redis.io/docs/latest/commands/hexists/ "HEXISTS | Docs"
[10]: https://redis.io/docs/latest/commands/hincrby/ "HINCRBY | Docs"
[11]: https://redis.io/docs/latest/commands/hincrbyfloat/ "HINCRBYFLOAT | Docs"
