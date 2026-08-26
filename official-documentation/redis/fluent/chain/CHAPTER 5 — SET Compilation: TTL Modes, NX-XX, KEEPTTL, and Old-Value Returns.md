# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 5 — SET Compilation: TTL Modes, NX/XX, KEEPTTL, and Old-Value Returns**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/index.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`, `src/redis/core/parser.js`, `package.json`
> Source status: Current source verified for this chapter. 

# **1. Chapter Scope**

This chapter documents the chain’s `SET` builder and compiler:

* The value requirement.
* Exact command-array ordering.
* Relative and absolute expiration modes.
* `KEEPTTL`.
* `NX` and `XX`.
* The context-sensitive `exists()` method.
* Old-value returns through `SET GET`.
* Builder conflicts and replacement rules.
* `toCommand()`, `save()`, and `exec()` behavior for pending `SET` state.
* RawNode result pass-through and external Redis reply semantics.
* Synchronous builder errors versus Promise rejections.

The relevant public methods are:

```js
expire(seconds)
ex(seconds)

expireMs(ms)
px(ms)

expireAt(timestampSeconds)
exAt(timestampSeconds)

expireAtMs(timestampMs)
pxAt(timestampMs)

keepTTL()

notExists()
nx()
exists()
xx()

getOld()
returnOld()

toCommand()
command()
save()
exec()
```

Value preparation itself was documented in Chapter 4. Command inspection, preview redaction, cloning, and reset behavior are covered in Chapter 6.

---

# **2. SET Compilation at a Glance**

A `KeyMutationChain` stores one pending value and optional `SET` modifiers.

```txt
data / json / buffer / text / number
                    │
                    ▼
             pending value
                    │
                    ├── expiration
                    │     EX
                    │     PX
                    │     EXAT
                    │     PXAT
                    │     KEEPTTL
                    │
                    ├── condition
                    │     NX
                    │     XX
                    │
                    └── old-value return
                          GET
                           │
                           ▼
                 _compileSetCommand()
                           │
                           ▼
SET key value [expiration] [condition] [GET]
                           │
             ┌─────────────┴─────────────┐
             ▼                           ▼
        toCommand()                    save()
        no Redis I/O                      │
                                          ▼
                              client.sendCommand(args)
```

The compiler emits options in this exact order:

```txt
1. SET
2. key
3. value
4. expiration option, when configured
5. NX or XX, when configured
6. GET, when enabled
```

The resulting shape is:

```txt
SET key value
    [EX seconds | PX milliseconds | EXAT unix-seconds | PXAT unix-ms | KEEPTTL]
    [NX | XX]
    [GET]
```

This ordering is fixed by the chain’s implementation. The chain does not dynamically reorder options according to the order in which builder methods were called. 

---

# **3. SET Builder API Matrix**

All builders in this table are synchronous, mutate the existing chain, and return the same `KeyMutationChain` after successful validation.

| Method                       | Alias / role                           | State configured                            | Compiled token(s)                 | Returns          |
| ---------------------------- | -------------------------------------- | ------------------------------------------- | --------------------------------- | ---------------- |
| `expire(seconds)`            | Alias for `ex()`                       | Relative seconds                            | `EX seconds`                      | Same chain       |
| `ex(seconds)`                | Canonical seconds builder              | Relative seconds                            | `EX seconds`                      | Same chain       |
| `expireMs(ms)`               | Alias for `px()`                       | Relative milliseconds                       | `PX ms`                           | Same chain       |
| `px(ms)`                     | Canonical millisecond builder          | Relative milliseconds                       | `PX ms`                           | Same chain       |
| `expireAt(timestampSeconds)` | Alias for `exAt()`                     | Absolute Unix seconds                       | `EXAT timestampSeconds`           | Same chain       |
| `exAt(timestampSeconds)`     | Canonical absolute-seconds builder     | Absolute Unix seconds                       | `EXAT timestampSeconds`           | Same chain       |
| `expireAtMs(timestampMs)`    | Alias for `pxAt()`                     | Absolute Unix milliseconds                  | `PXAT timestampMs`                | Same chain       |
| `pxAt(timestampMs)`          | Canonical absolute-millisecond builder | Absolute Unix milliseconds                  | `PXAT timestampMs`                | Same chain       |
| `keepTTL()`                  | TTL-preservation builder               | Preserve current TTL                        | `KEEPTTL`                         | Same chain       |
| `notExists()`                | Alias for `nx()`                       | Create-only condition                       | `NX`                              | Same chain       |
| `nx()`                       | Canonical create-only builder          | Set only when absent                        | `NX`                              | Same chain       |
| `exists()`                   | Context-sensitive                      | Either configures `XX` or executes `EXISTS` | `XX` or separate `EXISTS` command | Chain or Promise |
| `xx()`                       | Update-only builder                    | Set only when present                       | `XX`                              | Same chain       |
| `getOld()`                   | Old-value builder                      | Enables old-value return                    | `GET`                             | Same chain       |
| `returnOld()`                | Alias for `getOld()`                   | Enables old-value return                    | `GET`                             | Same chain       |

The internal TTL and condition constants are **🔒 internal / unstable API**. Applications should use the public methods rather than relying on `_ttl`, `_condition`, `TTL_MODES`, or `CONDITION_MODES`.

---

# **4. Exact SET Compiler Behavior**

The compiler first verifies that a value has been configured.

It then starts with:

```js
[
  'SET',
  chain.key,
  pendingValue,
]
```

It appends expiration state:

```js
['EX', seconds]
['PX', milliseconds]
['EXAT', timestampSeconds]
['PXAT', timestampMs]
['KEEPTTL']
```

It then appends a condition:

```js
'NX'
```

or:

```js
'XX'
```

Finally, it appends:

```js
'GET'
```

when old-value return mode is enabled.

## **4.1 Example compiler outputs**

```js
redis
  .chain('profile:42')
  .text('active')
  .toCommand();
```

Produces:

```js
[
  'SET',
  'profile:42',
  'active',
]
```

---

```js
redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .nx()
  .toCommand();
```

Produces:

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

---

```js
redis
  .chain('profile:42')
  .text('active')
  .px(5000)
  .xx()
  .getOld()
  .toCommand();
```

Produces:

```js
[
  'SET',
  'profile:42',
  'active',
  'PX',
  5000,
  'XX',
  'GET',
]
```

---

```js
redis
  .chain('profile:42')
  .text('active')
  .keepTTL()
  .xx()
  .returnOld()
  .toCommand();
```

Produces:

```js
[
  'SET',
  'profile:42',
  'active',
  'KEEPTTL',
  'XX',
  'GET',
]
```

Builder-call order does not affect compiler order:

```js
const first = redis
  .chain('example')
  .text('value')
  .getOld()
  .nx()
  .ex(60)
  .toCommand();

const second = redis
  .chain('example')
  .text('value')
  .ex(60)
  .nx()
  .getOld()
  .toCommand();
```

Both compile as:

```js
[
  'SET',
  'example',
  'value',
  'EX',
  60,
  'NX',
  'GET',
]
```

---

# **5. The Pending-Value Requirement**

A `SET` command cannot be compiled until one of the value builders has successfully configured `_value`.

Recognized value-setting paths include:

```js
data(value)
value(value)
set(value)
json(value)
buffer(value)
text(value)
number(value)
```

If no value is configured, the compiler creates:

```txt
name: KeyMutationChainError
code: CHAIN_MISSING_VALUE
command: SET
message:
.data(value), .json(value), .text(value), .number(value), or
.buffer(value) must be called before .save().
```

The error message lists the canonical preparation methods but omits the valid `value()` and `set()` aliases.

## **5.1 Synchronous compilation failure**

`toCommand()` is synchronous:

```js
const chain = redis
  .chain('example')
  .ex(60);

try {
  chain.toCommand();
} catch (error) {
  console.error(error.code);
  // CHAIN_MISSING_VALUE
}
```

## **5.2 Promise rejection through `save()`**

`save()` is declared `async`. The same compiler failure therefore becomes a rejected Promise:

```js
const chain = redis
  .chain('example')
  .ex(60);

try {
  await chain.save();
} catch (error) {
  console.error(error.code);
  // CHAIN_MISSING_VALUE
}
```

No Redis command is submitted in either case.

## **5.3 Explicit `undefined` is not “missing”**

The compiler checks the private missing-value sentinel rather than checking:

```js
value === undefined
```

Therefore, a chain configured with:

```js
{
  allowUndefined: true
}
```

can compile an explicit `undefined`:

```js
const chain = redis
  .chain('example', {
    allowUndefined: true,
  })
  .data(undefined);

console.log(chain.toCommand());
// ['SET', 'example', undefined]
```

The current standard RawNode Redis encoder rejects that argument later with `RESP_ENCODER_UNDEFINED_ARGUMENT`, wrapped by the client as `REDIS_COMMAND_ENCODE_FAILED`. Compilation success is therefore not proof that the standard client can encode the pending value. 

---

# **6. TTL Validation Model**

The four numeric TTL builders use the same conversion and validation rule:

```js
const n = Number(value);

Number.isSafeInteger(n) && n > 0
```

The accepted result must therefore be a **positive safe integer after JavaScript numeric conversion**.

## **6.1 Validation matrix**

| Input                                | Result                                        |
| ------------------------------------ | --------------------------------------------- |
| `60`                                 | Accepted                                      |
| `'60'`                               | Accepted as `60`                              |
| `1`                                  | Accepted                                      |
| `Number.MAX_SAFE_INTEGER`            | Accepted                                      |
| `0`                                  | Rejected                                      |
| `-1`                                 | Rejected                                      |
| `1.5`                                | Rejected                                      |
| `'1.5'`                              | Rejected                                      |
| `NaN`                                | Rejected                                      |
| `Infinity`                           | Rejected                                      |
| `Number.MAX_SAFE_INTEGER + 1`        | Rejected                                      |
| Non-numeric string                   | Rejected                                      |
| A value whose `Number(value)` throws | Original coercion error escapes synchronously |

The chain does not require that the original input already be a JavaScript number. Numeric strings can pass because conversion occurs first.

## **6.2 Invalid-TTL error shape**

Invalid numeric TTL input produces:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_TTL
option: EX | PX | EXAT | PXAT
detail: { value: originalInput }
message: "<MODE> must be a positive integer."
```

Example:

```js
try {
  redis
    .chain('example')
    .ex(0);
} catch (error) {
  console.error({
    code: error.code,
    option: error.option,
    detail: error.detail,
  });
}
```

Produces a shape equivalent to:

```js
{
  code: 'CHAIN_INVALID_TTL',
  option: 'EX',
  detail: {
    value: 0,
  },
}
```

## **6.3 Observability nuance**

Numeric TTL validation is performed by the module-level `toInteger()` helper. That helper constructs `KeyMutationChainError` directly rather than calling the chain’s `_error()` helper.

Consequently, an invalid numeric TTL:

* Throws synchronously.
* Does not alter the existing TTL state.
* Does not contact Redis.
* Does not increment the chain’s `_metrics.validationErrors` counter.
* Does not invoke the chain’s `chain:validation-error` callback path.
* Does not set the error’s `command` property to `SET`.

TTL conflicts, by contrast, are created through `_error()` and do participate in chain validation metrics and callbacks when those features are enabled.

---

# **7. Relative Expiration: `EX` and `PX`**

## **7.1 `expire()` and `ex()`**

```js
expire(seconds)
ex(seconds)
```

`expire()` is a direct alias:

```js
expire(seconds) {
  return this.ex(seconds);
}
```

Example:

```js
const command = redis
  .chain('session:42')
  .text('active')
  .ex(120)
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:42',
  'active',
  'EX',
  120,
]
```

The chain validates only that the converted value is a positive safe integer. Redis defines `EX` as relative expiration in seconds. ([Redis][1])

## **7.2 `expireMs()` and `px()`**

```js
expireMs(ms)
px(ms)
```

`expireMs()` is a direct alias:

```js
expireMs(ms) {
  return this.px(ms);
}
```

Example:

```js
const command = redis
  .chain('session:42')
  .text('active')
  .px(1500)
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:42',
  'active',
  'PX',
  1500,
]
```

Redis defines `PX` as relative expiration in milliseconds. ([Redis][1])

---

# **8. Absolute Expiration: `EXAT` and `PXAT`**

## **8.1 `expireAt()` and `exAt()`**

```js
expireAt(timestampSeconds)
exAt(timestampSeconds)
```

`expireAt()` aliases `exAt()`.

```js
const expiresAt =
  Math.floor(Date.now() / 1000) + 300;

const command = redis
  .chain('session:42')
  .text('active')
  .exAt(expiresAt)
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:42',
  'active',
  'EXAT',
  expiresAt,
]
```

Redis defines `EXAT` as a Unix expiration timestamp expressed in seconds. ([Redis][1])

## **8.2 `expireAtMs()` and `pxAt()`**

```js
expireAtMs(timestampMs)
pxAt(timestampMs)
```

`expireAtMs()` aliases `pxAt()`.

```js
const expiresAtMs =
  Date.now() + 300_000;

const command = redis
  .chain('session:42')
  .text('active')
  .pxAt(expiresAtMs)
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:42',
  'active',
  'PXAT',
  expiresAtMs,
]
```

Redis defines `PXAT` as a Unix expiration timestamp expressed in milliseconds. ([Redis][1])

## **8.3 No future-time validation**

The chain does not compare an absolute timestamp with the current time.

For example, this passes local validation as long as the value remains a positive safe integer:

```js
redis
  .chain('example')
  .text('value')
  .exAt(1);
```

The resulting server behavior is **⚠️ external Redis behavior**. The chain does not predict whether the supplied timestamp is current, future, expired, or operationally sensible.

---

# **9. TTL Preservation: `keepTTL()`**

## **9.1 Signature**

```js
keepTTL()
```

`keepTTL()` configures one token:

```txt
KEEPTTL
```

It does not append a numeric argument.

```js
const command = redis
  .chain('session:42')
  .text('updated')
  .keepTTL()
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:42',
  'updated',
  'KEEPTTL',
]
```

Redis documents `KEEPTTL` as retaining the key’s existing time to live. A normal successful `SET` otherwise replaces the value and discards the prior TTL unless a new expiration or `KEEPTTL` is supplied. ([Redis][1])

## **9.2 `KEEPTTL` is part of SET compilation only**

Within this module, `KEEPTTL` can be applied through the compiled `SET` command:

```js
chain.keepTTL().save();
```

It cannot be translated into a standalone expiration command:

```js
chain.keepTTL().applyTTL();
```

`applyTTL()` rejects that state with:

```txt
code: CHAIN_INVALID_TTL
message: KEEPTTL cannot be applied as a standalone TTL command.
option: KEEPTTL
```

The counter-related consequences of this distinction are documented in Chapter 8.

## **9.3 Repeating `keepTTL()`**

Repeating the same mode is accepted:

```js
const chain = redis
  .chain('example')
  .text('value')
  .keepTTL()
  .keepTTL();
```

The resulting command still contains one token:

```js
[
  'SET',
  'example',
  'value',
  'KEEPTTL',
]
```

---

# **10. TTL Replacement and Conflict Rules**

The chain stores at most one TTL mode.

## **10.1 Repeating the same mode replaces its value**

```js
const command = redis
  .chain('example')
  .text('value')
  .ex(30)
  .ex(120)
  .toCommand();
```

Result:

```js
[
  'SET',
  'example',
  'value',
  'EX',
  120,
]
```

The same replacement rule applies to:

```txt
PX
EXAT
PXAT
```

## **10.2 Different modes conflict**

Once one mode is configured, selecting a different one throws synchronously.

```js
redis
  .chain('example')
  .text('value')
  .ex(60)
  .px(5000);
```

Error:

```txt
code: CHAIN_OPTION_CONFLICT
command: SET
option: PX
message: EX conflicts with PX.
```

Other conflicting combinations include:

```js
chain.ex(60).keepTTL();
chain.keepTTL().ex(60);
chain.px(1000).exAt(timestamp);
chain.exAt(timestamp).pxAt(timestampMs);
```

The earlier TTL remains configured after the failed replacement attempt.

```js
const chain = redis
  .chain('example')
  .text('value')
  .ex(60);

try {
  chain.px(5000);
} catch {}

console.log(chain.toCommand());
// ['SET', 'example', 'value', 'EX', 60]
```

## **10.3 TTL compatibility matrix**

| Existing mode | New mode           | Result                   |
| ------------- | ------------------ | ------------------------ |
| None          | Any supported mode | Accepted                 |
| `EX`          | `EX`               | Accepted; value replaced |
| `PX`          | `PX`               | Accepted; value replaced |
| `EXAT`        | `EXAT`             | Accepted; value replaced |
| `PXAT`        | `PXAT`             | Accepted; value replaced |
| `KEEPTTL`     | `KEEPTTL`          | Accepted                 |
| Any mode      | A different mode   | `CHAIN_OPTION_CONFLICT`  |

Redis also treats these expiration choices as mutually exclusive. ([Redis][1])

---

# **11. Create-Only Writes: `NX`**

## **11.1 Signatures**

```js
notExists()
nx()
```

`notExists()` aliases `nx()`.

```js
const command = redis
  .chain('profile:42')
  .text('active')
  .nx()
  .toCommand();
```

Result:

```js
[
  'SET',
  'profile:42',
  'active',
  'NX',
]
```

Redis defines `NX` as setting the key only when the key does not already exist. ([Redis][1])

## **11.2 Repeating NX**

Repeating the same condition is accepted:

```js
const chain = redis
  .chain('example')
  .text('value')
  .nx()
  .notExists();
```

The compiler emits one `NX` token:

```js
[
  'SET',
  'example',
  'value',
  'NX',
]
```

---

# **12. Update-Only Writes: `XX`**

## **12.1 Signature**

```js
xx()
```

Example:

```js
const command = redis
  .chain('profile:42')
  .text('active')
  .xx()
  .toCommand();
```

Result:

```js
[
  'SET',
  'profile:42',
  'active',
  'XX',
]
```

Redis defines `XX` as setting the key only when the key already exists. ([Redis][1])

## **12.2 Repeating XX**

Repeating `xx()` is accepted and still produces one token.

```js
const chain = redis
  .chain('example')
  .text('value')
  .xx()
  .xx();
```

---

# **13. NX and XX Conflicts**

Only one condition can be configured.

```js
redis
  .chain('example')
  .text('value')
  .nx()
  .xx();
```

Produces:

```txt
code: CHAIN_OPTION_CONFLICT
command: SET
option: XX
message: NX conflicts with XX.
```

The reverse order produces:

```txt
message: XX conflicts with NX.
option: NX
```

The earlier condition remains configured after the error.

| Existing condition | New condition | Result                  |
| ------------------ | ------------- | ----------------------- |
| None               | `NX`          | Accepted                |
| None               | `XX`          | Accepted                |
| `NX`               | `NX`          | Accepted                |
| `XX`               | `XX`          | Accepted                |
| `NX`               | `XX`          | `CHAIN_OPTION_CONFLICT` |
| `XX`               | `NX`          | `CHAIN_OPTION_CONFLICT` |

---

# **14. The Context-Sensitive `exists()` Method**

`exists()` has two distinct behaviors.

```js
exists()
```

Its decision is based on whether any `SET` builder state is already present:

```txt
pending value
OR TTL
OR old-value GET flag
OR condition
```

## **14.1 Fresh-chain behavior**

When no `SET` state is present, `exists()` immediately executes:

```js
[
  'EXISTS',
  chain.key,
]
```

and returns a Promise.

```js
const result = await redis
  .chain('profile:42')
  .exists();
```

This is not a `SET` builder call.

## **14.2 SET-builder behavior**

When `SET` state is present, `exists()` aliases `xx()` and returns the same chain.

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .exists();

console.log(chain.toCommand());
```

Result:

```js
[
  'SET',
  'profile:42',
  'active',
  'XX',
]
```

TTL state alone is sufficient to activate builder mode:

```js
const chain = redis
  .chain('profile:42')
  .ex(60)
  .exists()
  .text('active');

console.log(chain.toCommand());
```

Result:

```js
[
  'SET',
  'profile:42',
  'active',
  'EX',
  60,
  'XX',
]
```

## **14.3 Conflict with NX**

Because builder-mode `exists()` calls `xx()`, it conflicts with an existing `NX` condition:

```js
redis
  .chain('profile:42')
  .text('active')
  .nx()
  .exists();
```

Result:

```txt
CHAIN_OPTION_CONFLICT
NX conflicts with XX.
```

## **14.4 Operation state is not part of the test**

A pending counter operation alone does not activate the `XX` builder branch:

```js
const chain = redis
  .chain('counter:42')
  .incr();

const existsPromise = chain.exists();
```

`existsPromise` represents an immediate `EXISTS` command. The pending `INCR` operation remains configured.

---

# **15. Old-Value Returns: `getOld()` and `returnOld()`**

## **15.1 Signatures**

```js
getOld()
returnOld()
```

`returnOld()` aliases `getOld()`.

Both set a Boolean chain flag that causes the compiler to append:

```txt
GET
```

Example:

```js
const command = redis
  .chain('profile:42')
  .text('updated')
  .getOld()
  .toCommand();
```

Result:

```js
[
  'SET',
  'profile:42',
  'updated',
  'GET',
]
```

## **15.2 This is not a separate GET command**

`getOld()` does not execute:

```txt
GET key
```

It modifies the single pending `SET` command:

```txt
SET key value GET
```

The read and write are therefore represented by one Redis command submission from this chain.

## **15.3 Repeating the builder**

The flag is Boolean. Repeating either method does not append multiple `GET` tokens:

```js
const chain = redis
  .chain('example')
  .text('value')
  .getOld()
  .returnOld();
```

Result:

```js
[
  'SET',
  'example',
  'value',
  'GET',
]
```

There is no public method to turn the flag off individually. `reset()` clears it.

## **15.4 `asJson()` does not parse the old-value result**

The chain’s `_parse` mode is consulted by `get()`, not by `save()`.

Therefore:

```js
const previous = await redis
  .chain('profile:42')
  .json({ version: 2 })
  .asJson()
  .getOld()
  .save();
```

does not locally apply `JSON.parse()` to `previous`.

`save()` exposes the client/parser result unchanged. Applications must explicitly decode and parse an old JSON value when needed.

```js
const text = Buffer.isBuffer(previous)
  ? previous.toString('utf8')
  : previous;

const parsed =
  text == null
    ? null
    : JSON.parse(text);
```

---

# **16. Redis Reply Semantics for SET**

`KeyMutationChain` does not invent or normalize `SET` results. `save()` returns the value resolved by:

```js
client.sendCommand(commandArray)
```

## **16.1 Without `GET`**

| Layer                     | Behavior                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `SET key value [expiration] [NX \| XX]`                                                           |
| Redis normally replies    | ⚠️ External Redis behavior: `OK` when the write occurs; null when `NX` or `XX` prevents the write |
| Chain exposes             | The client/parser result unchanged                                                                |

Redis documents a simple-string `OK` when the key is set and a null reply when `NX` or `XX` prevents the operation. ([Redis][1])

With the current standard RawNode Redis parser defaults:

* `OK` is exposed as the JavaScript string `'OK'`.
* A Redis null reply is exposed as JavaScript `null`.

The parser can be configured to shape bulk strings differently, but `KeyMutationChain` performs no result conversion for `save()`. 

## **16.2 With `GET`**

| Layer                     | Behavior                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `SET key value [expiration] [NX \| XX] GET`                                                          |
| Redis normally replies    | ⚠️ External Redis behavior: the previous string value, or null when the key did not previously exist |
| Chain exposes             | The client/parser result unchanged; no JSON parsing                                                  |

Redis documents that, with `GET`, the previous value is returned whether or not the conditional write occurred. If the key did not previously exist, the reply is null whether the command created the key or not. ([Redis][1])

With the current parser defaults:

* A prior string value is ordinarily a `Buffer`.
* No prior key is represented by `null`.
* `save()` does not decode the Buffer.
* `save()` does not consult `asJson()`.

---

# **17. GET Combined with NX or XX**

Old-value mode changes how conditional results must be interpreted.

Assuming the previous value is a Redis string:

| Condition | Key existed before command? | Write occurs? | Redis `GET` reply |
| --------- | --------------------------: | ------------: | ----------------- |
| None      |                          No |           Yes | `null`            |
| None      |                         Yes |           Yes | Previous value    |
| `NX`      |                          No |           Yes | `null`            |
| `NX`      |                         Yes |            No | Previous value    |
| `XX`      |                          No |            No | `null`            |
| `XX`      |                         Yes |           Yes | Previous value    |

This creates an important ambiguity:

> A truthy result is not a universal “write succeeded” indicator when `GET` is enabled.

For example:

```js
const result = await redis
  .chain('example')
  .text('new-value')
  .nx()
  .getOld()
  .save();
```

Possible external Redis outcomes include:

* `null`: the key was absent and the `NX` write occurred.
* Previous value: the key existed and the `NX` write did not occur.

By contrast, without `GET`, `NX` normally returns `OK` when the write occurs and null when it does not. ([Redis][1])

## **17.1 Existing non-string values**

Redis documents that `SET ... GET` returns an error and aborts the `SET` when the existing value is not a string. RawNode Redis passes that server error through the client Promise; `KeyMutationChain` does not wrap it. ([Redis][1])

---

# **18. Option Combination Matrix**

The chain allows one value, one TTL mode, one condition, and the optional `GET` flag.

| Expiration              | Condition          | Old-value flag | Locally accepted? | Example                        |
| ----------------------- | ------------------ | -------------: | ----------------: | ------------------------------ |
| None                    | None               |             No |               Yes | `SET key value`                |
| `EX`                    | None               |             No |               Yes | `SET key value EX 60`          |
| `PX`                    | `NX`               |             No |               Yes | `SET key value PX 5000 NX`     |
| `EXAT`                  | `XX`               |             No |               Yes | `SET key value EXAT ts XX`     |
| `PXAT`                  | None               |            Yes |               Yes | `SET key value PXAT ts GET`    |
| `KEEPTTL`               | `XX`               |            Yes |               Yes | `SET key value KEEPTTL XX GET` |
| Two different TTL modes | Any                |         Either |                No | `CHAIN_OPTION_CONFLICT`        |
| One TTL mode            | Both `NX` and `XX` |         Either |                No | `CHAIN_OPTION_CONFLICT`        |
| No value                | Any                |         Either | Compilation fails | `CHAIN_MISSING_VALUE`          |

The chain does not perform server-version negotiation before producing these combinations.

---

# **19. Redis Version Compatibility Is Delegated**

The module always compiles the configured option tokens. It does not:

* Query the Redis server version.
* Check command history.
* Remove options for older servers.
* Detect whether a particular option combination is supported.
* Retry with a reduced command.
* Translate unsupported options into older commands.

Redis’s current command history documents:

| Feature                  | Redis history                    |
| ------------------------ | -------------------------------- |
| `EX`, `PX`, `NX`, `XX`   | Added in Redis 2.6.12            |
| `KEEPTTL`                | Added in Redis 6.0.0             |
| `GET`, `EXAT`, `PXAT`    | Added in Redis 6.2.0             |
| `NX` combined with `GET` | Allowed beginning in Redis 7.0.0 |

These are **⚠️ external Redis compatibility facts**, not version guarantees made by `KeyMutationChain`. ([Redis][1])

Current Redis documentation also includes newer conditional options such as `IFEQ`, `IFNE`, `IFDEQ`, and `IFDNE`. They are **❌ not implemented by this chain**; its public condition surface contains only `NX` and `XX`. ([Redis][1])

---

# **20. `toCommand()`, `save()`, and `exec()`**

## **20.1 `toCommand()`**

```js
toCommand()
```

When no counter operation is configured, `toCommand()` synchronously compiles the pending `SET`.

```js
const command = redis
  .chain('example')
  .text('value')
  .ex(60)
  .nx()
  .toCommand();
```

It performs no Redis I/O.

When `_op` is present, `toCommand()` prioritizes that operation rather than the pending `SET`. This distinction is documented fully in Chapters 3 and 8.

## **20.2 `save()`**

```js
async save()
```

`save()` always selects the `SET` compiler:

```txt
_compileSetCommand()
        │
        ▼
_executeCommand(command, { command: 'SET' })
        │
        ▼
client.sendCommand(command)
```

Even if a counter operation is also present, `save()` compiles and executes `SET`.

| Property               | Behavior                                    |
| ---------------------- | ------------------------------------------- |
| Return                 | Promise adopting the client result          |
| Redis commands         | One `SET` command                           |
| Missing value          | Rejected Promise with `CHAIN_MISSING_VALUE` |
| Client/encoder failure | Rejected Promise                            |
| Redis server error     | Rejected Promise with the delegated error   |
| Result normalization   | None                                        |
| Automatic state reset  | No                                          |

## **20.3 `exec()`**

```js
async exec()
```

When no operation is configured:

```js
return this.save();
```

Therefore, the following are equivalent for pure `SET` state:

```js
await chain.save();
await chain.exec();
```

When a counter operation is present, `exec()` prioritizes the operation path. In that case, pending `NX`, `XX`, and `GET` state are not compiled into the counter command.

> **Selection rule**
>
> Use `save()` when the intended terminator is definitely `SET`. Use `exec()` for generic fluent termination only when its operation-priority behavior is understood.

---

# **21. State Persistence After Compilation and Execution**

SET compilation and execution do not consume the configured state.

```js
const chain = redis
  .chain('example')
  .text('value')
  .ex(60)
  .nx()
  .getOld();

const first = chain.toCommand();
const second = chain.toCommand();
```

Both arrays describe the same pending command.

Likewise:

```js
await chain.save();
await chain.save();
```

attempts the same conditional `SET` twice.

The state remains:

```txt
value
EX 60
NX
GET
```

until one of these occurs:

* Another value builder replaces the value.
* The same TTL mode replaces its value.
* `reset()` clears fluent state.
* The chain is discarded.

There is no one-use guard.

---

# **22. Error and Failure Matrix**

| Error / code                        | Trigger                                                     | Failure form                                                                        | Redis side effect                   | State after failure         |
| ----------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------- | --------------------------- |
| `CHAIN_INVALID_TTL`                 | Numeric TTL is not a positive safe integer after conversion | Synchronous throw from builder                                                      | None                                | Existing TTL retained       |
| Native coercion error               | `Number(value)` throws during TTL conversion                | Synchronous original error                                                          | None                                | Existing TTL retained       |
| `CHAIN_OPTION_CONFLICT`             | A different TTL mode is already configured                  | Synchronous throw                                                                   | None                                | Earlier TTL retained        |
| `CHAIN_OPTION_CONFLICT`             | Opposing `NX`/`XX` condition is configured                  | Synchronous throw                                                                   | None                                | Earlier condition retained  |
| `CHAIN_MISSING_VALUE`               | SET compilation occurs without a pending value              | Synchronous from `toCommand()`; rejected Promise from `save()` or SET-path `exec()` | None                                | Existing modifiers retained |
| `CHAIN_CLIENT_MISSING_SEND_COMMAND` | Execution client lacks `sendCommand()`                      | Rejected Promise through async `save()`                                             | None                                | State retained              |
| `REDIS_COMMAND_ENCODE_FAILED`       | Current client encoder rejects a command argument           | Rejected Promise                                                                    | Command not admitted                | State retained              |
| Redis option/syntax error           | Server rejects unsupported options or combination           | Rejected Promise with Redis error                                                   | Command reached Redis               | State retained              |
| Redis wrong-type error with `GET`   | Existing value is not a string                              | Rejected Promise with Redis error                                                   | SET is aborted by Redis             | State retained              |
| Connection/admission failure        | Client cannot submit or complete command                    | Rejected Promise                                                                    | Depends on delegated delivery state | State retained              |

`_executeCommand()` rethrows the original client or Redis error. It does not replace delegated execution errors with `KeyMutationChainError`.

---

# **23. Source-Valid Examples**

## **23.1 Compile SET options without Redis I/O**

```js
import { KeyMutationChain } from 'rawnode-redis';

const client = {
  async sendCommand(args) {
    return args;
  },
};

const chain = new KeyMutationChain(
  client,
  'cache:item:42',
);

const command = chain
  .json({
    available: true,
  })
  .ex(60)
  .nx()
  .getOld()
  .toCommand();

console.log(command);
```

Output shape:

```js
[
  'SET',
  'cache:item:42',
  '{"available":true}',
  'EX',
  60,
  'NX',
  'GET',
]
```

No command is sent because `toCommand()` only compiles state.

## **23.2 Create-only SET with expiration**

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
  const result = await redis
    .chain('cache:item:42')
    .text('ready')
    .ex(60)
    .nx()
    .save();

  console.log(result);
} finally {
  await redis.close();
}
```

The chain sends:

```js
[
  'SET',
  'cache:item:42',
  'ready',
  'EX',
  60,
  'NX',
]
```

Without `GET`, Redis normally returns `OK` when the write occurs and null when `NX` prevents it. The chain passes the parsed result through. ([Redis][1])

## **23.3 Update a key while preserving its TTL**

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
  const key = 'session:42';

  await redis
    .chain(key)
    .text('version-1')
    .ex(300)
    .save();

  const result = await redis
    .chain(key)
    .text('version-2')
    .keepTTL()
    .xx()
    .save();

  console.log(result);
} finally {
  await redis.close();
}
```

The second chain sends:

```js
[
  'SET',
  'session:42',
  'version-2',
  'KEEPTTL',
  'XX',
]
```

TTL retention and conditional-write outcome are external Redis behavior. The chain returns the client result unchanged.

## **23.4 Retrieve the previous value**

```js
import { Buffer } from 'node:buffer';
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
  const key = 'profile:42';

  await redis
    .chain(key)
    .text('version-1')
    .save();

  const previous = await redis
    .chain(key)
    .text('version-2')
    .getOld()
    .save();

  const previousText = Buffer.isBuffer(previous)
    ? previous.toString('utf8')
    : previous;

  console.log(previousText);
} finally {
  await redis.close();
}
```

The second chain sends:

```js
[
  'SET',
  'profile:42',
  'version-2',
  'GET',
]
```

With the current parser defaults, an existing old string is ordinarily exposed as a Buffer. The chain itself does not decode it. 

## **23.5 Absolute expiration**

```js
const expiration =
  Math.floor(Date.now() / 1000) + 900;

const command = redis
  .chain('temporary:42')
  .text('active')
  .exAt(expiration)
  .xx()
  .toCommand();

console.log(command);
```

Result:

```js
[
  'SET',
  'temporary:42',
  'active',
  'EXAT',
  expiration,
  'XX',
]
```

The chain validates that `expiration` is a positive safe integer. It does not confirm that the timestamp is in the future.

---

# **24. Confirmed SET-Compiler Limitations**

| Limitation                                               | Consequence                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Only one TTL mode is stored                              | Different expiration modes conflict rather than coexist                         |
| Only `NX` and `XX` conditions are implemented            | Newer Redis conditional SET options are unavailable through this fluent surface |
| No per-option clearing methods exist                     | `reset()` is required to remove TTL, condition, or GET state                    |
| No server-version check exists                           | Unsupported options are rejected by Redis rather than prevalidated locally      |
| Absolute timestamps are not checked against current time | A positive but stale timestamp can compile                                      |
| `getOld()` results are not JSON-parsed                   | Applications must decode and parse old JSON themselves                          |
| `GET` changes reply meaning                              | Conditional success cannot always be inferred from result truthiness            |
| `save()` does not reset state                            | Repeated calls resubmit the configured SET                                      |
| `exec()` prioritizes `_op` when present                  | Pending SET conditions may be ignored by operation execution                    |
| `ifNew()` is not compiled into SET                       | It is unrelated to `NX` and applies only to counter/TTL execution               |
| `KEEPTTL` has no standalone TTL command                  | `applyTTL()` rejects it                                                         |
| Compilation does not prove encodability                  | The client encoder can reject a compiled raw value                              |
| Compilation does not prove Redis acceptance              | Server syntax, type, version, and policy errors remain external                 |
| The chain performs no result normalization for `save()`  | Buffer/string/null shaping belongs to the client/parser                         |

---

# **25. SET-Compilation Invariants**

| Invariant                                                    | Confirmed behavior |
| ------------------------------------------------------------ | ------------------ |
| A pending value is required                                  | Yes                |
| `null` counts as a configured value when allowed             | Yes                |
| Explicit allowed `undefined` counts as configured            | Yes                |
| Numeric TTLs require positive safe integers after conversion | Yes                |
| Same TTL mode can replace its value                          | Yes                |
| Different TTL modes conflict                                 | Yes                |
| `KEEPTTL` has no numeric argument                            | Yes                |
| Same condition can be repeated                               | Yes                |
| `NX` and `XX` conflict                                       | Yes                |
| `notExists()` aliases `nx()`                                 | Yes                |
| Builder-mode `exists()` aliases `xx()`                       | Yes                |
| Fresh-chain `exists()` executes `EXISTS`                     | Yes                |
| `getOld()` and `returnOld()` append `GET`                    | Yes                |
| `GET` causes a second Redis command                          | No                 |
| `asJson()` parses `SET GET` results                          | No                 |
| Expiration is compiled before the condition                  | Yes                |
| The condition is compiled before `GET`                       | Yes                |
| Builder-call order changes output-token order                | No                 |
| `save()` always selects SET                                  | Yes                |
| Pure-SET `exec()` delegates to `save()`                      | Yes                |
| SET execution automatically clears state                     | No                 |
| `save()` wraps Redis errors as chain errors                  | No                 |
| The chain guarantees Redis option support                    | No                 |

Reply: “Begin Chapter 6” to continue.

[1]: https://redis.io/docs/latest/commands/set/ "SET | Docs"
