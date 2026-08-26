# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 2 — Construction, Key Validation, Options, and Internal State**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `src/redis/utils/crc16.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents how a `KeyMutationChain` instance is created and initialized, including:

* Its package and module export status.
* Direct and client-mediated construction.
* The minimum compatible client contract.
* Synchronous key validation.
* Exact option normalization and computed defaults.
* Initial fluent-state fields.
* Reference retention and mutation implications.
* Constructor-time error behavior.

Command builders and terminators operate on the state established here, but their full behavior is documented separately.

---

# **2. Export and Construction Surface**

The target module exports two classes:

```js
export class KeyMutationChainError extends Error
export class KeyMutationChain
```

The active package entrypoint re-exports `KeyMutationChain`, but it does not re-export `KeyMutationChainError`.

| Export / Surface                              | Classification                          |   Package-public? | Purpose                                               | Stability              |
| --------------------------------------------- | --------------------------------------- | ----------------: | ----------------------------------------------------- | ---------------------- |
| `KeyMutationChain`                            | Module export and package-public export |               Yes | Mutable fluent builder associated with one Redis key  | Public                 |
| `KeyMutationChainError`                       | Module export                           | No root re-export | Structured validation and compilation error           | Module-level           |
| `RawNodeRedis#chain()`                        | Public instance API                     |               Yes | Constructs a new chain                                | Public                 |
| `RawNodeRedis#key()`                          | Public instance API                     |               Yes | Alias for `chain()`                                   | Public                 |
| `RawNodeRedis#forKey()`                       | Public instance API                     |               Yes | Alias for `chain()`                                   | Public                 |
| Returned chain object                         | Public-by-return API                    |               Yes | Holds independent fluent state for one key            | Public                 |
| `client`, `key`, `options`                    | Visible instance properties             |   Runtime-visible | Retain constructor inputs or normalized configuration | Visible but unstable   |
| `_value`, `_ttl`, `_op`, and other `_` fields | Internal machinery                      |                No | Store mutable fluent state                            | 🔒 Internal / unstable |

## **2.1 Direct constructor**

```js
new KeyMutationChain(client, key, options = {})
```

| Parameter |        Required | Accepted value                                     | Constructor behavior                  |
| --------- | --------------: | -------------------------------------------------- | ------------------------------------- |
| `client`  | Yes in practice | Any value at construction time                     | Retained without immediate validation |
| `key`     |             Yes | `string`, `Buffer`, `Uint8Array`, or `ArrayBuffer` | Retained and validated synchronously  |
| `options` |              No | Intended to be an object                           | Normalized into a new plain object    |

The constructor returns a new mutable chain if validation succeeds. It throws synchronously when the key type is invalid.

## **2.2 Construction through `RawNodeRedis`**

The current client provides three equivalent creation methods:

```js
redis.chain(key, options)
redis.key(key, options)
redis.forKey(key, options)
```

Their executable behavior is:

```js
chain(key, options = {}) {
  return new KeyMutationChain(this, key, options);
}

key(key, options = {}) {
  return this.chain(key, options);
}

forKey(key, options = {}) {
  return this.chain(key, options);
}
```

Every call constructs a new chain. The client does not cache or reuse chain instances.

```js
const first = redis.chain('account:42');
const second = redis.chain('account:42');

console.log(first === second); // false
```

The chains share the same client reference and key value, but their fluent mutation fields are independent.

---

# **3. Constructor Initialization Sequence**

The constructor performs its work in this order:

```txt
new KeyMutationChain(client, key, options)
                │
                ▼
       retain client reference
                │
                ▼
         retain key as supplied
                │
                ▼
        normalize options object
                │
                ▼
       initialize fluent state
                │
                ▼
   optionally allocate metrics object
                │
                ▼
       validate key synchronously
          │                 │
          │ valid           │ invalid
          ▼                 ▼
      return chain     create chain error
                             │
                             ├── increment validation metric, if enabled
                             ├── invoke configured validation callbacks
                             └── throw synchronously
```

The relevant constructor is:

```js
constructor(client, key, options = {}) {
  this.client = client;
  this.key = key;
  this.options = normalizeOptions(options);

  this._value = VALUE_MISSING;
  this._serializer = this.options.json ? 'json' : 'raw';
  this._parse = this.options.parseJson ? 'json' : 'raw';

  this._ttl = null;
  this._condition = null;
  this._getOld = false;

  this._op = null;
  this._ifNew = false;

  this._metrics = this.options.metrics
    ? { commands: 0, successes: 0, errors: 0, validationErrors: 0 }
    : null;

  this._validateKey();
}
```

## **3.1 What construction does not do**

Creating a chain does not:

* Call `client.sendCommand()`.
* Connect the client.
* Open a socket.
* Encode a command.
* Parse a reply.
* Verify that Redis contains the key.
* Verify client readiness.
* Calculate a cluster slot for a valid key.
* Validate the client’s class or prototype.
* Validate Redis command support.
* Allocate timers, workers, or queues.
* Register persistent listeners.
* Take ownership of the client lifecycle.

A client may independently auto-connect because of its own configuration, but calling `redis.chain()` does not initiate a connection itself.

---

# **4. Client Contract and Ownership**

The constructor accepts any `client` value and stores it directly:

```js
this.client = client;
```

There is no constructor-time `instanceof RawNodeRedis` check and no immediate `sendCommand` validation.

## **4.1 Required capabilities by operation**

| Client capability                     | When required                                | Constructor checks it? |
| ------------------------------------- | -------------------------------------------- | ---------------------: |
| `sendCommand(commandArray)`           | Ordinary command execution                   |                     No |
| `listeners(eventName)`                | Optional chain callback integration          |                     No |
| `scripts.define(name, lua, metadata)` | `unlock()` and script-backed counter helpers |                     No |
| `scripts.run(name, numKeys, args)`    | `unlock()` and script-backed counter helpers |                     No |
| Connection readiness                  | Delegated to the client                      |                     No |

Ordinary command execution eventually calls:

```js
await this.client.sendCommand(command);
```

If that function is unavailable, execution creates a `KeyMutationChainError` with:

```txt
code: CHAIN_CLIENT_MISSING_SEND_COMMAND
message: KeyMutationChain requires a client with sendCommand(args).
```

That failure occurs when execution is attempted, not when the chain is constructed.

## **4.2 Compatible-client model**

Direct construction does not require an actual `RawNodeRedis` instance. A compatible client object can be used if it implements the methods needed by the selected chain operations.

```js
const compatibleClient = {
  async sendCommand(args) {
    // Application-defined transport behavior.
    return args;
  },
};

const chain = new KeyMutationChain(
  compatibleClient,
  'example:key',
);
```

The chain awaits the value returned by `sendCommand()`. Exact transport, queueing, reply parsing, and error behavior belong to that client implementation.

## **4.3 Resource ownership**

The chain retains the client reference but does not own it.

| Resource concern         | Owner                             |
| ------------------------ | --------------------------------- |
| Socket creation          | Client or connection module       |
| Connection readiness     | Client                            |
| Reconnection             | Client or topology implementation |
| Pending command promises | Client                            |
| Script registry          | Client’s script manager           |
| Client shutdown          | Application or client owner       |
| Chain cleanup            | No explicit cleanup required      |

Discarding or resetting a chain does not close its client.

---

# **5. Key Validation**

The constructor calls `_validateKey()` after initializing all per-instance state:

```js
_validateKey() {
  if (!isValidKey(this.key)) {
    throw this._error(
      'CHAIN_INVALID_KEY',
      'Redis key must be string, Buffer, Uint8Array, or ArrayBuffer.'
    );
  }
}
```

The exact validation predicate is:

```js
typeof key === 'string' ||
Buffer.isBuffer(key) ||
key instanceof Uint8Array ||
key instanceof ArrayBuffer
```

## **5.1 Accepted key types**

| Key type                  | Accepted? | Stored form                    | Copy performed? | Notes                                            |
| ------------------------- | --------: | ------------------------------ | --------------: | ------------------------------------------------ |
| `string`                  |       Yes | Original string value          |              No | Empty strings pass local validation              |
| `Buffer`                  |       Yes | Original Buffer reference      |              No | Later byte mutations remain visible to the chain |
| `Uint8Array`              |       Yes | Original view reference        |              No | The backing buffer remains retained              |
| `ArrayBuffer`             |       Yes | Original ArrayBuffer reference |              No | Later byte changes affect subsequent use         |
| Empty `Buffer`            |       Yes | Original reference             |              No | No local non-empty check                         |
| Empty `Uint8Array`        |       Yes | Original reference             |              No | No local non-empty check                         |
| Zero-length `ArrayBuffer` |       Yes | Original reference             |              No | No local non-empty check                         |

## **5.2 Rejected key types**

| Key type                                              | Accepted? | Result                          |
| ----------------------------------------------------- | --------: | ------------------------------- |
| `number`                                              |        No | Synchronous `CHAIN_INVALID_KEY` |
| `bigint`                                              |        No | Synchronous `CHAIN_INVALID_KEY` |
| `boolean`                                             |        No | Synchronous `CHAIN_INVALID_KEY` |
| `null`                                                |        No | Synchronous `CHAIN_INVALID_KEY` |
| `undefined`                                           |        No | Synchronous `CHAIN_INVALID_KEY` |
| `symbol`                                              |        No | Synchronous `CHAIN_INVALID_KEY` |
| Plain object                                          |        No | Synchronous `CHAIN_INVALID_KEY` |
| Array                                                 |        No | Synchronous `CHAIN_INVALID_KEY` |
| `DataView`                                            |        No | Synchronous `CHAIN_INVALID_KEY` |
| `Uint16Array` and other non-`Uint8Array` typed arrays |        No | Synchronous `CHAIN_INVALID_KEY` |
| `SharedArrayBuffer`                                   |        No | Synchronous `CHAIN_INVALID_KEY` |

The chain does not coerce rejected values with `String(key)`.

```js
redis.chain(42); // throws; it does not use the key "42"
```

## **5.3 Validation is type-only**

Constructor validation does not check:

* Whether a string is empty.
* Whether binary key data has zero length.
* Key byte length.
* UTF-8 validity.
* Redis Cluster slot placement.
* Hash-tag syntax.
* Whether the key exists.
* Whether Redis will accept the eventual command.
* Whether the client encoder supports the retained value.

Those checks either do not exist in this chain or occur later in delegated modules.

> **Chain boundary versus slot utility**
>
> The imported `calculateSlot()` utility can process additional input types under its own permissive defaults. `KeyMutationChain` deliberately applies the narrower four-type constructor boundary before exposing a usable chain.

## **5.4 Binary keys are retained by reference**

The chain does not clone a binary key:

```js
const key = Buffer.from('cache:a');
const chain = redis.chain(key);

key[key.length - 1] = 'b'.charCodeAt(0);

// The chain now observes bytes for "cache:b".
```

This affects all later uses of `chain.key`, including:

* Command arrays.
* Slot calculation.
* Rename validation.
* Callback payloads.
* Debug and preview objects.

Applications requiring a stable binary key must avoid mutating the supplied Buffer, typed-array view, or ArrayBuffer after construction.

---

# **6. Invalid-Key Failure Behavior**

An invalid key produces a synchronous `KeyMutationChainError`:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_KEY
message: Redis key must be string, Buffer, Uint8Array, or ArrayBuffer.
key: the rejected constructor argument
```

Example:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

try {
  redis.chain(123);
} catch (error) {
  console.error({
    name: error.name,
    code: error.code,
    key: error.key,
  });
}

await redis.close();
```

The active package root does not export `KeyMutationChainError`, so package consumers should not assume that this works:

```js
// ❌ Not exported by the current package root.
import { KeyMutationChainError } from 'rawnode-redis';
```

Error-code inspection remains available:

```js
if (error?.code === 'CHAIN_INVALID_KEY') {
  // Handle an invalid chain key.
}
```

## **6.1 Constructor-time observability side effects**

State and metrics are initialized before key validation. Consequently, an invalid key can cause these internal actions before the constructor throws:

1. `validationErrors` is incremented when chain metrics are enabled.
2. A `chain:validation-error` callback is prepared when observability or an observer is configured.
3. Slot calculation is attempted for the callback payload through `_safeSlot()`.
4. Slot-calculation failures are suppressed and represented as `undefined`.
5. Observer and client-listener exceptions are swallowed.

The original `CHAIN_INVALID_KEY` remains the constructor failure.

---

# **7. Exact Option Normalization**

The constructor does not retain the original options object. It creates a new normalized object:

```js
function normalizeOptions(options = {}) {
  const opts =
    options && typeof options === 'object'
      ? options
      : {};

  return {
    allowNull: opts.allowNull !== false,
    allowUndefined: opts.allowUndefined === true,
    json: opts.json === true,
    parseJson:
      opts.parseJson === true ||
      opts.asJson === true ||
      opts.json === true,
    observable: opts.observable === true,
    metrics: opts.metrics === true,
    redact: opts.redact !== false,
    observer: opts.observer,
    validateClusterKeys:
      opts.validateClusterKeys !== false,
  };
}
```

The resulting `chain.options` shape is:

```js
{
  allowNull,
  allowUndefined,
  json,
  parseJson,
  observable,
  metrics,
  redact,
  observer,
  validateClusterKeys,
}
```

Unknown properties are not copied.

## **7.1 Input handling**

| Supplied `options` value | Normalization behavior                                                     |
| ------------------------ | -------------------------------------------------------------------------- |
| Omitted                  | Uses defaults                                                              |
| `undefined`              | Uses defaults                                                              |
| `null`                   | Uses defaults                                                              |
| Plain object             | Reads supported properties                                                 |
| Array                    | Technically treated as an object; only named supported properties are read |
| Function                 | Uses defaults                                                              |
| String, number, boolean  | Uses defaults                                                              |

The intended input is a plain configuration object. The constructor does not throw merely because `options` is a non-object primitive.

## **7.2 Complete option matrix**

| Option                | Accepted activation value                 | Default / computed behavior                 | Runtime effect                                                                     |
| --------------------- | ----------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `allowNull`           | Any value except exact `false` enables it | `true`                                      | Controls whether `_setValue()` accepts `null`                                      |
| `allowUndefined`      | Exact `true` only                         | `false`                                     | Controls whether `_setValue()` accepts `undefined`                                 |
| `json`                | Exact `true` only                         | `false`                                     | Sets initial serializer marker to `json` and forces computed `parseJson` to `true` |
| `parseJson`           | Exact `true` only                         | `false` unless `asJson` or `json` is true   | Sets initial GET parsing mode                                                      |
| `asJson`              | Exact `true` only                         | Not retained as a separate normalized field | Contributes to computed `parseJson`                                                |
| `observable`          | Exact `true` only                         | `false`                                     | Enables chain callback dispatch and command-duration timing                        |
| `metrics`             | Exact `true` only                         | `false`                                     | Allocates per-chain metric counters at construction                                |
| `redact`              | Any value except exact `false` enables it | `true`                                      | Controls default `preview()` value redaction                                       |
| `observer`            | Retained as supplied                      | `undefined`                                 | A function or usable object can receive chain callbacks                            |
| `validateClusterKeys` | Any value except exact `false` enables it | `true`                                      | Enables local same-slot validation for rename operations                           |

---

# **8. JSON Option Interactions**

The three JSON-related constructor inputs have different roles.

## **8.1 Computed parsing mode**

The normalized parsing option is:

```js
parseJson =
  opts.parseJson === true ||
  opts.asJson === true ||
  opts.json === true;
```

Therefore:

| Input options                         | Normalized `json` | Normalized `parseJson` | Initial `_serializer` | Initial `_parse` |
| ------------------------------------- | ----------------: | ---------------------: | --------------------- | ---------------- |
| `{}`                                  |           `false` |                `false` | `'raw'`               | `'raw'`          |
| `{ json: true }`                      |            `true` |                 `true` | `'json'`              | `'json'`         |
| `{ parseJson: true }`                 |           `false` |                 `true` | `'raw'`               | `'json'`         |
| `{ asJson: true }`                    |           `false` |                 `true` | `'raw'`               | `'json'`         |
| `{ json: true, parseJson: false }`    |            `true` |                 `true` | `'json'`              | `'json'`         |
| `{ asJson: false, parseJson: false }` |           `false` |                `false` | `'raw'`               | `'raw'`          |

`false` does not override another option that independently enables parsing.

## **8.2 `json: true` does not serialize `.data()`**

This is a critical boundary.

```js
const chain = redis.chain('profile:42', {
  json: true,
});

chain.data({ active: true });
```

The call to `.data()` stores the object as supplied and changes the internal serializer marker to `'raw'`. It does not call `JSON.stringify()`.

Explicit serialization requires:

```js
chain.json({ active: true });
```

The internal `_serializer` field records how the pending value was prepared, but `_compileSetCommand()` sends the already prepared `_value` directly. It does not consult `_serializer` to perform deferred serialization.

---

# **9. Null and Undefined: Chain Validation Versus Encoding**

`allowNull` and `allowUndefined` control only the chain’s `_setValue()` validation:

```js
if (value === undefined && !this.options.allowUndefined) {
  // CHAIN_INVALID_VALUE
}

if (value === null && !this.options.allowNull) {
  // CHAIN_INVALID_VALUE
}
```

They do not configure the client encoder.

## **9.1 Null**

By default, the chain accepts `null`:

```js
redis.chain('example').data(null);
```

With the current `RawNodeRedis` encoding path, the canonical encoder’s default `nullAsEmpty` setting is `false`. It converts `null` into a bulk argument containing the UTF-8 bytes:

```txt
null
```

This is not a RESP null frame; it is the four-byte text value `"null"` supplied as a command argument.

A different compatible client may encode or reject `null` differently.

## **9.2 Undefined**

By default, the chain rejects `undefined` immediately:

```js
redis.chain('example').data(undefined);
// CHAIN_INVALID_VALUE
```

The constructor option can allow it into chain state:

```js
const chain = redis.chain('example', {
  allowUndefined: true,
});

chain.data(undefined);
```

However, the current `RawNodeRedis` encoder defaults to `allowUndefined: false`. When that chain is executed through the current client:

1. The chain successfully compiles `undefined` into the command array.
2. `RawNodeRedis.sendCommand()` asks the encoder to encode it.
3. The encoder raises `RESP_ENCODER_UNDEFINED_ARGUMENT`.
4. The client rejects with `REDIS_COMMAND_ENCODE_FAILED`, retaining the encoder failure as its cause.

> **Operational rule**
>
> `allowUndefined: true` means only that the fluent chain can represent an explicitly configured `undefined` value. It does not make the current standard client transport accept that value.

---

# **10. Observability, Metrics, Redaction, and Validation Options**

## **10.1 `observable` and `observer`**

Callback processing is entered when either condition is truthy:

```js
this.options.observable
this.options.observer
```

Their roles differ:

* `observable: true` enables callback dispatch even when no observer object is supplied, allowing matching client listeners to be invoked.
* `observer` retains the supplied value. Runtime callback logic recognizes a function or object form.
* A usable observer can receive chain callbacks even when `observable` is `false`.

Observer behavior is optional and does not change Redis command semantics.

## **10.2 `metrics`**

With `metrics: true`, construction allocates:

```js
{
  commands: 0,
  successes: 0,
  errors: 0,
  validationErrors: 0,
}
```

With metrics disabled:

```js
this._metrics = null;
```

The allocation decision is made once during construction. Changing `chain.options.metrics` later does not create, remove, enable, or disable the existing `_metrics` object.

## **10.3 `redact`**

The normalized default is `true`. Only exact `false` disables default redaction in `preview()`:

```js
const redact = previewOptions.redact ?? this.options.redact;
```

This option does not control every redaction path. Execution callback previews call the internal `redactCommand()` helper directly, regardless of `this.options.redact`.

The Redis key is not hidden by this option.

## **10.4 `validateClusterKeys`**

The normalized default is `true`. It controls local same-slot prevalidation in:

* `rename()`
* `renameNX()`
* `renameNx()`

It does not:

* Calculate a slot during normal construction.
* Route a command.
* Verify that the client is a cluster client.
* Change `slot()`, `sameSlot()`, or `assertSameSlot()`.
* Validate general key content.
* Apply to every command containing more than one key.

---

# **11. Initial Internal State**

A newly constructed chain does not have one explicit status value. Its behavior is derived from several orthogonal internal fields.

| Field         | Initial value                                         | Purpose                                                        | Stability            |
| ------------- | ----------------------------------------------------- | -------------------------------------------------------------- | -------------------- |
| `client`      | Constructor argument                                  | Command and script delegation                                  | Visible but unstable |
| `key`         | Constructor argument                                  | Associated Redis key                                           | Visible but unstable |
| `options`     | New normalized object                                 | Chain-local configuration                                      | Visible but unstable |
| `_value`      | `VALUE_MISSING`                                       | Distinguishes no pending value from an explicitly stored value | 🔒 Internal          |
| `_serializer` | `'json'` when `options.json`, otherwise `'raw'`       | Records value-preparation mode                                 | 🔒 Internal          |
| `_parse`      | `'json'` when computed `parseJson`, otherwise `'raw'` | Controls optional GET parsing                                  | 🔒 Internal          |
| `_ttl`        | `null`                                                | Holds one configured TTL mode and value                        | 🔒 Internal          |
| `_condition`  | `null`                                                | Holds `NX` or `XX`                                             | 🔒 Internal          |
| `_getOld`     | `false`                                               | Controls inclusion of `GET` in compiled `SET`                  | 🔒 Internal          |
| `_op`         | `null`                                                | Holds a configured counter operation                           | 🔒 Internal          |
| `_ifNew`      | `false`                                               | Controls counter TTL-if-new execution                          | 🔒 Internal          |
| `_metrics`    | Counter object or `null`                              | Chain-local operation counts                                   | 🔒 Internal          |

## **11.1 The missing-value sentinel**

The internal sentinel is:

```js
const VALUE_MISSING =
  Symbol('RAWNODE_CHAIN_VALUE_MISSING');
```

It is not exported.

A unique symbol is necessary because `undefined` can be an explicitly configured value when `allowUndefined` is enabled.

```txt
_value === VALUE_MISSING
        │
        └── no SET value has been configured

_value === undefined
        │
        └── undefined was explicitly configured and allowed
```

The `SET` compiler checks only:

```js
this._value === VALUE_MISSING
```

It does not treat `undefined`, `null`, an empty string, or an empty Buffer as missing.

## **11.2 Serializer marker values**

The internal serializer marker may later contain:

```txt
raw
json
buffer
text
number
```

This marker records which value-preparation method last set `_value`. It does not cause deferred conversion during command compilation.

## **11.3 TTL state**

The initial TTL state is:

```js
null
```

After a TTL builder, its internal shape is:

```js
{
  mode: 'EX' | 'PX' | 'EXAT' | 'PXAT' | 'KEEPTTL',
  value: number | true,
}
```

For `KEEPTTL`, the stored value is `true`, although the compiled `SET` includes only the `KEEPTTL` token.

## **11.4 Condition state**

The initial condition is:

```js
null
```

Its only supported configured values are:

```txt
NX
XX
```

## **11.5 Operation state**

The initial operation is:

```js
null
```

Counter builders later assign an object shaped as:

```js
{
  command,
  args,
  newValueWhenNew,
}
```

SET state and operation state are separate fields and can coexist internally. The presence of `_op` determines whether generic command inspection and `exec()` select the operation path.

---

# **12. State and Reference Ownership**

## **12.1 The original options object is not retained**

Normalization creates a new object:

```js
const sourceOptions = {
  metrics: true,
};

const chain = redis.chain('example', sourceOptions);

sourceOptions.metrics = false;

// chain.options.metrics remains true
```

The primitive normalized fields are copied. The `observer` value itself is retained by reference when it is an object or function.

## **12.2 `chain.options` is not frozen**

The normalized object remains mutable:

```js
chain.options.redact = false;
```

Despite being runtime-visible, direct mutation should not be treated as a stable configuration API. Options are read at different times, producing uneven effects.

| Option                | When sampled or read                             |
| --------------------- | ------------------------------------------------ |
| `metrics`             | Sampled once during construction                 |
| `json`                | Sampled during construction and `reset()`        |
| `parseJson`           | Sampled during construction and `reset()`        |
| `allowNull`           | Read whenever `_setValue()` runs                 |
| `allowUndefined`      | Read whenever `_setValue()` runs                 |
| `observable`          | Read during command timing and callback dispatch |
| `observer`            | Read during callback dispatch                    |
| `redact`              | Read when `preview()` uses its default           |
| `validateClusterKeys` | Read when rename validation is attempted         |

For example:

```js
const chain = redis.chain('example', {
  metrics: false,
});

chain.options.metrics = true;

console.log(chain.metrics());
// { enabled: false }
```

By contrast, changing `allowNull` before a later value builder affects that builder because `_setValue()` reads it dynamically.

```js
const chain = redis.chain('example');

chain.options.allowNull = false;
chain.data(null); // CHAIN_INVALID_VALUE
```

Because these properties are classified as visible but unstable, constructor options or a newly constructed chain are the reliable configuration mechanisms.

## **12.3 Reset behavior relative to constructor state**

`reset()` restores the mutable builder fields to their constructor baseline:

```js
this._value = VALUE_MISSING;
this._serializer = this.options.json ? 'json' : 'raw';
this._parse = this.options.parseJson ? 'json' : 'raw';
this._ttl = null;
this._condition = null;
this._getOld = false;
this._op = null;
this._ifNew = false;
```

It retains:

* `client`
* `key`
* `options`
* Existing metric counters

Therefore, reset is not equivalent to constructing a completely new chain when metrics or direct option mutation are involved.

---

# **13. `KeyMutationChainError` Construction**

`KeyMutationChainError` extends the built-in `Error` class:

```js
export class KeyMutationChainError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'KeyMutationChainError';
    this.code = options.code || 'CHAIN_ERROR';
    this.key = options.key;
    this.command = options.command;
    this.option = options.option;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}
```

## **13.1 Error property matrix**

| Property  | Source               | Default                 | Meaning                           |
| --------- | -------------------- | ----------------------- | --------------------------------- |
| `name`    | Fixed by constructor | `KeyMutationChainError` | Error class identifier            |
| `message` | Constructor argument | None                    | Human-readable explanation        |
| `code`    | `options.code`       | `CHAIN_ERROR`           | Machine-readable chain error code |
| `key`     | `options.key`        | `undefined`             | Associated Redis key              |
| `command` | `options.command`    | `undefined`             | Associated command name           |
| `option`  | `options.option`     | `undefined`             | Associated fluent option          |
| `cause`   | `options.cause`      | `undefined`             | Underlying error when wrapped     |
| `detail`  | `options.detail`     | `undefined`             | Additional structured data        |

The field name is singular:

```txt
detail
```

The class does not define a `details` field.

## **13.2 Constructor-generated chain errors**

For `KeyMutationChain` construction itself, the current chain-generated failure is:

| Code                | Trigger                                   | Failure form      | Redis side effect |
| ------------------- | ----------------------------------------- | ----------------- | ----------------- |
| `CHAIN_INVALID_KEY` | Key is not one of the four accepted types | Synchronous throw | None              |

Client capability errors are deferred until execution.

---

# **14. Construction Examples**

## **14.1 Preferred construction through `RawNodeRedis`**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

try {
  const chain = redis.chain('profile:42', {
    allowNull: false,
    parseJson: true,
    redact: true,
    metrics: true,
  });

  console.log(chain.key);
  console.log(chain.options);
} finally {
  await redis.close();
}
```

No Redis command is sent by `redis.chain()`.

## **14.2 Direct construction from the package export**

```js
import {
  KeyMutationChain,
  RawNodeRedis,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', error);
});

try {
  const chain = new KeyMutationChain(
    redis,
    Buffer.from('binary:key'),
    {
      redact: true,
      validateClusterKeys: true,
    },
  );

  console.log(Buffer.isBuffer(chain.key)); // true
} finally {
  await redis.close();
}
```

The Buffer is retained as the chain’s key; it is not copied.

## **14.3 Constructing independent configurations for one key**

```js
const rawChain = redis.chain('settings:42', {
  parseJson: false,
});

const jsonChain = redis.chain('settings:42', {
  parseJson: true,
});

console.log(rawChain === jsonChain); // false
console.log(rawChain.key === jsonChain.key); // true for this string key
```

Changes to one chain’s fluent state do not modify the other chain.

## **14.4 Strict null validation**

```js
const chain = redis.chain('profile:42', {
  allowNull: false,
});

try {
  chain.data(null);
} catch (error) {
  console.error(error.code); // CHAIN_INVALID_VALUE
}
```

The constructor succeeds because `allowNull` controls value preparation, not key validation.

---

# **15. Construction Invariants**

| Invariant                                                           | Confirmed behavior |
| ------------------------------------------------------------------- | ------------------ |
| One chain is associated with one retained key                       | Yes                |
| Every `chain()`, `key()`, or `forKey()` call returns a new instance | Yes                |
| Construction validates the key synchronously                        | Yes                |
| Construction validates `client.sendCommand`                         | No                 |
| Construction performs Redis I/O                                     | No                 |
| Construction calculates the slot for every valid key                | No                 |
| Binary keys are copied                                              | No                 |
| The original options object is stored directly                      | No                 |
| The normalized options object is frozen                             | No                 |
| Unknown options are retained                                        | No                 |
| Metrics storage is allocated only when enabled at construction      | Yes                |
| `json: true` automatically serializes later `.data()` calls         | No                 |
| `asJson` remains in `chain.options`                                 | No                 |
| `allowUndefined: true` configures the standard encoder              | No                 |
| A chain owns or closes its client                                   | No                 |
| Chain-local cleanup is required                                     | No                 |
| Package runtime uses ES modules                                     | Yes                |
| Current package metadata declares Node.js `>=20.0.0`                | Yes                |

Reply: “Begin Chapter 3” to continue.
