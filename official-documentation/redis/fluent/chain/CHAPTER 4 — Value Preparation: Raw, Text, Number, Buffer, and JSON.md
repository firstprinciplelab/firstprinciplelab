# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 4 — Value Preparation: Raw, Text, Number, Buffer, and JSON**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Chapter Scope**

This chapter documents how `KeyMutationChain` prepares a pending `SET` value through:

```js
data(val)
value(val)
set(val)
json(val)
asJson()
buffer(val)
text(val)
number(val)
```

It covers:

* Exact conversion timing.
* Raw reference retention.
* Null and undefined handling.
* JSON serialization failures.
* Binary input acceptance and memory sharing.
* Numeric coercion rules.
* The difference between write serialization and later `GET` parsing.
* How prepared values reach the current RawNode Redis encoder.
* Synchronous builder errors versus later command-encoding rejections.

These methods prepare mutable chain state. None of them contacts Redis.

---

# **2. Core Rule: Value Builders Prepare One Pending Argument**

Every write-oriented value builder ultimately assigns two internal fields:

```txt
pending value
preparation-mode marker
```

Conceptually:

```txt
application value
      │
      ├── data()   ──► unchanged
      ├── text()   ──► String(value)
      ├── number() ──► Number(value), finite check, String(number)
      ├── buffer() ──► Buffer or Buffer view
      └── json()   ──► JSON.stringify(value)
                         │
                         ▼
                 pending chain value
                         │
                         ▼
             ['SET', key, preparedValue]
                         │
                         ▼
               client.sendCommand(args)
```

Only one pending value exists. Calling another value builder replaces the previously prepared value.

```js
const chain = redis
  .chain('example')
  .text('first')
  .number(42);

console.log(chain.toCommand());
// ['SET', 'example', '42']
```

The earlier string `"first"` is no longer part of the pending command.

---

# **3. Public Value-Preparation API**

| Method        | Classification    | Immediate preparation                                      | Stored value                      | Returns    |
| ------------- | ----------------- | ---------------------------------------------------------- | --------------------------------- | ---------- |
| `data(val)`   | Chain builder     | None                                                       | `val` unchanged                   | Same chain |
| `value(val)`  | Alias             | Calls `data(val)`                                          | `val` unchanged                   | Same chain |
| `set(val)`    | Alias             | Calls `data(val)`                                          | `val` unchanged                   | Same chain |
| `json(val)`   | Chain builder     | `JSON.stringify(val)`                                      | JSON string                       | Same chain |
| `asJson()`    | Read-mode builder | No value conversion                                        | Does not change the pending value | Same chain |
| `buffer(val)` | Chain builder     | Converts accepted binary inputs to a Buffer representation | Buffer                            | Same chain |
| `text(val)`   | Chain builder     | `String(val)`                                              | String                            | Same chain |
| `number(val)` | Chain builder     | `Number(val)`, finite check, then `String(n)`              | String                            | Same chain |

All methods are synchronous.

They can therefore be used in fluent expressions:

```js
const chain = redis
  .chain('profile:42')
  .json({ active: true })
  .asJson();
```

No Promise is created until an execution method such as `save()` or `get()` is called.

---

# **4. Shared Assignment Boundary**

The write builders eventually use an internal assignment helper equivalent to:

```js
_setValue(value, serializer)
```

That helper applies two option-controlled checks:

1. Reject `undefined` unless `allowUndefined === true`.
2. Reject `null` when `allowNull === false`.

After validation, it stores the supplied value and preparation-mode marker.

> **Important ordering rule**
>
> The null and undefined checks run **after each method’s own conversion**. As a result, the options affect `data()` directly, but often do not affect `text()`, `number()`, or `json()` because those methods convert the original input first.

For example:

```js
redis
  .chain('example', { allowNull: false })
  .text(null);
```

This succeeds because `text()` first converts `null` into the non-null string:

```txt
"null"
```

The assignment helper never receives JavaScript `null`.

---

# **5. Raw Values: `data()`, `value()`, and `set()`**

## **5.1 Signatures**

```js
data(val)
value(val)
set(val)
```

`value()` and `set()` are direct aliases for `data()`.

```js
value(val) {
  return this.data(val);
}

set(val) {
  return this.data(val);
}
```

## **5.2 Behavior**

`data()` performs no chain-level serialization or coercion.

```js
const payload = {
  active: true,
};

const chain = redis
  .chain('profile:42')
  .data(payload);

console.log(chain.toCommand()[2] === payload);
// true
```

The exact supplied value is retained as pending chain state.

| Concern              | `data()` behavior              |
| -------------------- | ------------------------------ |
| String conversion    | None                           |
| JSON serialization   | None                           |
| Numeric validation   | None                           |
| Binary conversion    | None                           |
| Object cloning       | None                           |
| Null validation      | Controlled by `allowNull`      |
| Undefined validation | Controlled by `allowUndefined` |
| Redis I/O            | None                           |
| Return               | Same chain                     |

## **5.3 Raw references remain live**

Objects, arrays, Buffers, typed arrays, and ArrayBuffers are retained by reference.

```js
const payload = {
  status: 'pending',
};

const chain = redis
  .chain('job:42')
  .data(payload);

payload.status = 'ready';

console.log(chain.toCommand()[2].status);
// 'ready'
```

The chain does not snapshot the object when `data()` is called.

This also means the chain keeps the supplied object reachable until:

* Another value replaces it.
* `reset()` clears it.
* The chain itself becomes unreachable.

## **5.4 Raw objects are not JSON**

This does **not** serialize the object:

```js
redis
  .chain('profile:42')
  .data({ active: true });
```

The pending command contains the object itself:

```js
[
  'SET',
  'profile:42',
  { active: true },
]
```

When used with the current standard `RawNodeRedis` client, the encoder’s permissive fallback later applies `String(value)` to unsupported object values. A plain object therefore commonly becomes:

```txt
[object Object]
```

Use `json()` when JSON storage is intended:

```js
redis
  .chain('profile:42')
  .json({ active: true });
```

## **5.5 Raw numeric validation is delegated**

`data()` does not require finite numbers:

```js
const chain = redis
  .chain('example')
  .data(Infinity);
```

The chain accepts this state. The current encoder later rejects non-finite numeric command arguments, causing execution to reject rather than the builder to throw.

Use `number()` when finite-number validation should occur immediately.

## **5.6 Raw binary inputs**

`data()` can retain binary values without using `buffer()`:

```js
const bytes = new Uint8Array([1, 2, 3]);

const chain = redis
  .chain('binary:key')
  .data(bytes);
```

At the chain layer, no type conversion occurs.

The current canonical encoder accepts:

* `Buffer`
* `ArrayBuffer`
* Any `ArrayBuffer` view, including `Uint8Array`, `DataView`, and other typed-array views

This is broader than `buffer()`, whose local validation accepts only `Buffer`, `Uint8Array`, and `ArrayBuffer`.

---

# **6. Text Preparation: `text()`**

## **6.1 Signature**

```js
text(val)
```

## **6.2 Exact conversion**

`text()` evaluates:

```js
String(val)
```

immediately, then stores the resulting string.

```js
const chain = redis
  .chain('example')
  .text(42);

console.log(chain.toCommand());
// ['SET', 'example', '42']
```

The conversion occurs when `text()` is called, not when `save()` is called.

## **6.3 Common conversions**

| Input       | Stored string                                     |
| ----------- | ------------------------------------------------- |
| `'hello'`   | `'hello'`                                         |
| `42`        | `'42'`                                            |
| `true`      | `'true'`                                          |
| `false`     | `'false'`                                         |
| `null`      | `'null'`                                          |
| `undefined` | `'undefined'`                                     |
| `10n`       | `'10'`                                            |
| `{}`        | `'[object Object]'` by ordinary object conversion |
| `[1, 2, 3]` | `'1,2,3'`                                         |
| `-0`        | `'0'`                                             |

Object conversion can differ when the object implements:

* `toString()`
* `valueOf()`
* `Symbol.toPrimitive`

## **6.4 Interaction with null and undefined options**

Because conversion occurs first:

```js
String(null)      // 'null'
String(undefined) // 'undefined'
```

these calls succeed even under strict chain options:

```js
redis
  .chain('example', {
    allowNull: false,
    allowUndefined: false,
  })
  .text(null)
  .toCommand();
```

The pending value is the string `"null"`, not JavaScript `null`.

## **6.5 Conversion failures**

`text()` has no `try`/`catch` around `String(val)`.

If custom coercion throws, the original error escapes synchronously:

```js
const value = {
  toString() {
    throw new Error('conversion failed');
  },
};

redis
  .chain('example')
  .text(value);
// Throws the original Error synchronously.
```

This failure is not converted into `KeyMutationChainError`, and it does not pass through the chain’s validation-error helper.

## **6.6 Storage and encoding**

The prepared value is a JavaScript string. With the current standard encoder, it is encoded using UTF-8 before being written as a Redis command argument.

---

# **7. Numeric Preparation: `number()`**

## **7.1 Signature**

```js
number(val)
```

## **7.2 Conversion algorithm**

`number()` performs:

```txt
Number(val)
    │
    ├── finite ──► String(n) ──► store
    └── non-finite ──► CHAIN_INVALID_VALUE
```

Equivalent behavior:

```js
const n = Number(val);

if (!Number.isFinite(n)) {
  // CHAIN_INVALID_VALUE
}

store(String(n));
```

## **7.3 Accepted values**

The method accepts any input whose JavaScript numeric conversion produces a finite number.

| Input    | Numeric conversion | Stored string |
| -------- | -----------------: | ------------- |
| `42`     |               `42` | `'42'`        |
| `'42'`   |               `42` | `'42'`        |
| `'42.5'` |             `42.5` | `'42.5'`      |
| `-5`     |               `-5` | `'-5'`        |
| `0`      |                `0` | `'0'`         |
| `-0`     |               `-0` | `'0'`         |
| `true`   |                `1` | `'1'`         |
| `false`  |                `0` | `'0'`         |
| `null`   |                `0` | `'0'`         |
| `''`     |                `0` | `'0'`         |
| `'   '`  |                `0` | `'0'`         |
| `'0x10'` |               `16` | `'16'`        |

`number()` does not require:

* A positive number.
* An integer.
* A safe integer.
* A non-zero number.

Those stricter requirements apply to selected TTL and counter builders, not to `number()`.

## **7.4 Rejected numeric results**

The method rejects:

```txt
NaN
Infinity
-Infinity
```

Examples:

```js
redis.chain('example').number(undefined);
// CHAIN_INVALID_VALUE

redis.chain('example').number('not-a-number');
// CHAIN_INVALID_VALUE

redis.chain('example').number(Infinity);
// CHAIN_INVALID_VALUE
```

The exact message is:

```txt
number(value) expects a finite number.
```

## **7.5 JavaScript representation is retained**

After validation, the chain stores:

```js
String(n)
```

JavaScript may use exponent notation for sufficiently large or small numbers:

```js
redis
  .chain('example')
  .number(1e21)
  .toCommand();

// ['SET', 'example', '1e+21']
```

The method does not implement a custom decimal formatter.

## **7.6 BigInt conversion can lose precision**

`Number(bigint)` is allowed by JavaScript, but values outside the safely representable number range can lose precision before being converted to a string.

```js
const value = 9007199254740993n;

Number(value);
// 9007199254740992
```

For exact large integer text, use:

```js
chain.text(value);
```

or prepare the exact string explicitly:

```js
chain.data(value.toString());
```

## **7.7 Conversion failures before finite validation**

Some inputs can make `Number(val)` throw rather than return `NaN`. A `Symbol` is one example.

```js
redis
  .chain('example')
  .number(Symbol('amount'));
```

That native `TypeError` escapes synchronously. It is not wrapped as `CHAIN_INVALID_VALUE` because the exception occurs before the finite-number check.

## **7.8 Redis type boundary**

The prepared numeric value is stored as a string. Redis receives bytes representing that string; the chain does not create a distinct Redis numeric type.

Whether later Redis numeric commands accept the stored representation is ⚠️ **external Redis behavior**.

---

# **8. Binary Preparation: `buffer()`**

## **8.1 Signature**

```js
buffer(val)
```

## **8.2 Accepted input types**

The local type check accepts exactly:

```txt
Buffer
Uint8Array
ArrayBuffer
```

| Input         | Accepted? | Prepared value                  |
| ------------- | --------: | ------------------------------- |
| `Buffer`      |       Yes | Same Buffer object              |
| `Uint8Array`  |       Yes | Buffer over the same byte range |
| `ArrayBuffer` |       Yes | Buffer over the ArrayBuffer     |
| `DataView`    |        No | `CHAIN_INVALID_VALUE`           |
| `Uint16Array` |        No | `CHAIN_INVALID_VALUE`           |
| `Int32Array`  |        No | `CHAIN_INVALID_VALUE`           |
| Plain array   |        No | `CHAIN_INVALID_VALUE`           |
| String        |        No | `CHAIN_INVALID_VALUE`           |
| `null`        |        No | `CHAIN_INVALID_VALUE`           |
| `undefined`   |        No | `CHAIN_INVALID_VALUE`           |

The exact chain error message for an unsupported input is:

```txt
buffer(value) expects Buffer, Uint8Array, or ArrayBuffer.
```

## **8.3 Existing Buffer inputs are retained**

```js
const source = Buffer.from([1, 2, 3]);

const chain = redis
  .chain('binary:key')
  .buffer(source);

console.log(chain.toCommand()[2] === source);
// true
```

No chain-level Buffer copy is made.

Mutating the Buffer before compilation or execution changes the bytes visible through the chain:

```js
source[0] = 9;

console.log(chain.toCommand()[2][0]);
// 9
```

## **8.4 ArrayBuffer conversion**

For an `ArrayBuffer`, the implementation uses:

```js
Buffer.from(arrayBuffer)
```

This creates a Buffer over the supplied ArrayBuffer.

```js
const source = new ArrayBuffer(3);
const bytes = new Uint8Array(source);
bytes.set([1, 2, 3]);

const chain = redis
  .chain('binary:key')
  .buffer(source);
```

Under Node’s Buffer semantics, the resulting Buffer shares the supplied memory. Mutations made through either view can remain visible to the other.

## **8.5 Uint8Array conversion**

For `Uint8Array`, the implementation uses its backing buffer, offset, and length:

```js
Buffer.from(
  val.buffer,
  val.byteOffset,
  val.byteLength,
)
```

Only the Uint8Array’s represented region is included.

```js
const backing = new Uint8Array([10, 20, 30, 40]);
const view = backing.subarray(1, 3);

const chain = redis
  .chain('binary:key')
  .buffer(view);

console.log([...chain.toCommand()[2]]);
// [20, 30]
```

The resulting Buffer is a view over the same memory region.

## **8.6 Creating a stable binary snapshot**

When later mutations must not affect the pending value, copy the bytes before supplying them:

```js
const source = new Uint8Array([1, 2, 3]);

const chain = redis
  .chain('binary:key')
  .buffer(Buffer.from(source));
```

The one-argument `Buffer.from(source)` call creates a separate Buffer containing the current bytes.

## **8.7 Null and undefined options do not broaden `buffer()`**

These options do not make `buffer(null)` or `buffer(undefined)` valid:

```js
redis
  .chain('binary:key', {
    allowNull: true,
    allowUndefined: true,
  })
  .buffer(undefined);
// CHAIN_INVALID_VALUE
```

The method-specific binary type check runs before the shared null/undefined assignment checks.

## **8.8 Conversion failures**

Errors raised by `Buffer.from()` itself are not caught or wrapped by `buffer()`.

Such failures escape synchronously as the original Node error.

## **8.9 Encoder integration**

The current canonical encoder recognizes the prepared Buffer directly and uses it as the command’s payload chunk.

This avoids an additional chain-level string conversion or Buffer construction for an existing Buffer, but it is not an end-to-end “zero-copy” guarantee. The socket, operating system, Redis server, and application lifecycle remain outside this module’s ownership.

---

# **9. JSON Preparation: `json()`**

## **9.1 Signature**

```js
json(val)
```

## **9.2 Exact algorithm**

`json()` immediately calls:

```js
JSON.stringify(val)
```

If the result is a string, that string becomes the pending value.

```js
const chain = redis
  .chain('profile:42')
  .json({
    active: true,
    roles: ['reader'],
  });

console.log(chain.toCommand());
// [
//   'SET',
//   'profile:42',
//   '{"active":true,"roles":["reader"]}',
// ]
```

Serialization occurs synchronously when `json()` is called.

## **9.3 Top-level `undefined`-like results are rejected**

`JSON.stringify()` returns `undefined` for some top-level values, including:

* `undefined`
* Functions
* Symbols
* Objects whose `toJSON()` returns `undefined`

The chain detects that result and treats it as serialization failure.

```js
redis
  .chain('example')
  .json(undefined);
// CHAIN_JSON_STRINGIFY_FAILED
```

The generated chain error retains a `TypeError` cause whose message is:

```txt
JSON.stringify returned undefined
```

This behavior is independent of `allowUndefined`.

```js
redis
  .chain('example', {
    allowUndefined: true,
  })
  .json(undefined);
// Still CHAIN_JSON_STRINGIFY_FAILED
```

## **9.4 Other serialization failures**

Failures from `JSON.stringify()` are wrapped as:

```txt
code: CHAIN_JSON_STRINGIFY_FAILED
message: JSON serialization failed.
command: SET
cause: original serialization error
```

Common causes include:

* Circular object graphs.
* Top-level or nested BigInt values without custom serialization.
* A user-defined `toJSON()` method that throws.
* A property getter that throws while serialization reads it.

Example:

```js
const value = {};
value.self = value;

redis
  .chain('example')
  .json(value);
// CHAIN_JSON_STRINGIFY_FAILED
```

## **9.5 Selected JSON conversions**

| Input                       | Prepared JSON string                                          |
| --------------------------- | ------------------------------------------------------------- |
| `{ active: true }`          | `'{"active":true}'`                                           |
| `[1, 2, 3]`                 | `'[1,2,3]'`                                                   |
| `'hello'`                   | `'"hello"'`                                                   |
| `42`                        | `'42'`                                                        |
| `true`                      | `'true'`                                                      |
| `null`                      | `'null'`                                                      |
| `NaN`                       | `'null'`                                                      |
| `Infinity`                  | `'null'`                                                      |
| `undefined`                 | Error                                                         |
| Function as top-level input | Error                                                         |
| Symbol as top-level input   | Error                                                         |
| BigInt                      | Error unless transformed by application-defined serialization |
| Circular object             | Error                                                         |

A JSON string input is quoted and escaped as JSON. It is not stored as its unquoted original text:

```js
redis
  .chain('example')
  .json('hello')
  .toCommand();

// ['SET', 'example', '"hello"']
```

Use `text('hello')` or `data('hello')` to store the five unquoted bytes for `hello`.

## **9.6 `json()` does not enable JSON reading**

`json()` changes the pending write value and the internal write-preparation marker. It does not set the later `GET` parsing mode.

```js
const chain = redis
  .chain('profile:42')
  .json({ active: true });

await chain.save();

const raw = await chain.get();
// No JSON.parse() is requested solely because json() was used.
```

Enable parsing explicitly:

```js
const chain = redis
  .chain('profile:42')
  .json({ active: true })
  .asJson();
```

Alternatively, construct the chain with:

```js
{
  parseJson: true
}
```

or:

```js
{
  json: true
}
```

The `json: true` constructor option contributes to the initial GET parsing mode, but it still does not make `data(value)` serialize automatically.

## **9.7 JSON hooks run synchronously**

`JSON.stringify()` can invoke application code through:

* `toJSON()`
* Property getters
* Proxy traps

That code runs synchronously inside `json()`.

```js
const value = {
  toJSON() {
    return {
      normalized: true,
    };
  },
};

const chain = redis
  .chain('example')
  .json(value);
```

The stored value is the serialization result:

```json
{"normalized":true}
```

not the original object reference.

---

# **10. JSON Read Mode: `asJson()`**

## **10.1 Signature**

```js
asJson()
```

## **10.2 Behavior**

`asJson()` changes only the chain’s later `GET` parsing mode:

```txt
raw GET mode
     │
     └── asJson()
             │
             ▼
        JSON GET mode
```

It does not:

* Accept an argument.
* Set a pending value.
* Call `JSON.stringify()`.
* Execute `GET`.
* Execute Redis I/O.
* Change the prepared write value.
* Add metadata to the Redis command.

It returns the same chain.

## **10.3 Combined write and read preparation**

```js
const chain = redis
  .chain('profile:42')
  .json({
    active: true,
  })
  .asJson();

await chain.save();

const profile = await chain.get();
```

The two methods have separate responsibilities:

| Method        | Responsibility                                          |
| ------------- | ------------------------------------------------------- |
| `json(value)` | Serialize the value for `SET`                           |
| `asJson()`    | Parse a later non-null `GET` result with `JSON.parse()` |

## **10.4 Persistence until reset**

Once enabled, JSON parsing mode remains enabled on that chain until `reset()` restores the constructor-option baseline.

Calling another value builder does not disable it:

```js
const chain = redis
  .chain('example')
  .asJson()
  .text('{"active":true}');

await chain.save();
const result = await chain.get();
// The GET result is still parsed as JSON.
```

---

# **11. Null and Undefined Matrix**

The result depends on which preparation method is used.

| Call                | Default behavior                                  | Effect of `allowNull: false`       | Effect of `allowUndefined: true`             |
| ------------------- | ------------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| `data(null)`        | Stores JavaScript `null`                          | Rejects with `CHAIN_INVALID_VALUE` | Not applicable                               |
| `value(null)`       | Same as `data(null)`                              | Same as `data(null)`               | Not applicable                               |
| `set(null)`         | Same as `data(null)`                              | Same as `data(null)`               | Not applicable                               |
| `data(undefined)`   | Rejects with `CHAIN_INVALID_VALUE`                | Not applicable                     | Stores JavaScript `undefined` in chain state |
| `json(null)`        | Stores `'null'`                                   | No change                          | No change                                    |
| `json(undefined)`   | `CHAIN_JSON_STRINGIFY_FAILED`                     | No change                          | Still fails                                  |
| `text(null)`        | Stores `'null'`                                   | Still succeeds                     | No change                                    |
| `text(undefined)`   | Stores `'undefined'`                              | No change                          | Already succeeds                             |
| `number(null)`      | Stores `'0'`                                      | Still succeeds                     | No change                                    |
| `number(undefined)` | `CHAIN_INVALID_VALUE` because conversion is `NaN` | No change                          | Still fails                                  |
| `buffer(null)`      | `CHAIN_INVALID_VALUE`                             | Still fails                        | No change                                    |
| `buffer(undefined)` | `CHAIN_INVALID_VALUE`                             | No change                          | Still fails                                  |

> **Current standard-client limitation**
>
> `allowUndefined: true` allows the chain to represent an explicitly configured `undefined` value. The current standard `RawNodeRedis` encoder still rejects that argument during execution.

---

# **12. Preparation Timing and Reference Retention**

| Method                | Conversion timing               | Stored form                       | Retains original reference? |
| --------------------- | ------------------------------- | --------------------------------- | --------------------------: |
| `data()`              | No chain conversion             | Original value                    |    Yes for reference values |
| `value()`             | Same as `data()`                | Original value                    |                         Yes |
| `set()`               | Same as `data()`                | Original value                    |                         Yes |
| `text()`              | Immediately in builder          | Primitive string                  |                          No |
| `number()`            | Immediately in builder          | Primitive string                  |                          No |
| `json()`              | Immediately in builder          | Primitive JSON string             |                          No |
| `buffer(Buffer)`      | No conversion beyond assignment | Original Buffer                   |                         Yes |
| `buffer(Uint8Array)`  | Immediately creates Buffer view | Buffer sharing represented memory |       Shares backing memory |
| `buffer(ArrayBuffer)` | Immediately creates Buffer      | Buffer sharing supplied memory    |       Shares backing memory |
| `asJson()`            | No value preparation            | Existing value unchanged          |              Not applicable |

## **12.1 Eager versus deferred conversion**

For `text()`, `number()`, and `json()`, conversion occurs immediately:

```js
const input = {
  value: 1,
  toString() {
    return String(this.value);
  },
};

const chain = redis
  .chain('example')
  .text(input);

input.value = 2;

console.log(chain.toCommand()[2]);
// '1'
```

For `data()`, the original object remains pending:

```js
const input = {
  value: 1,
};

const chain = redis
  .chain('example')
  .data(input);

input.value = 2;

console.log(chain.toCommand()[2].value);
// 2
```

## **12.2 Failed replacement preserves earlier state**

Value preparation assigns the new pending value only after its validation or conversion succeeds.

```js
const chain = redis
  .chain('example')
  .text('valid');

try {
  chain.number(Infinity);
} catch {
  // Earlier pending value remains.
}

console.log(chain.toCommand());
// ['SET', 'example', 'valid']
```

This also applies to:

* Rejected `null` or `undefined` in `data()`.
* Invalid `buffer()` input.
* JSON serialization failure.
* Text or number coercion that throws before assignment.

Any side effects performed by user conversion hooks before they throw are external to the chain and cannot be undone.

---

# **13. Internal Serializer Marker**

Each value builder records an internal preparation-mode marker:

| Builder                      | Internal marker |
| ---------------------------- | --------------- |
| `data()`, `value()`, `set()` | `'raw'`         |
| `json()`                     | `'json'`        |
| `buffer()`                   | `'buffer'`      |
| `text()`                     | `'text'`        |
| `number()`                   | `'number'`      |

This field is **🔒 internal / unstable API**.

The `SET` compiler does not use the marker to perform deferred conversion. It places the already prepared pending value into the command:

```js
[
  'SET',
  this.key,
  this._value,
]
```

Consequences:

* A raw object is not serialized because the marker initially said `json`.
* `json: true` in constructor options does not make `data()` call `JSON.stringify()`.
* Changing value builders changes both the pending value and marker.
* The marker is not sent to Redis.
* Redis cannot distinguish whether a string came from `text()`, `number()`, or `json()`.

---

# **14. Interaction with the Current RawNode Redis Encoder**

`RawNodeRedis.sendCommand()` imports encoder functions through:

```txt
src/redis/utils/encoders.js
```

That file is a compatibility re-export wrapper. The canonical implementation is:

```txt
src/redis/core/encoders.js
```

The current client calls the canonical `encodeCommandParts()` behavior through that wrapper. 

## **14.1 Current argument normalization**

| Prepared chain value                             | Current canonical encoder behavior                                   |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| String                                           | Encodes using UTF-8                                                  |
| Buffer                                           | Uses the Buffer as the payload argument                              |
| `Uint8Array` supplied through `data()`           | Creates a Buffer view over its byte range                            |
| `ArrayBuffer` supplied through `data()`          | Creates a Buffer over the buffer                                     |
| Other ArrayBuffer view supplied through `data()` | Creates a Buffer view over its byte range                            |
| Finite number supplied through `data()`          | Converts to `String(value)` and encodes it                           |
| BigInt supplied through `data()`                 | Uses `value.toString()`                                              |
| Boolean supplied through `data()`                | Uses `true` or `false` bytes                                         |
| `null` supplied through `data()`                 | Uses the bytes for `null` under current defaults                     |
| `undefined` supplied through `data()`            | Rejects under current defaults                                       |
| Arbitrary object supplied through `data()`       | Uses `String(value)` because strict type mode is disabled by default |
| Non-finite number supplied through `data()`      | Encoder error                                                        |

## **14.2 Null is not a RESP null argument**

The chain permits `data(null)` by default.

The current encoder’s default `nullAsEmpty` setting is `false`, so the argument becomes the four UTF-8 bytes:

```txt
null
```

It is not encoded as a Redis null reply or a special JavaScript null type.

## **14.3 Undefined execution failure**

```js
const chain = redis
  .chain('example', {
    allowUndefined: true,
  })
  .data(undefined);
```

The chain can compile:

```js
['SET', 'example', undefined]
```

Execution through the current standard client rejects during encoding:

```txt
RawNodeRedisError
code: REDIS_COMMAND_ENCODE_FAILED
cause.code: RESP_ENCODER_UNDEFINED_ARGUMENT
```

The command is not admitted to the connection.

## **14.4 Encoder validation is later than builder validation**

```txt
builder call
    │
    ├── chain validation succeeds
    ▼
pending command
    │
    ▼
save()
    │
    ▼
RawNodeRedis.sendCommand()
    │
    ▼
encoder normalization and validation
```

Therefore:

* Chain-builder errors throw synchronously.
* Encoder errors reject the later command Promise.
* A compatible custom client may implement different encoding rules.
* The chain alone does not guarantee how arbitrary raw values become bytes.

---

# **15. Request and Reply Separation**

Value builders affect the value argument of a later `SET`.

| Layer                        | Behavior                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| RawNode Redis chain prepares | Raw value, text string, numeric string, Buffer, or JSON string                       |
| RawNode Redis chain sends    | `['SET', key, preparedValue, ...options]` through `client.sendCommand()`             |
| Current client encoder does  | Converts supported command arguments into RESP bulk-string bytes                     |
| Redis normally replies       | ⚠️ External Redis behavior determined by `SET` options and Redis version             |
| Chain exposes                | `save()` passes the client/Redis result through without value-specific normalization |

Redis stores bytes. The preparation method is not preserved as metadata.

For example, these can produce identical stored bytes:

```js
chain.text('42');
chain.number(42);
chain.data('42');
```

All three prepare the string:

```txt
42
```

By contrast:

```js
chain.json('42');
```

prepares the JSON string literal:

```txt
"42"
```

including its quote bytes.

---

# **16. Error and Failure Matrix**

| Error / Code                  | Trigger                                              | Failure form                        |    Redis I/O before failure? | State after failure             |
| ----------------------------- | ---------------------------------------------------- | ----------------------------------- | ---------------------------: | ------------------------------- |
| `CHAIN_INVALID_VALUE`         | `data(undefined)` while undefined is disallowed      | Synchronous throw                   |                           No | Previous pending value retained |
| `CHAIN_INVALID_VALUE`         | `data(null)` while null is disallowed                | Synchronous throw                   |                           No | Previous pending value retained |
| `CHAIN_INVALID_VALUE`         | Unsupported `buffer()` input                         | Synchronous throw                   |                           No | Previous pending value retained |
| `CHAIN_INVALID_VALUE`         | `number()` conversion produces `NaN` or infinity     | Synchronous throw                   |                           No | Previous pending value retained |
| `CHAIN_JSON_STRINGIFY_FAILED` | `JSON.stringify()` throws or returns `undefined`     | Synchronous throw                   |                           No | Previous pending value retained |
| Native coercion error         | `String(val)` or `Number(val)` throws                | Synchronous original error          |                           No | Previous pending value retained |
| Native Buffer error           | `Buffer.from()` fails                                | Synchronous original error          |                           No | Previous pending value retained |
| `REDIS_COMMAND_ENCODE_FAILED` | Current client encoder rejects the prepared argument | Promise rejection during execution  |         Command not admitted | Chain state remains configured  |
| Redis server error            | Redis rejects the resulting `SET`                    | Promise rejection from client/Redis | Command was sent or admitted | Chain state remains configured  |

## **16.1 Chain-generated validation observability**

When a value builder creates an error through the chain’s structured error helper:

* `validationErrors` increments when chain metrics are enabled.
* The optional `chain:validation-error` callback path is invoked.
* No Redis command is sent.

This applies to:

* Disallowed raw null or undefined.
* Invalid `buffer()` input.
* Non-finite `number()` input.
* JSON serialization failure.

Native coercion errors that escape before the chain helper runs do not increment that validation counter.

---

# **17. Source-Valid Examples**

## **17.1 Inspect value preparation without Redis I/O**

`KeyMutationChain` is exported from the current package root.

```js
import { KeyMutationChain } from 'rawnode-redis';

const client = {
  async sendCommand(args) {
    return args;
  },
};

const objectValue = {
  active: true,
};

const raw = new KeyMutationChain(
  client,
  'example:raw',
).data(objectValue);

const text = new KeyMutationChain(
  client,
  'example:text',
).text(objectValue);

const json = new KeyMutationChain(
  client,
  'example:json',
).json(objectValue);

const number = new KeyMutationChain(
  client,
  'example:number',
).number('42.5');

console.log(raw.toCommand()[2] === objectValue);
// true

console.log(text.toCommand()[2]);
// '[object Object]'

console.log(json.toCommand()[2]);
// '{"active":true}'

console.log(number.toCommand()[2]);
// '42.5'
```

No method in this example executes a Redis command.

## **17.2 Explicit JSON write and parsed read**

Prerequisite: a reachable Redis server at `127.0.0.1:6379`.

```js
import { RawNodeRedis } from 'rawnode-redis';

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
  const chain = redis
    .chain('profile:42')
    .json({
      active: true,
      role: 'member',
    })
    .asJson();

  await chain.save();

  const profile = await chain.get();

  console.log(profile);
} finally {
  await redis.close();
}
```

Behavior:

1. `json()` synchronously prepares:

   ```json
   {"active":true,"role":"member"}
   ```

2. `save()` sends a `SET`.

3. `get()` sends a `GET`.

4. A non-null GET result is parsed locally because `asJson()` enabled JSON parsing.

5. Redis command replies remain subject to external Redis behavior.

## **17.3 Binary value with an explicit snapshot**

```js
import { RawNodeRedis } from 'rawnode-redis';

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
  const source = new Uint8Array([
    0x00,
    0x01,
    0x7f,
    0xff,
  ]);

  const snapshot = Buffer.from(source);

  await redis
    .chain('binary:42')
    .buffer(snapshot)
    .save();

  const result = await redis
    .chain('binary:42')
    .get();

  console.log(Buffer.isBuffer(result));
} finally {
  await redis.close();
}
```

With the current default parser, Redis bulk-string replies are exposed as Buffers. The exact server reply remains external Redis behavior.

## **17.4 Handle JSON serialization failure**

```js
import { KeyMutationChain } from 'rawnode-redis';

const client = {
  async sendCommand(args) {
    return args;
  },
};

const circular = {};
circular.self = circular;

try {
  new KeyMutationChain(
    client,
    'example',
  ).json(circular);
} catch (error) {
  console.error({
    name: error.name,
    code: error.code,
    command: error.command,
    cause: error.cause?.message,
  });
}
```

Expected chain-generated shape:

```txt
name: KeyMutationChainError
code: CHAIN_JSON_STRINGIFY_FAILED
command: SET
cause: original JSON.stringify error
```

## **17.5 Demonstrate current undefined encoding limits**

```js
import { RawNodeRedis } from 'rawnode-redis';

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
  const chain = redis
    .chain('example', {
      allowUndefined: true,
    })
    .data(undefined);

  console.log(chain.toCommand());
  // ['SET', 'example', undefined]

  try {
    await chain.save();
  } catch (error) {
    console.error({
      code: error.code,
      causeCode: error.cause?.code,
    });
  }
} finally {
  await redis.close();
}
```

With the current standard client:

```txt
error.code       = REDIS_COMMAND_ENCODE_FAILED
error.cause.code = RESP_ENCODER_UNDEFINED_ARGUMENT
```

The encoder failure occurs before command admission.

---

# **18. Performance and Operational Characteristics**

## **18.1 Synchronous work**

| Method                | Main synchronous work                                        |
| --------------------- | ------------------------------------------------------------ |
| `data()`              | Reference assignment and null/undefined checks               |
| `text()`              | JavaScript string coercion                                   |
| `number()`            | JavaScript numeric coercion, finite check, string conversion |
| `json()`              | Full `JSON.stringify()` traversal                            |
| `buffer(Buffer)`      | Reference assignment                                         |
| `buffer(Uint8Array)`  | Buffer view construction                                     |
| `buffer(ArrayBuffer)` | Buffer construction over the supplied memory                 |
| `asJson()`            | Parsing-mode assignment                                      |

Large or complex JSON values can consume event-loop time during `json()`.

Custom conversion hooks invoked by `text()`, `number()`, or `json()` can also perform arbitrary synchronous work.

## **18.2 Allocation and copying**

* `data()` performs no chain-level value copy.
* `text()` allocates or obtains a string representation.
* `number()` stores a newly produced string representation.
* `json()` produces a JSON string.
* `buffer()` retains an existing Buffer unchanged.
* ArrayBuffer and Uint8Array paths create Buffer objects over supplied memory.
* The chain does not establish an end-to-end zero-copy guarantee.

## **18.3 Mutable binary data**

Because binary memory can be shared, avoid modifying a source Buffer, Uint8Array, or ArrayBuffer while the chain may still compile or execute it.

Create an explicit copy when write payload immutability is required.

## **18.4 Untrusted conversion hooks**

Treat these operations as calls into application-controlled JavaScript when values are untrusted or extensible:

```txt
String(value)
Number(value)
JSON.stringify(value)
```

They may invoke:

* Proxy traps.
* Getters.
* `toJSON()`.
* `toString()`.
* `valueOf()`.
* `Symbol.toPrimitive`.

The chain does not sandbox these operations.

---

# **19. Code/Comment Mismatch**

> **`asJson()` JSDoc mismatch**
>
> The source comment states that `asJson()` “optionally sets JSON value when value is provided.”
>
> The executable method accepts no parameter:
>
> ```js
> asJson()
> ```
>
> Its only state change is enabling JSON parsing for a later `GET`. It does not set or serialize a value.

---

# **20. Value-Preparation Invariants**

| Invariant                                                            | Confirmed behavior                    |
| -------------------------------------------------------------------- | ------------------------------------- |
| Value builders execute Redis I/O                                     | No                                    |
| Value builders return the same chain                                 | Yes                                   |
| A later value builder replaces the earlier pending value             | Yes                                   |
| `data()` serializes objects                                          | No                                    |
| `value()` differs from `data()`                                      | No                                    |
| `set()` differs from `data()`                                        | No                                    |
| `text()` stores `String(value)`                                      | Yes                                   |
| `number()` accepts only positive integers                            | No                                    |
| `number()` requires a finite numeric conversion                      | Yes                                   |
| `number()` stores a JavaScript numeric string                        | Yes                                   |
| `buffer()` accepts every typed-array view                            | No                                    |
| `buffer()` retains an existing Buffer                                | Yes                                   |
| `buffer(Uint8Array)` represents the same byte region                 | Yes                                   |
| `json()` serializes immediately                                      | Yes                                   |
| `json()` accepts top-level `undefined` when `allowUndefined` is true | No                                    |
| `json()` automatically enables GET parsing                           | No                                    |
| `asJson()` serializes a pending value                                | No                                    |
| `json: true` makes `data()` stringify automatically                  | No                                    |
| The internal serializer marker controls SET compilation              | No                                    |
| Raw object values are cloned                                         | No                                    |
| Failed value preparation clears the previous pending value           | No                                    |
| Null is accepted by raw storage by default                           | Yes                                   |
| Undefined is accepted by raw storage by default                      | No                                    |
| `text(undefined)` stores the string `"undefined"`                    | Yes                                   |
| The current standard encoder accepts a raw undefined argument        | No                                    |
| Redis receives the internal preparation marker                       | No                                    |
| Redis preserves JavaScript value types                               | No; it receives encoded command bytes |

Reply: “Begin Chapter 5” to continue.
