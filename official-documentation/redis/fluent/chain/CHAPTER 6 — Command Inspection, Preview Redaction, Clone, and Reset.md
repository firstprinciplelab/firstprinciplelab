# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 6 — Command Inspection, Preview Redaction, Clone, and Reset**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/utils/crc16.js`, `src/redis/client.js`, `src/redis/index.js`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents the APIs that inspect, copy, and clear a `KeyMutationChain` without directly executing its pending command:

```js
toCommand()
command()

preview(options = {})
dryRun(options = {})
debug()

clone()
reset()
```

These methods serve four distinct purposes:

1. **Compilation** — turn current fluent state into a command array.
2. **Inspection** — return a structured command preview with optional value redaction and slot information.
3. **Branching** — create a separate chain initialized from the current chain’s state.
4. **Reuse** — clear the current chain’s mutable command state without replacing the chain object.

Except for errors and optional validation-observer callbacks, these methods perform no Redis network operation.

---

# **2. What Problem Do These APIs Solve?**

Mutable fluent builders are convenient, but applications often need to answer questions before executing them:

* What command will this chain submit?
* Did an earlier builder leave an unexpected TTL or condition configured?
* Is the current chain compiling a `SET` or a counter operation?
* Can the command be logged without exposing its stored value?
* What Redis Cluster slot does the associated key use?
* Can a configured base chain be reused for several independent variants?
* Can the same chain object be cleared and repurposed?

The inspection and state-management APIs provide those capabilities without requiring access to internal fields such as `_value`, `_ttl`, `_condition`, or `_op`.

```txt
mutable fluent state
        │
        ├──► toCommand()
        │      compile one primary command array
        │
        ├──► preview()
        │      compile + calculate slot + optionally redact
        │
        ├──► clone()
        │      create another chain with copied state
        │
        └──► reset()
               clear current mutation state
```

These APIs do not provide:

* Redis command simulation.
* Redis syntax validation.
* Server-version compatibility checks.
* Command-policy validation by the underlying client.
* Reply prediction.
* Cluster routing.
* A deep-cloning system for arbitrary JavaScript values.

---

# **3. Public API Summary**

| Method                  | Classification                   | Redis I/O | Return                 | Mutates current chain? |             Can fail synchronously? |
| ----------------------- | -------------------------------- | --------: | ---------------------- | ---------------------: | ----------------------------------: |
| `toCommand()`           | State inspector and compiler     |        No | New command array      |                     No |                                 Yes |
| `command()`             | Alias for `toCommand()`          |        No | New command array      |                     No |                                 Yes |
| `preview(options = {})` | Structured state inspector       |        No | Preview object         |                     No |                                 Yes |
| `dryRun(options = {})`  | Alias for `preview()`            |        No | Preview object         |                     No |                                 Yes |
| `debug()`               | Forced-redaction preview         |        No | Preview object         |                     No |                                 Yes |
| `clone()`               | State-copying constructor helper |        No | New `KeyMutationChain` |                     No |                                 Yes |
| `reset()`               | Fluent-state mutator             |        No | Same chain             |                    Yes | No ordinary chain-generated failure |

All seven methods are public instance APIs.

The command arrays, preview objects, and cloned chains they return are public-by-return surfaces.

---

# **4. Inspection and Reuse Mental Model**

```txt
KeyMutationChain
  client ─────────────────────────────── retained
  key ────────────────────────────────── retained
  options ────────────────────────────── retained

  pending mutation state:
    value
    serializer marker
    GET parse mode
    TTL
    NX / XX
    old-value flag
    counter operation
    ifNew flag
           │
           ├──────────────────────────────────────────┐
           │                                          │
           ▼                                          ▼
     toCommand()                                   clone()
           │                                          │
           ▼                                          ▼
  SET or counter array                    new chain + copied state
           │
           ▼
      preview()
           │
           ├── calculate key slot
           ├── optionally redact
           └── return structured object

  reset()
     │
     ├── clear pending mutation state
     ├── preserve client/key/options
     └── preserve existing metrics counters
```

A chain remains mutable and reusable after all inspection calls. Inspection does not freeze the chain or reserve the compiled command.

---

# **5. `toCommand()`**

## **5.1 Signature**

```js
toCommand()
```

## **5.2 Classification**

| Property           | Behavior                                    |
| ------------------ | ------------------------------------------- |
| API classification | Public instance API                         |
| Purpose            | Compile the chain’s primary pending command |
| Redis I/O          | None                                        |
| Return             | Newly allocated JavaScript command array    |
| Promise            | No                                          |
| State mutation     | None                                        |
| Stability          | Public                                      |

The selection rule is exact:

```js
if (operationIsConfigured) {
  return compiledOperationCommand;
}

return compiledSetCommand;
```

The implementation prioritizes pending operation state over pending `SET` state. 

## **5.3 SET compilation**

With no counter operation configured:

```js
const command = redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .nx()
  .toCommand();
```

Result:

```js
[
  'SET',
  'profile:42',
  'active',
  'EX',
  60,
  'NX',
]
```

The compilation rules remain those documented in Chapter 5:

```txt
SET key value
    [EX | PX | EXAT | PXAT | KEEPTTL]
    [NX | XX]
    [GET]
```

## **5.4 Counter-operation compilation**

When a counter operation exists, `toCommand()` compiles that operation instead:

```js
const command = redis
  .chain('counter:42')
  .incrBy(5)
  .toCommand();
```

Result:

```js
[
  'INCRBY',
  'counter:42',
  5,
]
```

## **5.5 Operation state takes precedence over SET state**

A pending value and a pending counter operation can coexist:

```js
const chain = redis
  .chain('counter:42')
  .text('initial')
  .ex(60)
  .incrBy(5);

console.log(chain.toCommand());
```

Result:

```js
[
  'INCRBY',
  'counter:42',
  5,
]
```

The pending value and TTL still exist internally, but `toCommand()` selects the counter operation because `_op` is present.

This does not mean that `save()` would execute the counter. `save()` explicitly compiles `SET`, while `exec()` prioritizes the counter operation.

## **5.6 Counter TTLs are not included**

For a counter with a configured TTL:

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60);

console.log(chain.toCommand());
```

Result:

```js
[
  'INCR',
  'counter:42',
]
```

The returned command does not include:

* A later `EXPIRE` command.
* The `ifNew()` Lua script path.
* The no-script fallback path.
* Any representation of the configured TTL.

`toCommand()` compiles only the primary counter command. It is not a full multi-step execution-plan serializer.

> **Inspection limitation**
>
> For counter-plus-TTL workflows, `toCommand()` does not show every command or script action that `exec()` may perform.

## **5.7 No client capability check**

`toCommand()` does not call the internal client assertion.

A chain can therefore compile successfully even when its retained client does not implement `sendCommand()`:

```js
import { KeyMutationChain } from 'rawnode-redis';

const chain = new KeyMutationChain(
  {},
  'example',
);

const command = chain
  .text('value')
  .toCommand();

console.log(command);
```

This succeeds locally:

```js
[
  'SET',
  'example',
  'value',
]
```

A later execution attempt would fail because the client lacks `sendCommand()`.

## **5.8 What compilation does not validate**

`toCommand()` does not prove that:

* The current client can encode every argument.
* The client permits the command under its command policy.
* A connection is available.
* Redis supports the selected options.
* Redis will accept the key or value.
* The command will be routed to the intended node.
* The command will succeed.
* The resulting reply has any particular shape.

It only compiles current chain state.

---

# **6. `command()`**

## **6.1 Signature**

```js
command()
```

`command()` directly returns:

```js
this.toCommand()
```

It has exactly the same:

* Selection precedence.
* Return type.
* allocation behavior.
* synchronous failures.
* absence of Redis I/O.
* reference-sharing characteristics.

```js
const chain = redis
  .chain('profile:42')
  .text('active');

console.log(chain.command());
console.log(chain.toCommand());
```

Both produce equivalent command arrays.

They are separate arrays because the compiler allocates a new array on each call:

```js
const first = chain.command();
const second = chain.command();

console.log(first === second);
// false
```

The arrays can still contain shared key and value references, as documented later in this chapter.

---

# **7. `preview()`**

## **7.1 Signature**

```js
preview(options = {})
```

Expected option shape:

```js
{
  redact?: boolean,
}
```

## **7.2 Classification**

| Property           | Behavior                                                 |
| ------------------ | -------------------------------------------------------- |
| API classification | Public instance API                                      |
| Purpose            | Compile and describe the chain’s primary pending command |
| Redis I/O          | None                                                     |
| Return             | Plain preview object                                     |
| Promise            | No                                                       |
| State mutation     | None                                                     |
| Default redaction  | `chain.options.redact`, normally `true`                  |
| Stability          | Public                                                   |

## **7.3 Exact return shape**

```js
{
  key,
  slot,
  command,
  args,
  redacted,
}
```

| Field      | Type / shape                    | Meaning                                   |
| ---------- | ------------------------------- | ----------------------------------------- |
| `key`      | Original key value or reference | The chain’s associated key                |
| `slot`     | Number                          | Result of `chain.slot()`                  |
| `command`  | String                          | Uppercase command name                    |
| `args`     | Array                           | Redacted or unredacted command-array copy |
| `redacted` | Boolean                         | Whether redaction was selected            |

The preview implementation first compiles through `toCommand()`, applies the redaction decision, calculates the key slot, and returns the structured object. 

## **7.4 Default redaction**

The constructor’s normalized `redact` option defaults to `true`.

```js
const preview = redis
  .chain('profile:42')
  .text('private-value')
  .preview();

console.log(preview);
```

Shape:

```js
{
  key: 'profile:42',
  slot: 1234, // Example shape; actual slot is calculated.
  command: 'SET',
  args: [
    'SET',
    'profile:42',
    '[redacted]',
  ],
  redacted: true,
}
```

The exact slot depends on the key.

## **7.5 Per-call override**

The per-call decision uses:

```js
options.redact ?? chain.options.redact
```

Therefore:

| Per-call value | Behavior                    |
| -------------- | --------------------------- |
| Omitted        | Uses `chain.options.redact` |
| `undefined`    | Uses `chain.options.redact` |
| `null`         | Uses `chain.options.redact` |
| `true`         | Enables redaction           |
| `false`        | Disables redaction          |

Example:

```js
const chain = redis
  .chain('profile:42')
  .text('private-value');

const safe = chain.preview();

const unsafe = chain.preview({
  redact: false,
});

console.log(safe.args);
// ['SET', 'profile:42', '[redacted]']

console.log(unsafe.args);
// ['SET', 'profile:42', 'private-value']
```

> **Sensitive-data warning**
>
> `preview({ redact: false })` exposes the prepared value in the returned command array. Do not write an unredacted preview to logs, traces, metrics labels, exception messages, or telemetry unless exposing that value is explicitly acceptable.

## **7.6 Chain-level redaction default**

A chain can disable preview redaction through its constructor options:

```js
const chain = redis.chain(
  'profile:42',
  {
    redact: false,
  },
);

const preview = chain
  .text('visible-in-preview')
  .preview();
```

The preview is unredacted unless a call overrides it:

```js
const protectedPreview = chain.preview({
  redact: true,
});
```

## **7.7 Slot calculation**

`preview()` calls:

```js
this.slot()
```

The chain’s `slot()` method delegates to the imported `calculateSlot()` utility.

The current slot utility:

* Converts the key to bytes.
* Applies Redis Cluster hash-tag selection.
* Computes CRC16/XMODEM.
* Applies the Redis Cluster slot mask.
* Can throw `RedisSlotError` for utility-level validation failures. 

`preview()` does not catch those errors.

It also does not use the chain’s `_safeSlot()` helper. `_safeSlot()` is reserved for callback payloads where slot failures are intentionally suppressed.

> **Routing boundary**
>
> The `slot` property is diagnostic information. Calculating it does not select a Redis node, inspect topology, refresh slot ownership, or route the command.

## **7.8 Preview compilation precedence**

Because `preview()` calls `toCommand()`, operation state has the same priority:

```js
const preview = redis
  .chain('counter:42')
  .text('pending-set-value')
  .incrBy(5)
  .preview();
```

Result shape:

```js
{
  key: 'counter:42',
  slot: 1234,
  command: 'INCRBY',
  args: [
    'INCRBY',
    'counter:42',
    5,
  ],
  redacted: true,
}
```

The pending `SET` value does not appear because the counter operation is the compiled command.

The amount `5` remains visible because the chain’s redactor does not redact counter arguments.

---

# **8. Redaction Rules**

The chain uses a private `redactCommand()` helper.

It creates a shallow array copy and replaces selected value positions. 

## **8.1 Redaction matrix**

| Command          | Redacted positions                         | Preserved positions                  |
| ---------------- | ------------------------------------------ | ------------------------------------ |
| `SET`            | Value at index `2`                         | Key, TTL, condition, `GET`           |
| `HSET`           | Values at indexes `3`, `5`, `7`, and so on | Key and field names                  |
| `APPEND`         | Appended value at index `2`                | Key                                  |
| `SETRANGE`       | Replacement value at index `3`             | Key and offset                       |
| Counter commands | None                                       | Key and amount                       |
| Other commands   | None                                       | Entire command array remains visible |

The replacement text is exactly:

```txt
[redacted]
```

## **8.2 Public-preview applicability**

`preview()` can only inspect commands generated by `toCommand()`:

* A compiled `SET`.
* A configured counter operation.

It cannot preview an immediate `HSET`, `APPEND`, or `SETRANGE` call because those methods execute immediately and do not become pending chain state.

The same internal redactor is also used for execution callback payloads. In that separate observability path, immediate `HSET`, `APPEND`, and `SETRANGE` values can be redacted. Callback behavior is documented fully in Chapter 12.

## **8.3 What redaction does not hide**

The redactor does not hide:

* Redis keys.
* Hash tags embedded in keys.
* Command names.
* TTL values.
* Absolute expiration timestamps.
* `NX`, `XX`, `GET`, or `KEEPTTL`.
* Hash field names.
* Counter amounts.
* Range indexes and offsets.
* Cluster slot numbers.
* Arbitrary arguments of unrecognized commands.

A key such as:

```txt
session:{tenant-42}:secret-name
```

remains visible in:

* `preview.key`
* `preview.args`
* slot diagnostics
* observer callback payloads

## **8.4 Redaction is positional, not semantic**

The implementation does not inspect values for:

* Passwords.
* Tokens.
* API keys.
* Personal data.
* Credit-card-like patterns.
* Authentication strings.
* Nested secret properties.

It only replaces known command positions.

Redaction must therefore not be treated as a complete secret-detection system.

## **8.5 Redacted values are not transformed in chain state**

Redaction modifies only the returned preview array.

```js
const chain = redis
  .chain('example')
  .text('original');

const preview = chain.preview();

console.log(preview.args[2]);
// '[redacted]'

console.log(chain.toCommand()[2]);
// 'original'
```

The pending value remains unchanged.

---

# **9. `dryRun()`**

## **9.1 Signature**

```js
dryRun(options = {})
```

`dryRun()` directly delegates to:

```js
this.preview(options)
```

It therefore returns the same preview shape and has the same:

* Redaction rules.
* Slot calculation.
* operation precedence.
* synchronous compilation failures.
* slot-calculation failures.
* shallow-copy behavior.

```js
const result = redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .dryRun();

console.log(result.command);
// 'SET'
```

## **9.2 What “dry run” means here**

In this module, “dry run” means:

```txt
compile and inspect locally
```

It does not mean:

* Submit to Redis without committing.
* Execute inside a transaction that is later discarded.
* Validate the command against Redis.
* Ask Redis to parse the command.
* Predict a server reply.
* Check key existence.
* Check permissions.
* Verify cluster routing.

No Redis command is sent.

---

# **10. `debug()`**

## **10.1 Signature**

```js
debug()
```

`debug()` returns:

```js
this.preview({
  redact: true,
})
```

It always requests redaction, even when the chain was constructed with:

```js
{
  redact: false,
}
```

Example:

```js
const chain = redis
  .chain('profile:42', {
    redact: false,
  })
  .text('private-value');

console.log(chain.preview().args);
// ['SET', 'profile:42', 'private-value']

console.log(chain.debug().args);
// ['SET', 'profile:42', '[redacted]']
```

## **10.2 `debug()` does not write output**

Despite its name, `debug()` does not:

* Call `console.log()`.
* Invoke a logger.
* Emit a callback.
* Execute Redis I/O.
* Persist diagnostic information.

It returns a forced-redaction preview object. The caller decides whether and where to display it.

---

# **11. Command-Array Copy and Reference Semantics**

Compilation and previewing create new top-level arrays, but they do not universally deep-clone their contents.

## **11.1 New array on every compilation**

```js
const chain = redis
  .chain('example')
  .text('value');

const first = chain.toCommand();
const second = chain.toCommand();

console.log(first === second);
// false
```

Changing a top-level item in one returned array does not rewrite chain state:

```js
first[0] = 'GET';

console.log(chain.toCommand()[0]);
// 'SET'
```

## **11.2 Keys remain shared**

The command array contains `this.key` directly.

For a string key, this is not operationally significant because strings are immutable.

For a Buffer key, the same Buffer object is returned:

```js
const key = Buffer.from('profile:42');

const chain = redis
  .chain(key)
  .text('active');

const command = chain.toCommand();

console.log(command[1] === key);
// true
```

Mutating that Buffer changes the key retained by the chain.

The `key` field of a preview also contains the same key reference.

## **11.3 Raw object values remain shared**

```js
const value = {
  status: 'pending',
};

const chain = redis
  .chain('job:42')
  .data(value);

const command = chain.toCommand();

console.log(command[2] === value);
// true
```

Mutating the object through the returned command affects the pending value:

```js
command[2].status = 'ready';

console.log(chain.toCommand()[2].status);
// 'ready'
```

## **11.4 Buffer values remain shared in compiled commands**

A pending Buffer is inserted directly into each compiled command:

```js
const value = Buffer.from([1, 2, 3]);

const chain = redis
  .chain('binary:42')
  .buffer(value);

const command = chain.toCommand();

console.log(command[2] === value);
// true
```

An unredacted preview also shares that Buffer:

```js
const preview = chain.preview({
  redact: false,
});

preview.args[2][0] = 9;

console.log(chain.toCommand()[2][0]);
// 9
```

A redacted preview replaces the value position and therefore does not expose the pending Buffer through `args`.

## **11.5 Preview copies are shallow**

Both branches allocate a new top-level array:

```js
redactCommand(command)
command.slice()
```

However:

* Keys remain shared.
* Unredacted object values remain shared.
* Unredacted Buffers remain shared.
* Nested references inside arrays remain shared.
* Non-redacted arguments remain shared when they are objects.

Treat returned command and preview arrays as read-only inspection results unless their reference-sharing implications are understood.

---

# **12. `clone()`**

## **12.1 Signature**

```js
clone()
```

## **12.2 Classification**

| Property               | Behavior                                          |
| ---------------------- | ------------------------------------------------- |
| API classification     | Public instance API                               |
| Purpose                | Create a new chain initialized from current state |
| Redis I/O              | None                                              |
| Return                 | New `KeyMutationChain`                            |
| Current chain mutation | None                                              |
| Deep copy              | No                                                |
| Metrics copy           | No                                                |
| Stability              | Public                                            |

## **12.3 Construction process**

`clone()` begins by constructing another chain:

```js
new KeyMutationChain(
  this.client,
  this.key,
  this.options,
)
```

This means the clone:

* Retains the same client reference.
* Retains the same key value or key reference.
* Re-normalizes the current options into a new options object.
* Revalidates the key through the constructor.
* Allocates a fresh metrics object when normalized metrics are enabled.
* Starts with constructor defaults before fluent state is copied.

It then copies the current fluent state onto the new instance. 

## **12.4 State-copy matrix**

| State or property               | Clone behavior                         |
| ------------------------------- | -------------------------------------- |
| `client`                        | Same reference                         |
| String key                      | Same immutable string value            |
| Buffer key                      | Same Buffer reference                  |
| `Uint8Array` key                | Same view reference                    |
| `ArrayBuffer` key               | Same ArrayBuffer reference             |
| Normalized options object       | New normalized object                  |
| `observer` option               | Same function/object reference         |
| Missing-value sentinel          | Retained as missing state              |
| Primitive pending value         | Copied by value                        |
| Pending Buffer value            | New Buffer copy                        |
| Pending array value             | New shallow array                      |
| Arbitrary pending object        | Same reference                         |
| Raw `Uint8Array` pending value  | Same reference                         |
| Raw `ArrayBuffer` pending value | Same reference                         |
| Serializer marker               | Copied                                 |
| GET parsing mode                | Copied                                 |
| TTL object                      | New shallow object                     |
| Condition                       | Copied                                 |
| Old-value flag                  | Copied                                 |
| Operation object                | New shallow object                     |
| Operation argument array        | New shallow array                      |
| `ifNew` flag                    | Copied                                 |
| Metrics counters                | Not copied                             |
| Existing chain callback history | Not applicable; no history is retained |

## **12.5 Clone independence**

Ordinary fluent-state changes on a clone do not modify the original:

```js
const base = redis
  .chain('session:42')
  .text('active')
  .ex(60);

const createOnly = base
  .clone()
  .nx();

const updateOnly = base
  .clone()
  .xx();

console.log(base.toCommand());
// ['SET', 'session:42', 'active', 'EX', 60]

console.log(createOnly.toCommand());
// ['SET', 'session:42', 'active', 'EX', 60, 'NX']

console.log(updateOnly.toCommand());
// ['SET', 'session:42', 'active', 'EX', 60, 'XX']
```

Each clone receives a separate:

* TTL record.
* condition field.
* old-value flag.
* counter-operation record.
* operation argument array.
* `ifNew` flag.

## **12.6 Buffer values are copied**

```js
const source = Buffer.from([1, 2, 3]);

const original = redis
  .chain('binary:42')
  .buffer(source);

const copy = original.clone();

const originalValue = original.toCommand()[2];
const copiedValue = copy.toCommand()[2];

console.log(originalValue === copiedValue);
// false

copiedValue[0] = 9;

console.log(original.toCommand()[2][0]);
// 1
```

This Buffer-copy behavior is implemented with:

```js
Buffer.from(value)
```

## **12.7 Arrays are shallow-copied**

```js
const nested = {
  active: true,
};

const source = [
  nested,
];

const original = redis
  .chain('example')
  .data(source);

const copy = original.clone();

const originalArray = original.toCommand()[2];
const copiedArray = copy.toCommand()[2];

console.log(originalArray === copiedArray);
// false

console.log(originalArray[0] === copiedArray[0]);
// true
```

The outer array is independent, but nested objects remain shared.

## **12.8 Arbitrary objects remain shared**

```js
const value = {
  status: 'pending',
};

const original = redis
  .chain('job:42')
  .data(value);

const copy = original.clone();

console.log(
  original.toCommand()[2] ===
  copy.toCommand()[2],
);
// true
```

Mutating the shared object affects both chains.

`clone()` does not use:

* `structuredClone()`.
* JSON serialization.
* recursive object copying.
* prototype-preserving deep cloning.

## **12.9 Binary-builder distinction**

There is a meaningful difference between these two paths:

```js
chain.data(uint8Array);
```

and:

```js
chain.buffer(uint8Array);
```

`data(uint8Array)` retains the raw `Uint8Array`. Because arbitrary objects are shared by `safeCloneValue()`, the clone shares that same typed-array view.

`buffer(uint8Array)` first converts the input into a Buffer view. Because pending Buffers are copied during cloning, the clone receives a separate Buffer containing the current bytes.

## **12.10 Keys are not copied**

Even though pending Buffer values are copied, Buffer keys are not.

```js
const key = Buffer.from('profile:42');

const original = redis
  .chain(key)
  .text('active');

const copy = original.clone();

console.log(original.key === copy.key);
// true
```

A later key-buffer mutation affects both chains.

## **12.11 Metrics begin independently**

When metrics are enabled:

```js
const original = redis.chain(
  'example',
  {
    metrics: true,
  },
);

const copy = original.clone();
```

The clone’s metric storage is allocated by its constructor. Existing counts from `original` are not copied.

Conceptually:

```txt
original metrics:
  commands: 12
  successes: 11
  errors: 1

clone metrics:
  commands: 0
  successes: 0
  errors: 0
  validationErrors: 0
```

The fluent state is copied, but the operational history is not.

## **12.12 Options are re-normalized**

The clone does not reuse the same `options` object:

```js
const copy = original.clone();

console.log(copy.options === original.options);
// false
```

Primitive option values are normalized into a new object.

An observer function or observer object remains the same reference because `normalizeOptions()` retains `opts.observer`.

> **Visible-but-unstable option mutation**
>
> Because `chain.options` is mutable at runtime, direct changes made before `clone()` can influence the clone’s newly normalized options. Direct mutation of this visible property should not be treated as a stable configuration API.

## **12.13 Key validation occurs again**

The new constructor validates the retained key.

Under normal public use, the original chain already has a valid key. However, `key` is runtime-visible and mutable. If application code replaces it with an invalid type before cloning:

```js
chain.key = 42;
chain.clone();
```

`clone()` throws `CHAIN_INVALID_KEY` synchronously.

No Redis command is sent.

---

# **13. `reset()`**

## **13.1 Signature**

```js
reset()
```

## **13.2 Classification**

| Property           | Behavior                            |
| ------------------ | ----------------------------------- |
| API classification | Public instance API                 |
| Purpose            | Clear current fluent mutation state |
| Redis I/O          | None                                |
| Return             | Same chain                          |
| Creates new chain  | No                                  |
| Clears metrics     | No                                  |
| Closes client      | No                                  |
| Stability          | Public                              |

## **13.3 Cleared state**

`reset()` clears:

| State             | Value after reset      |
| ----------------- | ---------------------- |
| Pending value     | Missing-value sentinel |
| TTL               | `null`                 |
| Condition         | `null`                 |
| Old-value flag    | `false`                |
| Counter operation | `null`                 |
| `ifNew` flag      | `false`                |

It restores these two fields from normalized options:

| State             | Reset baseline                                               |
| ----------------- | ------------------------------------------------------------ |
| Serializer marker | `'json'` when `options.json` is true, otherwise `'raw'`      |
| GET parsing mode  | `'json'` when `options.parseJson` is true, otherwise `'raw'` |

The method then returns `this`. 

## **13.4 Retained state**

`reset()` retains:

* The client reference.
* The key value or key reference.
* The normalized options object.
* The observer reference.
* Existing metric counts.
* Runtime mutations made directly to visible properties.
* Client-side listeners.

```txt
reset()
  │
  ├── value          cleared
  ├── TTL            cleared
  ├── condition      cleared
  ├── GET-old flag   cleared
  ├── operation      cleared
  ├── ifNew          cleared
  │
  ├── client         retained
  ├── key            retained
  ├── options        retained
  └── metrics        retained
```

## **13.5 Chainability**

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .nx();

const returned = chain.reset();

console.log(returned === chain);
// true
```

The same object can immediately be reconfigured:

```js
chain
  .text('inactive')
  .xx();

console.log(chain.toCommand());
```

Result:

```js
[
  'SET',
  'profile:42',
  'inactive',
  'XX',
]
```

The earlier value, TTL, and `NX` condition are gone.

## **13.6 Parsing-mode restoration**

Consider a chain whose constructor did not enable JSON parsing:

```js
const chain = redis
  .chain('profile:42')
  .asJson();
```

Its current parsing mode is JSON.

After:

```js
chain.reset();
```

the parsing mode returns to raw because the normalized constructor option was:

```js
parseJson: false
```

By contrast:

```js
const chain = redis.chain(
  'profile:42',
  {
    parseJson: true,
  },
);
```

Calling `reset()` on this chain restores JSON parsing mode.

## **13.7 No pending command after reset**

A reset chain has neither a pending value nor a pending operation:

```js
const chain = redis
  .chain('example')
  .text('value')
  .reset();

chain.toCommand();
```

This throws synchronously:

```txt
code: CHAIN_MISSING_VALUE
```

A new value or operation must be configured before compilation:

```js
chain
  .incr()
  .toCommand();
```

Result:

```js
[
  'INCR',
  'example',
]
```

## **13.8 Metrics are preserved**

```js
const chain = redis.chain(
  'example',
  {
    metrics: true,
  },
);

const before = chain.metrics();

chain.reset();

const after = chain.metrics();
```

`reset()` does not zero:

```txt
commands
successes
errors
validationErrors
```

Metric reset is not implemented as part of `KeyMutationChain.reset()`.

## **13.9 Reset releases the pending value reference**

When a pending raw object is cleared, the chain no longer directly retains it through `_value`.

```js
let payload = {
  large: true,
};

const chain = redis
  .chain('example')
  .data(payload);

chain.reset();
payload = null;
```

This can make the value eligible for garbage collection when no other references remain.

The module does not force garbage collection, and other references may still exist through:

* Application variables.
* Compiled command arrays.
* Unredacted preview objects.
* Cloned chains.
* Nested shared objects.
* Client-side queues after execution.

---

# **14. `clone()` Versus `reset()`**

| Requirement                                      | Preferred API | Reason                                           |
| ------------------------------------------------ | ------------- | ------------------------------------------------ |
| Create several variants from one configured base | `clone()`     | Each variant gets separate fluent-state fields   |
| Reuse the same object for a new command          | `reset()`     | Clears mutation state and returns the same chain |
| Preserve the original pending command            | `clone()`     | Original remains unchanged                       |
| Drop the current pending value reference         | `reset()`     | Clears `_value`                                  |
| Carry current parsing mode into another chain    | `clone()`     | Copies current `_parse`                          |
| Return parsing mode to constructor baseline      | `reset()`     | Rebuilds `_parse` from normalized options        |
| Start fresh metrics for a copied chain           | `clone()`     | New constructor creates fresh metrics            |
| Clear existing metrics                           | Neither       | No chain metric-reset API exists                 |
| Deep-copy an arbitrary object value              | Neither       | Application must prepare an independent value    |
| Create a new client or socket                    | Neither       | Both retain the existing client                  |

## **14.1 Base-chain branching**

```js
const base = redis
  .chain('cache:item:42')
  .ex(300);

const rawVariant = base
  .clone()
  .text('raw')
  .nx();

const jsonVariant = base
  .clone()
  .json({
    state: 'ready',
  })
  .xx();
```

The base retains only its TTL. Each clone receives independent value and condition state.

## **14.2 Reusing one chain**

```js
const chain = redis.chain('status:42');

await chain
  .text('starting')
  .save();

await chain
  .reset()
  .text('ready')
  .ex(60)
  .save();
```

`reset()` is necessary here because successful execution does not automatically clear the first pending value.

---

# **15. Inspection Error Behavior**

| Method        | Possible failure                      | Failure form                          | Redis I/O before failure |
| ------------- | ------------------------------------- | ------------------------------------- | -----------------------: |
| `toCommand()` | No operation and no pending SET value | Synchronous `CHAIN_MISSING_VALUE`     |                       No |
| `command()`   | Same as `toCommand()`                 | Synchronous chain error               |                       No |
| `preview()`   | Command compilation failure           | Synchronous chain error               |                       No |
| `preview()`   | Slot utility failure                  | Synchronous adjacent `RedisSlotError` |                       No |
| `dryRun()`    | Same as `preview()`                   | Synchronous error                     |                       No |
| `debug()`     | Same as forced-redaction `preview()`  | Synchronous error                     |                       No |
| `clone()`     | Revalidated key is invalid            | Synchronous `CHAIN_INVALID_KEY`       |                       No |
| `reset()`     | No ordinary validation path           | Returns chain                         |                       No |

## **15.1 Validation metrics and callbacks**

Compilation errors created through the chain’s internal structured-error helper can:

* Increment `validationErrors` when metrics are enabled.
* Invoke the optional `chain:validation-error` callback path.

This can occur even though no Redis command is sent.

Slot errors originating directly from `calculateSlot()` are not converted into `KeyMutationChainError` by `preview()`.

## **15.2 Invalid preview argument**

`preview()` expects an options object.

Passing `null` as the complete argument causes ordinary JavaScript property access to fail when the method reads:

```js
options.redact
```

That native failure is not wrapped as `KeyMutationChainError`.

Use:

```js
preview()
preview({})
preview({ redact: true })
preview({ redact: false })
```

---

# **16. Redis Request and Reply Separation**

These APIs are local inspection and state-management methods.

| Layer                      | Behavior                                                            |
| -------------------------- | ------------------------------------------------------------------- |
| RawNode Redis chain sends  | Nothing                                                             |
| Redis normally replies     | Not applicable                                                      |
| Chain exposes              | Command arrays, preview objects, a cloned chain, or the reset chain |
| Client connection required | No                                                                  |
| Redis server required      | No                                                                  |

`toCommand()`, `preview()`, `clone()`, and `reset()` can be used in unit tests without a reachable Redis server.

A compatible client is required only when a later execution method is called.

---

# **17. Source-Valid Inspection Example**

The current package entrypoint re-exports `KeyMutationChain`. 

```js
import { KeyMutationChain } from 'rawnode-redis';

const client = {
  async sendCommand(args) {
    return args;
  },
};

const base = new KeyMutationChain(
  client,
  'profile:{42}',
  {
    redact: true,
    metrics: true,
  },
)
  .json({
    active: true,
    role: 'member',
  })
  .ex(60);

const preview = base.preview();

console.log(preview.command);
// 'SET'

console.log(preview.args);
// [
//   'SET',
//   'profile:{42}',
//   '[redacted]',
//   'EX',
//   60,
// ]

console.log(Number.isInteger(preview.slot));
// true

const createOnly = base
  .clone()
  .nx();

console.log(createOnly.toCommand());
// [
//   'SET',
//   'profile:{42}',
//   '{"active":true,"role":"member"}',
//   'EX',
//   60,
//   'NX',
// ]

base.reset();

console.log(base.metrics());
// Fresh or accumulated chain-local counters remain present.
```

No call in this example executes Redis I/O.

---

# **18. Performance and Allocation Characteristics**

## **18.1 `toCommand()`**

`toCommand()` allocates a new command array.

For `SET`, array size depends on the configured options.

For a counter operation, it allocates:

```js
[
  operationName,
  key,
  ...operationArguments,
]
```

The method does not encode RESP bytes.

## **18.2 `preview()`**

A preview call performs:

1. Command compilation.
2. One shallow command-array copy.
3. One preview-object allocation.
4. Cluster slot calculation.

Slot calculation processes the key bytes and is linear in the number of bytes selected for hashing.

For string keys, the current slot utility first creates a Buffer representation. Buffer and byte-view keys can be processed through Buffer views as implemented by the slot utility.

## **18.3 Redaction**

Redaction allocates a shallow array copy and replaces selected entries.

It does not:

* Recursively copy nested objects.
* Scan strings for secrets.
* Traverse stored values.
* Serialize the command.

## **18.4 `clone()`**

`clone()` allocates:

* A new `KeyMutationChain`.
* A new normalized options object.
* A new metrics object when enabled.
* A Buffer copy for a pending Buffer value.
* A shallow copy for a pending array.
* A new TTL record when TTL exists.
* A new operation record and argument array when an operation exists.

Arbitrary objects are not copied.

## **18.5 `reset()`**

`reset()` performs a fixed set of field assignments.

It does not allocate a new chain, replace the options object, or recreate metrics.

> No benchmark result is established by this module. Measure chain construction, command compilation, preview generation, slot calculation, clone allocation, retained-value memory, and event-loop delay in the deployment environment.

---

# **19. Security and Operational Guidance**

## **19.1 Keep redaction enabled for diagnostics**

The default `redact: true` setting should be preserved when preview objects can enter:

* Application logs.
* Error reports.
* Test snapshots.
* Distributed traces.
* Support bundles.
* Metrics metadata.

## **19.2 Treat keys as potentially sensitive**

Keys are never redacted.

Do not assume that value redaction hides:

* Tenant identifiers.
* User identifiers.
* Email addresses embedded in keys.
* Hash-tag contents.
* Namespace structure.
* Internal resource identifiers.

## **19.3 Do not treat `debug()` as complete sanitization**

`debug()` forces the chain’s positional redaction, but keys and non-value arguments remain visible.

It is safer than an unredacted preview, not universally secret-free.

## **19.4 Avoid mutating inspection results**

Because keys and some values remain shared by reference, mutation through:

* `toCommand()`
* `command()`
* `preview({ redact: false })`

can alter data observed by later compilation or execution.

Treat inspection results as read-only.

## **19.5 Prepare independent objects before cloning**

When independent object state is required:

```js
const independentValue = {
  ...sourceValue,
};
```

or another application-selected copy strategy should be applied before passing it to the chain.

`clone()` itself does not establish deep object isolation.

## **19.6 Do not use previews as execution guarantees**

A valid preview does not guarantee:

* Client readiness.
* Redis availability.
* Redis option compatibility.
* Permission to run the command.
* Successful command encoding.
* Successful routing.
* Successful execution.

---

# **20. Inspection and Reuse Invariants**

| Invariant                                                   | Confirmed behavior |
| ----------------------------------------------------------- | ------------------ |
| `toCommand()` executes Redis I/O                            | No                 |
| `command()` differs from `toCommand()`                      | No                 |
| Every compilation returns the same array object             | No                 |
| Returned command arrays are frozen                          | No                 |
| Returned command arrays are deep copies                     | No                 |
| Operation state takes precedence in `toCommand()`           | Yes                |
| Counter TTL execution is fully represented by `toCommand()` | No                 |
| `preview()` calls `toCommand()`                             | Yes                |
| `preview()` computes a Redis Cluster slot                   | Yes                |
| Slot calculation routes the command                         | No                 |
| Preview redaction defaults to enabled                       | Yes                |
| Per-call `redact: false` exposes the prepared value         | Yes                |
| `debug()` always forces redaction                           | Yes                |
| `debug()` writes to a logger                                | No                 |
| `dryRun()` contacts Redis                                   | No                 |
| `dryRun()` predicts a Redis reply                           | No                 |
| Redaction hides Redis keys                                  | No                 |
| Counter amounts are redacted                                | No                 |
| `clone()` returns the same chain                            | No                 |
| `clone()` copies pending Buffer values                      | Yes                |
| `clone()` copies Buffer keys                                | No                 |
| `clone()` deep-copies arbitrary objects                     | No                 |
| `clone()` shallow-copies arrays                             | Yes                |
| Nested objects in cloned arrays remain shared               | Yes                |
| A raw `Uint8Array` value is copied by `clone()`             | No                 |
| A Buffer prepared through `buffer()` is copied by `clone()` | Yes                |
| Clone metric counts inherit the original counts             | No                 |
| Clone options use the same options-object identity          | No                 |
| Clone observer objects/functions remain shared              | Yes                |
| `reset()` returns the same chain                            | Yes                |
| `reset()` clears the pending value                          | Yes                |
| `reset()` clears TTL and condition state                    | Yes                |
| `reset()` clears counter-operation state                    | Yes                |
| `reset()` clears metric counts                              | No                 |
| `reset()` clears the client or key                          | No                 |
| `reset()` closes sockets or workers                         | No                 |
| Terminal execution automatically calls `reset()`            | No                 |
| A reset chain can immediately compile without new state     | No                 |
| No chain-specific disposal is required                      | Yes                |

Reply: “Begin Chapter 7” to continue.
