# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 8 — Counters, `exec()`, TTL Application, `ifNew()`, and Lua/Fallback Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/utils/scripts.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/index.js`
> Source status: Current source verified for this chapter.

# **1. Chapter Scope**

This chapter documents the fluent chain’s numeric counter workflow:

```js
incr()
incrBy(amount)
incrByFloat(amount)
decr()
decrBy(amount)

ifNew()
exec()
applyTTL()
```

It covers:

* Counter operation builders and input validation.
* Mutable operation-state replacement.
* Counter command compilation.
* `exec()` dispatch precedence.
* Counter-only execution.
* Counter followed by standalone TTL application.
* The exact meaning of `ifNew()`.
* Lua-backed counter-plus-TTL-if-new execution.
* ScriptManager integration and `NOSCRIPT` recovery boundaries.
* The no-script fallback and its result-equality heuristic.
* Partial side effects when TTL application fails.
* `KEEPTTL` limitations in every counter path.
* Return shaping through the current client/parser.
* Atomicity, concurrency, retry, metrics, and observer implications.

The chain recognizes exactly these counter commands:

```txt
INCR
INCRBY
INCRBYFLOAT
DECR
DECRBY
```

The builders only configure mutable chain state. Redis I/O starts when `exec()` is called. 

---

# **2. Public Counter API**

| Method                | Classification                   | Configured command or action                          | Validation                                     | Return                        |
| --------------------- | -------------------------------- | ----------------------------------------------------- | ---------------------------------------------- | ----------------------------- |
| `incr()`              | Chain builder                    | `INCR key`                                            | No amount argument                             | Same chain                    |
| `incrBy(amount)`      | Chain builder                    | `INCRBY key amount`                                   | Positive safe integer after numeric conversion | Same chain                    |
| `incrByFloat(amount)` | Chain builder                    | `INCRBYFLOAT key String(Number(amount))`              | Finite numeric conversion                      | Same chain                    |
| `decr()`              | Chain builder                    | `DECR key`                                            | No amount argument                             | Same chain                    |
| `decrBy(amount)`      | Chain builder                    | `DECRBY key amount`                                   | Positive safe integer after numeric conversion | Same chain                    |
| `ifNew()`             | Counter TTL-policy builder       | Enables TTL-if-new behavior                           | None                                           | Same chain                    |
| `exec()`              | Compiled operation terminator    | Selects SET or one of the counter execution paths     | Depends on configured state                    | Promise                       |
| `applyTTL()`          | State-aware immediate terminator | Applies configured expiration as a standalone command | Requires supported TTL state                   | Promise, or synchronous throw |

All counter builders are public instance APIs. The operation record, initial-value heuristic, and helper methods used to implement them remain **🔒 internal / unstable API**.

---

# **3. Counter Execution Mental Model**

```txt
incr() / incrBy() / incrByFloat() / decr() / decrBy()
                              │
                              ▼
                    pending counter operation
                              │
                 optional TTL builder state
                              │
                 optional ifNew() flag
                              │
                              ▼
                            exec()
                              │
          ┌───────────────────┼────────────────────┐
          │                   │                    │
          ▼                   ▼                    ▼
    counter only      counter + TTL         counter + TTL
                       no ifNew()              + ifNew()
          │                   │                    │
          ▼                   ▼          ┌─────────┴─────────┐
 one counter command   counter command    │ scripts available?│
                              │            └─────────┬─────────┘
                              ▼                      │
                     standalone TTL          ┌───────┴───────┐
                         command              │               │
                                              ▼               ▼
                                        Lua-backed        fallback
                                         execution     counter + result
                                                       comparison + TTL
```

These branches have materially different atomicity and failure behavior.

---

# **4. Operation State**

A counter builder replaces the chain’s pending operation with an internal record equivalent to:

```js
{
  command,
  args,
  newValueWhenNew,
}
```

The `newValueWhenNew` field is not part of the public API. It is used only by the no-script TTL-if-new fallback.

## **4.1 Configured operation shapes**

| Builder          | Command       | Arguments     | Internal “new-key result” heuristic |
| ---------------- | ------------- | ------------- | ----------------------------------: |
| `incr()`         | `INCR`        | `[]`          |                                 `1` |
| `incrBy(n)`      | `INCRBY`      | `[n]`         |                                 `n` |
| `incrByFloat(n)` | `INCRBYFLOAT` | `[String(n)]` |                                 `n` |
| `decr()`         | `DECR`        | `[]`          |                                `-1` |
| `decrBy(n)`      | `DECRBY`      | `[n]`         |                                `-n` |

A later counter builder overwrites the entire earlier operation:

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .decrBy(3);

console.log(chain.toCommand());
```

Result:

```js
[
  'DECRBY',
  'counter:42',
  3,
]
```

The earlier `INCR` operation is no longer pending.

---

# **5. Counter Builders Do Not Execute Immediately**

Each builder mutates and returns the same chain:

```js
const chain = redis.chain('counter:42');

const returned = chain.incrBy(5);

console.log(returned === chain);
// true
```

No command is sent until:

```js
await chain.exec();
```

Inspection remains local:

```js
console.log(chain.toCommand());
// ['INCRBY', 'counter:42', 5]
```

`toCommand()` does not execute Redis I/O and does not include any later standalone TTL command or Lua-script workflow.

---

# **6. `incr()`**

## **6.1 Signature**

```js
incr()
```

## **6.2 Compiled command**

```js
[
  'INCR',
  chain.key,
]
```

## **6.3 Behavior**

`incr()`:

* Configures the pending `INCR` operation.
* Stores no amount argument.
* Sets the internal no-script new-key heuristic to `1`.
* Returns the same chain.
* Does not inspect Redis.
* Does not execute until `exec()`.

## **6.4 Request and reply separation**

| Layer                     | Behavior                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| RawNode Redis chain sends | `['INCR', key]`                                                                                                  |
| Redis normally replies    | ⚠️ External Redis behavior: the integer value after incrementing; a missing key is treated as starting from zero |
| Chain exposes             | The client/parser result unchanged                                                                               |

Redis documents `INCR` as incrementing by one and using zero as the initial value when the key is absent. ([Redis][1])

With the current standard parser configuration, ordinary RESP integer replies are normally exposed as JavaScript numbers. A different compatible client can expose another representation.

---

# **7. `incrBy(amount)`**

## **7.1 Signature**

```js
incrBy(amount)
```

## **7.2 Compiled command**

```js
[
  'INCRBY',
  chain.key,
  normalizedAmount,
]
```

## **7.3 Validation**

The method applies:

```js
const n = Number(amount);

Number.isSafeInteger(n) && n > 0
```

It therefore requires a **positive safe integer after JavaScript numeric conversion**.

| Input                                         | Result                                        |
| --------------------------------------------- | --------------------------------------------- |
| `5`                                           | Accepted as `5`                               |
| `'5'`                                         | Accepted as `5`                               |
| `1`                                           | Accepted                                      |
| `true`                                        | Accepted as `1`                               |
| `10n`                                         | Accepted as `10` when safely representable    |
| `0`                                           | Rejected                                      |
| `-1`                                          | Rejected                                      |
| `1.5`                                         | Rejected                                      |
| `NaN`                                         | Rejected                                      |
| `Infinity`                                    | Rejected                                      |
| A value larger than `Number.MAX_SAFE_INTEGER` | Rejected                                      |
| A value whose `Number()` conversion throws    | Original coercion error escapes synchronously |

The method is stricter than the raw Redis command surface: this fluent builder does not permit zero or negative increments.

## **7.4 Validation error**

Invalid converted values produce:

```txt
name: KeyMutationChainError
code: CHAIN_INVALID_VALUE
option: INCRBY
detail: { value: originalInput }
message: INCRBY must be a positive integer.
```

The error is thrown synchronously before Redis I/O.

> **Metrics nuance**
>
> This validation uses the module-level integer helper, which constructs `KeyMutationChainError` directly rather than calling the chain’s `_error()` method. Therefore, this specific validation failure does not increment the chain’s `validationErrors` counter and does not invoke the chain’s validation-error callback path.

## **7.5 Request and reply separation**

| Layer                     | Behavior                                                |
| ------------------------- | ------------------------------------------------------- |
| RawNode Redis chain sends | `['INCRBY', key, n]`                                    |
| Redis normally replies    | ⚠️ External Redis behavior: the resulting integer value |
| Chain exposes             | Client/parser result unchanged                          |

Redis controls missing-key initialization, wrong-type errors, integer parsing, and range behavior. ([Redis][2])

---

# **8. `incrByFloat(amount)`**

## **8.1 Signature**

```js
incrByFloat(amount)
```

## **8.2 Conversion and compiled command**

The method performs:

```js
const n = Number(amount);
```

It then requires:

```js
Number.isFinite(n)
```

and stores:

```js
String(n)
```

as the command argument.

```js
redis
  .chain('score:42')
  .incrByFloat(1.25)
  .toCommand();
```

Result:

```js
[
  'INCRBYFLOAT',
  'score:42',
  '1.25',
]
```

## **8.3 Accepted values**

Unlike `incrBy()`, this builder accepts finite:

* Positive values.
* Zero.
* Negative values.
* Fractional values.
* Numeric strings.
* Values such as `true` or `null` whose numeric conversion is finite.

Examples:

| Input   | Stored argument                            |
| ------- | ------------------------------------------ |
| `1.5`   | `'1.5'`                                    |
| `'1.5'` | `'1.5'`                                    |
| `-0.25` | `'-0.25'`                                  |
| `0`     | `'0'`                                      |
| `true`  | `'1'`                                      |
| `null`  | `'0'`                                      |
| `1e21`  | JavaScript’s `String(1e21)` representation |

Negative values can therefore express a floating-point decrement through `INCRBYFLOAT`.

## **8.4 Rejected values**

These produce a synchronous chain error:

```txt
NaN
Infinity
-Infinity
undefined
non-numeric strings
```

The chain error has:

```txt
code: CHAIN_INVALID_VALUE
command: INCRBYFLOAT
message: incrByFloat(amount) expects a finite number.
```

If `Number(amount)` itself throws—such as for a Symbol—the original JavaScript error escapes before the chain can construct `CHAIN_INVALID_VALUE`.

## **8.5 Request and reply separation**

| Layer                     | Behavior                                                               |
| ------------------------- | ---------------------------------------------------------------------- |
| RawNode Redis chain sends | `['INCRBYFLOAT', key, String(n)]`                                      |
| Redis normally replies    | ⚠️ External Redis behavior: the resulting value as a bulk-string reply |
| Chain exposes             | Client/parser result unchanged                                         |

Redis documents that `INCRBYFLOAT` can use a negative increment and normally returns the resulting value as a bulk string. ([Redis][3])

Because the current parser defaults to `returnBuffers: true`, the standard client ordinarily exposes that bulk-string result as a `Buffer`, not a JavaScript number. The chain does not parse it numerically.

```js
const raw = await redis
  .chain('score:42')
  .incrByFloat(1.25)
  .exec();

const value = Buffer.isBuffer(raw)
  ? Number(raw.toString('utf8'))
  : Number(raw);
```

---

# **9. `decr()`**

## **9.1 Signature**

```js
decr()
```

## **9.2 Compiled command**

```js
[
  'DECR',
  chain.key,
]
```

`decr()`:

* Configures `DECR`.
* Stores no explicit amount.
* Sets the internal fallback heuristic to `-1`.
* Returns the same chain.
* Does not execute until `exec()`.

## **9.3 Request and reply separation**

| Layer                     | Behavior                                                         |
| ------------------------- | ---------------------------------------------------------------- |
| RawNode Redis chain sends | `['DECR', key]`                                                  |
| Redis normally replies    | ⚠️ External Redis behavior: the integer value after decrementing |
| Chain exposes             | Client/parser result unchanged                                   |

Redis owns missing-key, integer, overflow, and wrong-type behavior. ([Redis][4])

---

# **10. `decrBy(amount)`**

## **10.1 Signature**

```js
decrBy(amount)
```

## **10.2 Compiled command**

```js
[
  'DECRBY',
  chain.key,
  normalizedAmount,
]
```

The amount uses the same positive-safe-integer validation as `incrBy()`.

```js
redis
  .chain('inventory:42')
  .decrBy(3)
  .toCommand();
```

Result:

```js
[
  'DECRBY',
  'inventory:42',
  3,
]
```

A negative argument is rejected. The method expresses subtraction by sending a positive decrement amount.

## **10.3 Internal fallback value**

For a key treated as newly created, the no-script heuristic is:

```js
-n
```

For example:

```js
decrBy(3)
```

stores an internal comparison value of:

```txt
-3
```

## **10.4 Request and reply separation**

| Layer                     | Behavior                                                |
| ------------------------- | ------------------------------------------------------- |
| RawNode Redis chain sends | `['DECRBY', key, n]`                                    |
| Redis normally replies    | ⚠️ External Redis behavior: the resulting integer value |
| Chain exposes             | Client/parser result unchanged                          |

Redis defines the server-side decrement and reply behavior. ([Redis][5])

---

# **11. `exec()` Is Not Redis Transaction `EXEC`**

## **11.1 Signature**

```js
async exec()
```

`KeyMutationChain#exec()` is a generic chain terminator.

It does not send:

```txt
EXEC
```

unless some unrelated custom client behavior were introduced outside this module. It is not:

* A Redis transaction.
* `MULTI`/`EXEC`.
* A pipeline.
* A rollback boundary.
* A connection-affine transaction controller.

Its purpose is to choose between the chain’s pending `SET` state and pending counter-operation state.

---

# **12. Exact `exec()` Dispatch Rules**

```txt
Is a counter operation configured?
        │
        ├── no
        │     └──► save()
        │            └──► compile and execute SET
        │
        └── yes
              │
              ├── ifNew + TTL + recognized counter?
              │       └──► Lua-backed or no-script fallback path
              │
              └── otherwise
                      ├── execute counter command
                      └── when TTL exists and ifNew is false:
                              apply standalone TTL command
```

## **12.1 Dispatch matrix**

| Operation state               | TTL state  | `ifNew` | `exec()` behavior                                   |
| ----------------------------- | ---------- | ------: | --------------------------------------------------- |
| No operation                  | None       |      No | Calls `save()`                                      |
| No operation                  | Configured |      No | Calls `save()`                                      |
| No operation                  | Configured |     Yes | Calls `save()`; `ifNew` is ignored                  |
| Counter                       | None       |      No | Executes one counter command                        |
| Counter                       | None       |     Yes | Executes one counter command; `ifNew` has no effect |
| Counter                       | TTL        |      No | Executes counter, then standalone TTL command       |
| Counter                       | TTL        |     Yes | Uses script path when available; otherwise fallback |
| Counter and pending SET value | Any        |     Any | `exec()` prioritizes the counter operation          |

The `ifNew` flag affects only this conjunction:

```txt
counter operation
AND configured TTL
AND ifNew flag
```

It does not affect ordinary `SET` execution.

---

# **13. Counter-Only Execution**

A counter with no TTL uses one call through the chain’s normal command executor.

```js
const result = await redis
  .chain('counter:42')
  .incrBy(5)
  .exec();
```

Flow:

```txt
exec()
  │
  ▼
compile ['INCRBY', key, 5]
  │
  ▼
_executeCommand()
  │
  ▼
client.sendCommand()
  │
  ▼
return client result
```

## **13.1 Behavior**

* One command array is submitted.
* Chain command metrics and callbacks are eligible because `_executeCommand()` is used.
* The returned result is passed through.
* No expiration command is sent.
* The chain state remains configured afterward.
* Calling `exec()` again repeats the counter operation.

---

# **14. Counter Plus TTL Without `ifNew()`**

Example:

```js
const result = await redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .exec();
```

The implementation performs:

```txt
1. INCR counter:42
2. EXPIRE counter:42 60
```

It awaits the counter result before calling `applyTTL()`.

```txt
exec()
  │
  ▼
counter command
  │
  ├── fails ──► reject; TTL command is not attempted
  │
  └── succeeds
          │
          ▼
      applyTTL()
          │
          ├── succeeds ──► return original counter result
          └── fails ──► reject after counter mutation
```

## **14.1 Return behavior**

When both commands succeed, `exec()` returns the counter command’s result—not the expiration command’s result.

```js
const counterResult =
  await chain.incr().ex(60).exec();
```

The result from `EXPIRE` is awaited for success or failure but discarded.

## **14.2 Atomicity**

The counter and expiration are two separately awaited commands. They are **not atomic as one unit**.

Another client can observe or modify the key between the two commands. A connection failure, command denial, timeout, or Redis error can also occur after the counter has succeeded but before the expiration is applied.

> **Partial-side-effect boundary**
>
> A rejected `exec()` Promise does not prove that the counter was not changed. When the first command succeeded and the TTL command later failed, the numeric mutation remains a completed Redis side effect.

---

# **15. `applyTTL()` Mapping**

`applyTTL()` reads the chain’s configured TTL state and submits one standalone expiration command.

| Chain TTL builder        | Command sent by `applyTTL()`           |
| ------------------------ | -------------------------------------- |
| `ex(seconds)`            | `['EXPIRE', key, seconds]`             |
| `px(milliseconds)`       | `['PEXPIRE', key, milliseconds]`       |
| `exAt(unixSeconds)`      | `['EXPIREAT', key, unixSeconds]`       |
| `pxAt(unixMilliseconds)` | `['PEXPIREAT', key, unixMilliseconds]` |
| `keepTTL()`              | Local `CHAIN_INVALID_TTL` error        |

Redis’s expiration commands control the actual timeout and normally return an integer result. The chain passes that result through when `applyTTL()` is called directly. ([Redis][6])

## **15.1 No TTL configured**

Calling:

```js
chain.applyTTL();
```

without prior TTL state throws synchronously:

```txt
code: CHAIN_INVALID_TTL
command: EXPIRE
message: No TTL option is configured.
```

## **15.2 `KEEPTTL`**

Calling:

```js
chain
  .keepTTL()
  .applyTTL();
```

throws synchronously:

```txt
code: CHAIN_INVALID_TTL
command: EXPIRE
option: KEEPTTL
message: KEEPTTL cannot be applied as a standalone TTL command.
```

`KEEPTTL` is supported by this module as a `SET` option, not as a standalone expiration operation.

---

# **16. What `ifNew()` Actually Means**

## **16.1 Signature**

```js
ifNew()
```

`ifNew()` sets one internal Boolean flag and returns the same chain.

It means:

> For a counter with configured TTL, attempt to apply the TTL only when the counter key is considered newly created by that execution path.

It does **not** mean:

* Execute the counter only if the key is absent.
* Add `NX`.
* Compile `SET NX`.
* Prevent an existing counter from changing.
* Create a lock.
* Make `exec()` a transaction.
* Guarantee exactly-once initialization.

## **16.2 Existing keys are still incremented or decremented**

With script support:

```js
await redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .ifNew()
  .exec();
```

the Lua helper always executes the counter command.

Its existence check controls only whether an expiration command is issued.

```txt
key absent at script check:
  counter executes
  TTL branch executes

key present at script check:
  counter executes
  TTL branch is skipped
```

## **16.3 No TTL means no `ifNew` behavior**

```js
await redis
  .chain('counter:42')
  .incr()
  .ifNew()
  .exec();
```

This executes only:

```js
['INCR', 'counter:42']
```

The `ifNew` flag has no effect because no TTL is configured.

## **16.4 No counter means no `ifNew` behavior**

```js
await redis
  .chain('example')
  .text('value')
  .ex(60)
  .ifNew()
  .exec();
```

Because no operation is configured, `exec()` calls `save()`.

The resulting `SET` does not include `NX` merely because `ifNew()` was called.

Use:

```js
.nx()
```

for the chain’s actual `SET NX` condition.

---

# **17. Lua-Backed TTL-if-New Path**

The Lua path is selected only when all these conditions hold:

```txt
counter operation configured
TTL configured
ifNew flag enabled
client.scripts exists
client.scripts.define is a function
client.scripts.run is a function
```

The chain uses this internal script name:

```txt
__rawnode_chain_counter_ttl_if_new
```

That name is **🔒 internal / unstable API**.

## **17.1 Script inputs**

The chain defines the script with metadata declaring one key, then runs it as:

```js
client.scripts.run(
  scriptName,
  1,
  [
    chain.key,
    counterCommand,
    amountOrEmptyString,
    ttlMode,
    ttlValue,
  ],
);
```

The resulting script mapping is:

| Lua input | Value                                                |
| --------- | ---------------------------------------------------- |
| `KEYS[1]` | Chain key                                            |
| `ARGV[1]` | `INCR`, `INCRBY`, `INCRBYFLOAT`, `DECR`, or `DECRBY` |
| `ARGV[2]` | Counter amount, or `''` for `INCR`/`DECR`            |
| `ARGV[3]` | TTL mode                                             |
| `ARGV[4]` | TTL value                                            |

## **17.2 Script logic**

Conceptually:

```txt
existed = EXISTS key

if command is INCR or DECR:
    result = command key
else:
    result = command key amount

if existed == 0:
    EX    -> EXPIRE key value
    PX    -> PEXPIRE key value
    EXAT  -> EXPIREAT key value
    PXAT  -> PEXPIREAT key value

return result
```

The actual existence check occurs before the counter mutation within the same script execution. 

## **17.3 Atomicity boundary**

When ScriptManager ultimately executes the helper successfully through one Redis script invocation, the existence check, counter mutation, conditional TTL application, and returned result execute atomically on Redis.

Redis guarantees atomic script execution and blocks other server activity for the script’s runtime. ([Redis][7])

This atomicity statement applies to the successful server-side script execution—not necessarily to all script-loading traffic surrounding it.

---

# **18. ScriptManager Integration**

The current `RawNodeRedis` client constructs and exposes a `ScriptManager` as:

```js
redis.scripts
```

The chain therefore uses the script-backed path with a standard current `RawNodeRedis` instance. 

## **18.1 Definition on every invocation**

Every Lua-backed counter execution calls:

```js
client.scripts.define(
  '__rawnode_chain_counter_ttl_if_new',
  lua,
  metadata,
);
```

The current ScriptManager:

* Normalizes the script name.
* Validates the Lua source.
* Computes its SHA-1 digest.
* Creates or replaces the registry definition.
* Retains selected historical counters from an existing definition.
* Resets definition-local loaded-scope tracking for the replacement.
* Returns the ScriptManager.

The chain does not maintain its own “already defined” flag. 

## **18.2 Script execution traffic**

The current ScriptManager’s default path is optimistic:

```txt
EVALSHA
   │
   ├── success ──► return result
   │
   └── NOSCRIPT
          │
          ▼
      SCRIPT LOAD
          │
          ▼
        EVALSHA
```

Its configured strategy may also use an `EVAL` fallback when appropriate. It can route by the first script key when the client provides `sendCommandToKey()`. 

> **Round-trip distinction**
>
> The counter/TTL logic executes atomically inside the successful Lua invocation, but a first run, server restart, failover, script flush, or missing script can cause multiple protocol commands around that invocation. Do not assume one network round trip for every script-backed `exec()`.

## **18.3 Script result**

The helper returns the counter command’s result:

```lua
return result
```

The chain returns the Promise result from `client.scripts.run()` unchanged.

It does not:

* Convert the result to Boolean.
* Parse a floating-point result.
* Return the TTL command’s result.
* Wrap the result in a details object.
* Report whether the TTL branch ran.

---

# **19. Script-Path TTL Behavior**

| TTL mode  | Script branch exists? | Behavior when key was absent at script check |
| --------- | --------------------: | -------------------------------------------- |
| `EX`      |                   Yes | Executes `EXPIRE`                            |
| `PX`      |                   Yes | Executes `PEXPIRE`                           |
| `EXAT`    |                   Yes | Executes `EXPIREAT`                          |
| `PXAT`    |                   Yes | Executes `PEXPIREAT`                         |
| `KEEPTTL` |                    No | Executes no TTL command                      |

The script does not return an additional field indicating:

```txt
wasNew
ttlApplied
ttlResult
```

Only the counter result is returned.

---

# **20. `KEEPTTL` in the Script Path**

The Lua helper has no:

```lua
if ARGV[3] == "KEEPTTL" then ...
```

branch.

Therefore:

```js
await redis
  .chain('counter:42')
  .incr()
  .keepTTL()
  .ifNew()
  .exec();
```

uses the Lua-backed path when scripts are available, executes the counter, and issues no explicit TTL command.

The chain does not reject this combination in the script-backed path.

> **Confirmed limitation**
>
> `KEEPTTL` is silently unhandled by the counter TTL-if-new Lua helper. Any TTL that remains or does not remain is a consequence of the Redis counter command’s own server behavior, not an explicit `KEEPTTL` action by this script.

Redis documents that value-mutating operations such as `INCR` normally leave an existing timeout untouched, but that external Redis behavior does not add an expiration to a newly created key. ([Redis][6])

---

# **21. No-Script Fallback**

When the retained client does not expose both:

```js
client.scripts.define
client.scripts.run
```

the chain uses this fallback:

```txt
1. Execute the counter command.
2. Convert the returned result with Number(result).
3. Compare it with Number(newValueWhenNew).
4. Apply the TTL only when the two numbers are equal.
5. Return the original counter result.
```

Conceptually:

```js
const result = await executeCounter();

if (
  Number(result) ===
  Number(expectedNewKeyResult)
) {
  await applyTTL();
}

return result;
```

## **21.1 Expected comparison values**

| Counter operation | Comparison value |
| ----------------- | ---------------: |
| `INCR`            |              `1` |
| `INCRBY n`        |              `n` |
| `INCRBYFLOAT n`   |              `n` |
| `DECR`            |             `-1` |
| `DECRBY n`        |             `-n` |

## **21.2 JavaScript coercion**

The fallback applies `Number()` to both sides.

This can successfully coerce:

* JavaScript numbers.
* Numeric strings.
* Numeric Buffers through their string conversion.
* Other client-specific numeric-like values.

It does not preserve the original reply type or perform exact byte comparison.

---

# **22. Why the Fallback Is Only a Heuristic**

Result equality does not prove that the key was absent before the counter command.

## **22.1 Existing values can produce the same result**

Example:

```txt
existing value: 0
operation: INCR
result: 1
new-key heuristic: 1
```

The fallback concludes that the key was new and applies the TTL, even though the key already existed.

Another example:

```txt
existing value: 0
operation: DECR
result: -1
new-key heuristic: -1
```

Again, the equality test cannot distinguish an existing zero from a missing key.

For `INCRBYFLOAT`, an existing numeric value can likewise produce the configured increment as the final result.

## **22.2 The fallback is multi-command**

The fallback executes:

```txt
counter command
        │
        ▼
client result comparison
        │
        ▼
optional expiration command
```

It is not atomic as one unit.

Another client can modify, expire, delete, or recreate the key between the counter and expiration commands.

## **22.3 Partial failures remain possible**

If the counter succeeds and `applyTTL()` fails:

* The counter mutation has already occurred.
* The returned `exec()` Promise rejects.
* The key may remain without the intended TTL.
* Retrying the whole operation can apply the counter again.

> **Operational rule**
>
> The no-script fallback provides best-effort TTL-if-new behavior. It must not be used as proof of key creation or as an exactly-once initialization primitive.

---

# **23. Fallback Behavior Matrix**

| Counter result comparison             | TTL mode                  | Outcome                                           |
| ------------------------------------- | ------------------------- | ------------------------------------------------- |
| Not equal to heuristic                | Any mode                  | Returns counter result; no TTL attempt            |
| Equal to heuristic                    | `EX`                      | Calls `EXPIRE`                                    |
| Equal to heuristic                    | `PX`                      | Calls `PEXPIRE`                                   |
| Equal to heuristic                    | `EXAT`                    | Calls `EXPIREAT`                                  |
| Equal to heuristic                    | `PXAT`                    | Calls `PEXPIREAT`                                 |
| Equal to heuristic                    | `KEEPTTL`                 | Counter has already executed; `applyTTL()` throws |
| Counter command rejects               | Any mode                  | Rejects; no TTL attempt                           |
| Counter succeeds, TTL command rejects | Supported standalone mode | Rejects after counter side effect                 |

---

# **24. Complete `KEEPTTL` Counter Matrix**

`KEEPTTL` behaves differently across the counter execution paths.

| Counter configuration                                                 | Execution behavior                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Counter + `KEEPTTL`, no `ifNew()`                                     | Counter executes first; `applyTTL()` then rejects `KEEPTTL`       |
| Counter + `KEEPTTL` + `ifNew()`, scripts available                    | Lua executes counter; no TTL branch runs; result is returned      |
| Counter + `KEEPTTL` + `ifNew()`, no scripts, result matches heuristic | Counter executes; `applyTTL()` rejects afterward                  |
| Counter + `KEEPTTL` + `ifNew()`, no scripts, result does not match    | Counter result is returned; no TTL attempt and no `KEEPTTL` error |
| Direct `applyTTL()` after `keepTTL()`                                 | Synchronous `CHAIN_INVALID_TTL`                                   |

## **24.1 Non-`ifNew` partial side effect**

```js
try {
  await redis
    .chain('counter:42')
    .incr()
    .keepTTL()
    .exec();
} catch (error) {
  console.error(error.code);
}
```

Execution order is:

```txt
INCR counter:42    ← can succeed
applyTTL()         ← rejects KEEPTTL locally
```

The Promise rejection does not roll back the increment.

## **24.2 Recommended interpretation**

For counter workflows:

* Use `ex()`, `px()`, `exAt()`, or `pxAt()` when explicit TTL application is required.
* Do not treat `keepTTL()` as a fully supported counter TTL policy.
* Use `keepTTL()` primarily with the chain’s compiled `SET` path, where it is actually emitted as a `SET KEEPTTL` option.

---

# **25. SET State and Counter State Can Coexist**

```js
const chain = redis
  .chain('counter:42')
  .text('initial')
  .ex(60)
  .incr();
```

This chain contains:

```txt
pending SET value: "initial"
pending TTL:       EX 60
pending operation: INCR
```

Selection differs by terminator:

```js
chain.toCommand();
// ['INCR', 'counter:42']

await chain.exec();
// Counter path, followed by TTL because ifNew is false.

await chain.save();
// SET counter:42 initial EX 60
```

Neither call clears the other state.

## **25.1 `NX`, `XX`, and `GET` are SET-only state**

The following modifiers do not become part of a counter command:

```js
.nx()
.xx()
.getOld()
```

Example:

```js
const chain = redis
  .chain('counter:42')
  .text('0')
  .nx()
  .getOld()
  .incr();

console.log(chain.toCommand());
// ['INCR', 'counter:42']
```

`exec()` prioritizes the counter and ignores `NX`, `XX`, and old-value `GET` state.

`save()` would use those pending `SET` modifiers.

---

# **26. `toCommand()` and Preview Limitations**

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .ifNew();
```

`toCommand()` returns only:

```js
[
  'INCR',
  'counter:42',
]
```

It does not show:

* The later `EXPIRE` command.
* The Lua script.
* ScriptManager’s `EVALSHA`.
* `NOSCRIPT` recovery.
* `SCRIPT LOAD`.
* The no-script result comparison.
* Whether the TTL will be applied.
* The `ifNew` flag.

`preview()` and `dryRun()` inherit the same limitation because they compile through `toCommand()`.

> **Inspection rule**
>
> For counter-plus-TTL operations, the compiled preview describes the primary counter command, not the entire execution plan.

---

# **27. Return Shapes**

## **27.1 Integer counter commands**

For:

```txt
INCR
INCRBY
DECR
DECRBY
```

Redis normally returns an integer reply. The chain passes the client result through.

With the current parser defaults:

```js
{
  returnBuffers: true,
  bigint: false,
}
```

ordinary safely representable integer replies are exposed as JavaScript numbers.

## **27.2 Floating-point counter**

`INCRBYFLOAT` normally returns a Redis bulk string. With the current parser default, that is ordinarily a Buffer. ([Redis][3])

```js
const raw = await chain
  .incrByFloat(0.5)
  .exec();

const parsed = Buffer.isBuffer(raw)
  ? Number(raw.toString('utf8'))
  : Number(raw);
```

## **27.3 Script-backed path**

The Lua helper returns the counter result. The chain exposes whatever result shape ScriptManager and the client/parser produce.

The chain does not return:

```js
{
  value,
  created,
  ttlApplied,
}
```

No detailed result option exists for this workflow.

---

# **28. Counter and TTL Request/Reply Separation**

## **28.1 Counter-only**

| Layer                     | Behavior                                                     |
| ------------------------- | ------------------------------------------------------------ |
| RawNode Redis chain sends | One counter command                                          |
| Redis normally replies    | ⚠️ External Redis behavior determined by the counter command |
| Chain exposes             | Client result unchanged                                      |

## **28.2 Counter plus TTL without `ifNew()`**

| Layer                     | Behavior                                                 |
| ------------------------- | -------------------------------------------------------- |
| RawNode Redis chain sends | Counter command, then one expiration command             |
| Redis normally replies    | One counter result and one TTL-application result        |
| Chain exposes             | Counter result only; TTL result is awaited and discarded |

## **28.3 Lua-backed TTL-if-new**

| Layer                        | Behavior                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------ |
| RawNode Redis chain requests | Script definition followed by `scripts.run()`                                  |
| ScriptManager sends          | Normally `EVALSHA`; may perform `NOSCRIPT` recovery through load/eval behavior |
| Redis script does            | Existence check, counter mutation, conditional supported TTL command           |
| Chain exposes                | Script-returned counter result                                                 |

## **28.4 No-script fallback**

| Layer                     | Behavior                                                   |
| ------------------------- | ---------------------------------------------------------- |
| RawNode Redis chain sends | Counter command and, conditionally, one expiration command |
| Redis normally replies    | Counter result and possibly a TTL result                   |
| Chain exposes             | Original counter result when successful                    |

---

# **29. Error and Failure Matrix**

| Error / failure                                 | Trigger                                                                                        | Failure form                              | Side effects before failure                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------- |
| `CHAIN_INVALID_VALUE`                           | `incrBy()` or `decrBy()` receives a value that is not a positive safe integer after conversion | Synchronous throw                         | None                                                |
| Native coercion error                           | `Number(amount)` throws                                                                        | Synchronous original error                | None                                                |
| `CHAIN_INVALID_VALUE`                           | `incrByFloat()` produces `NaN` or infinity                                                     | Synchronous throw                         | None                                                |
| `CHAIN_INVALID_TTL`                             | `applyTTL()` has no TTL state                                                                  | Synchronous throw                         | None                                                |
| `CHAIN_INVALID_TTL`                             | Standalone `applyTTL()` receives `KEEPTTL`                                                     | Synchronous throw                         | None                                                |
| `CHAIN_INVALID_TTL` during non-`ifNew` `exec()` | Counter succeeded, then `applyTTL()` encountered `KEEPTTL`                                     | Rejected `exec()` Promise                 | Counter already mutated                             |
| `CHAIN_INVALID_TTL` during fallback             | Counter result matched heuristic and `KEEPTTL` was configured                                  | Rejected `exec()` Promise                 | Counter already mutated                             |
| `CHAIN_CLIENT_MISSING_SEND_COMMAND`             | Direct or fallback execution client lacks `sendCommand()`                                      | Rejected Promise through async `exec()`   | None                                                |
| ScriptManager validation error                  | Script definition or arguments fail ScriptManager validation                                   | Rejected `exec()` Promise                 | Usually no counter mutation before script execution |
| Script loading or execution error               | `EVALSHA`, load, fallback, routing, or Redis script execution fails                            | Rejected Promise                          | Depends on failure stage                            |
| Redis counter error                             | Wrong type, invalid numeric content, overflow, or server policy                                | Rejected Promise                          | Redis controls whether mutation occurred            |
| TTL command error                               | Standalone expiration fails after successful counter                                           | Rejected Promise                          | Counter mutation remains                            |
| Connection failure between commands             | Counter completed but TTL was not applied                                                      | Rejected Promise                          | Counter can remain changed                          |
| Fallback heuristic mismatch                     | Result does not equal expected new-key result                                                  | Successful result; no TTL                 | Counter mutated, TTL skipped                        |
| Script `KEEPTTL` omission                       | Lua helper has no `KEEPTTL` branch                                                             | Successful counter result can be returned | No explicit TTL operation                           |

The exact Redis error message is external behavior and can vary by command and Redis version.

---

# **30. Metrics and Callback Implications**

## **30.1 Direct counter path**

Counter-only execution uses `_executeCommand()`.

With chain metrics enabled, a successful call increments:

```txt
commands
successes
```

A client or Redis failure increments:

```txt
commands
errors
```

The chain’s command, success, and error callback paths are also eligible.

## **30.2 Counter plus standalone TTL**

A fully successful non-`ifNew` counter-plus-TTL execution uses `_executeCommand()` twice:

```txt
counter command
expiration command
```

Chain metrics can therefore record:

```txt
commands:  2
successes: 2
```

If the counter succeeds but the TTL command fails:

```txt
commands:  2
successes: 1
errors:    1
```

## **30.3 No-script fallback**

The fallback also uses `_executeCommand()` for:

* The counter.
* The optional standalone TTL.

Its chain-local metrics follow the actual number of commands attempted.

## **30.4 Lua-backed path**

The script-backed branch calls:

```js
client.scripts.define(...)
client.scripts.run(...)
```

directly.

It does not call the chain’s `_executeCommand()`.

Consequently, the script-backed operation is not necessarily reflected in the chain’s:

```txt
commands
successes
errors
```

counters or its normal command/success/error callbacks.

The underlying client and ScriptManager can maintain their own metrics independently.

> **Observability boundary**
>
> A successful Lua-backed `exec()` can mutate Redis while `chain.metrics().commands` remains unchanged for that execution.

## **30.5 Validation-counter difference**

* Invalid `incrBy()` and `decrBy()` amounts are raised by the standalone integer helper and do not increment chain `validationErrors`.
* Invalid finite-number input for `incrByFloat()` is created through the chain’s `_error()` helper and can increment `validationErrors`.

---

# **31. Atomicity and Concurrency Matrix**

| Workflow                                    | Server-side unit                                             | Atomic as a complete chain workflow? | Race/partial-side-effect risk                        |
| ------------------------------------------- | ------------------------------------------------------------ | -----------------------------------: | ---------------------------------------------------- |
| Counter only                                | One Redis counter command                                    |                          One command | Redis/client delivery semantics still apply          |
| Counter + TTL, no `ifNew`                   | Counter command followed by expiration command               |                                   No | Yes                                                  |
| Counter + TTL + `ifNew`, ScriptManager path | One successful Lua execution for existence/counter/TTL logic |                  Yes for script body | Script loading/retry traffic occurs outside the body |
| Counter + TTL + `ifNew`, fallback           | Counter plus optional expiration command                     |                                   No | Yes                                                  |
| Script path with `KEEPTTL`                  | Counter inside Lua; no TTL branch                            |    No explicit TTL policy is applied | TTL intent is not fulfilled by the script            |
| Fallback with result equality               | Result comparison happens in application code                |                                   No | Existing keys can be misclassified as new            |

Redis’s atomicity guarantee applies to the Lua script body when it executes successfully. ([Redis][7])

---

# **32. Retry and Idempotency Considerations**

The current RawNode Redis command metadata classifies:

```txt
INCR
INCRBY
INCRBYFLOAT
DECR
DECRBY
```

as non-idempotent writes. 

A retry can apply the numeric mutation again when the original command may already have reached Redis.

This matters especially after:

* Command timeout.
* Connection loss after writing.
* Ambiguous delivery.
* TTL failure after counter success.
* Caller-level retries of a rejected multi-command workflow.

Do not infer that a rejected Promise means the counter was not changed.

Applications that retry must account for the retained possibility of an earlier mutation.

---

# **33. State Persistence and Reuse**

Counter execution does not clear fluent state.

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60);

await chain.exec();
await chain.exec();
```

Both calls:

1. Increment the key.
2. Attempt to apply the 60-second TTL.

The operation, TTL, and flags remain configured.

## **33.1 `ifNew` persists**

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .ifNew();

await chain.exec();
await chain.exec();
```

Both calls use the TTL-if-new execution branch.

There is no public `ifAlways()` or `clearIfNew()` method. Use:

```js
chain.reset();
```

or a new chain when a different policy is required.

## **33.2 Replacing only the operation**

```js
const chain = redis
  .chain('counter:42')
  .ex(60)
  .ifNew()
  .incr();

await chain.exec();

chain.decrBy(2);

await chain.exec();
```

The second builder replaces `INCR` with `DECRBY 2`, but the TTL and `ifNew` flag remain configured.

---

# **34. Source-Valid Examples**

## **34.1 Basic integer increment**

Prerequisite: a reachable Redis server at `127.0.0.1:6379`.

```js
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
  const value = await redis
    .chain('page:views')
    .incr()
    .exec();

  console.log(value);
} finally {
  await redis.close();
}
```

The chain sends:

```js
[
  'INCR',
  'page:views',
]
```

The result is passed through from the client.

---

## **34.2 Increment by a validated amount**

```js
const value = await redis
  .chain('inventory:reserved')
  .incrBy(5)
  .exec();
```

The chain sends:

```js
[
  'INCRBY',
  'inventory:reserved',
  5,
]
```

This is one counter command and has no TTL workflow.

---

## **34.3 Floating-point decrement**

```js
const raw = await redis
  .chain('score:42')
  .incrByFloat(-0.25)
  .exec();

const score = Buffer.isBuffer(raw)
  ? Number(raw.toString('utf8'))
  : Number(raw);

console.log(score);
```

The chain sends:

```js
[
  'INCRBYFLOAT',
  'score:42',
  '-0.25',
]
```

The explicit conversion handles the current parser’s default Buffer result for bulk strings.

---

## **34.4 Counter followed by a refreshed TTL**

```js
const result = await redis
  .chain('rate:minute:42')
  .incr()
  .ex(60)
  .exec();
```

The chain sends, in sequence:

```js
[
  'INCR',
  'rate:minute:42',
]
```

then:

```js
[
  'EXPIRE',
  'rate:minute:42',
  60,
]
```

This workflow is not atomic as a unit. Each successful call asks Redis to apply the relative TTL again.

---

## **34.5 Apply TTL only when the script observed an absent key**

The standard current client exposes ScriptManager, so this selects the Lua-backed path:

```js
const result = await redis
  .chain('session:counter:{42}')
  .incr()
  .ex(300)
  .ifNew()
  .exec();

console.log(result);
```

The script:

1. Checks whether the key exists.
2. Executes `INCR`.
3. Applies `EXPIRE 300` only when the pre-counter existence result was zero.
4. Returns the counter result.

The counter still changes when the key already exists.

---

## **34.6 Millisecond TTL-if-new**

```js
const value = await redis
  .chain('temporary:attempts:{42}')
  .incrBy(2)
  .px(15_000)
  .ifNew()
  .exec();

console.log(value);
```

The Lua script receives:

```txt
KEYS[1] = temporary:attempts:{42}
ARGV[1] = INCRBY
ARGV[2] = 2
ARGV[3] = PX
ARGV[4] = 15000
```

The hash tag is not required by this one-key script, but it can support consistent key placement in a wider cluster-aware naming strategy.

---

## **34.7 Inspect the primary command only**

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .ifNew();

console.log(chain.toCommand());
```

Output:

```js
[
  'INCR',
  'counter:42',
]
```

The output does not reveal the Lua or fallback path. Use the chain’s state-building code and this chapter’s execution matrix to understand the full workflow.

---

## **34.8 Demonstrate the no-script fallback with a compatible client**

```js
import {
  KeyMutationChain,
} from 'rawnode-redis';

const client = {
  calls: [],

  async sendCommand(args) {
    this.calls.push(args);

    if (args[0] === 'INCR') {
      return 1;
    }

    if (args[0] === 'EXPIRE') {
      return 1;
    }

    throw new Error(`Unexpected command: ${args[0]}`);
  },
};

const result = await new KeyMutationChain(
  client,
  'counter:42',
)
  .incr()
  .ex(60)
  .ifNew()
  .exec();

console.log({
  result,
  calls: client.calls,
});
```

Observed command arrays:

```js
[
  ['INCR', 'counter:42'],
  ['EXPIRE', 'counter:42', 60],
]
```

The TTL is attempted because the stubbed counter result `1` equals the fallback heuristic for `incr()`.

This example demonstrates fallback mechanics only; it does not establish that equality proves actual key creation.

---

# **35. Performance Characteristics**

## **35.1 Builders**

Counter builders perform synchronous:

* Numeric conversion where required.
* Validation.
* A small operation-record assignment.
* No network I/O.

## **35.2 Counter-only path**

The chain performs one command submission.

## **35.3 Counter plus TTL without `ifNew()`**

The chain performs two separately awaited command submissions:

```txt
counter
expiration
```

Because the second begins after the first resolves, this module does not pipeline them.

## **35.4 Script-backed path**

The chain:

1. Recreates or replaces the ScriptManager definition.
2. Calls `scripts.run()`.

A cached script can execute through `EVALSHA`. A missing script can require additional loading or fallback commands.

The successful server-side Lua invocation combines the existence test, counter mutation, and supported TTL branch into one script execution.

## **35.5 Fallback path**

The chain performs:

* One counter command.
* One JavaScript `Number()` comparison.
* Zero or one expiration command.

## **35.6 Server blocking**

Redis executes Lua scripts atomically and blocks other server activity for the script’s runtime. The helper script is small, but its execution still shares that Redis scripting property. ([Redis][7])

> No benchmark result is established by this module. Measure chain construction, command compilation, counter latency, script-cache behavior, TTL-command latency, allocation rate, and event-loop delay in the deployment environment.

---

# **36. Security and Operational Safety**

## **36.1 Counters mutate stored state**

Every public counter command is a write. Values should not be treated as read-only diagnostics.

## **36.2 Lua executes server-side mutations**

The helper script invokes Redis commands and changes key state. Access to this path must be governed by the underlying client’s Redis permissions and command policy.

## **36.3 Key names remain visible**

The associated key can appear in:

* Command arrays.
* Script arguments.
* Chain callbacks.
* Slot diagnostics.
* Errors.
* Client observability.

The chain does not redact keys.

## **36.4 Numeric coercion accepts more than numeric literals**

Because builders call `Number(value)`, values such as numeric strings, booleans, and `null` can be accepted in some methods.

Validate application input before passing it to the chain when those coercions are undesirable.

## **36.5 Do not attach non-repeatable side effects to ambiguous retries**

A failed or timed-out counter workflow can have already modified Redis. Caller retries must account for ambiguous delivery and partial TTL application.

---

# **37. Confirmed Limitations**

| Limitation                                                    | Consequence                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Counter builders retain only one pending operation            | A later counter builder replaces the earlier one                             |
| Counter builders do not execute immediately                   | `exec()` is required                                                         |
| `exec()` is not Redis transaction `EXEC`                      | No `MULTI`, rollback, or transaction ownership is provided                   |
| `ifNew()` is not `NX`                                         | Existing keys are still incremented or decremented                           |
| `ifNew()` without TTL has no effect                           | The counter executes normally                                                |
| `ifNew()` without a counter has no SET effect                 | `exec()` falls back to `save()`                                              |
| Counter plus TTL without Lua uses two commands                | The combined workflow is not atomic                                          |
| No-script new-key detection uses result equality              | Existing values can be misclassified as newly created                        |
| The fallback uses `Number()` coercion                         | Client-specific result shapes can affect comparison                          |
| TTL failures can occur after a successful counter             | Rejection does not imply no mutation                                         |
| Script definition is requested on every script-path execution | The chain has no local definition cache                                      |
| Script loading may require several protocol commands          | Lua atomicity does not guarantee one round trip                              |
| The Lua helper supports only `EX`, `PX`, `EXAT`, and `PXAT`   | `KEEPTTL` receives no script branch                                          |
| Non-`ifNew` `KEEPTTL` fails after the counter                 | The counter may remain changed                                               |
| Lua-backed execution bypasses `_executeCommand()`             | Chain-local command metrics and callbacks can omit it                        |
| `toCommand()` shows only the counter command                  | It does not serialize the TTL or script execution plan                       |
| Integer builders require positive safe integers               | Zero, negatives, and fractions are unavailable through `incrBy()`/`decrBy()` |
| `incrByFloat()` stores JavaScript’s string representation     | No custom decimal formatter is implemented                                   |
| Terminal execution does not reset state                       | Repeated `exec()` calls repeat the mutation                                  |
| Result objects are not enriched                               | No `created` or `ttlApplied` indicator is returned                           |

---

# **38. Counter-Execution Invariants**

| Invariant                                                        | Confirmed behavior                        |
| ---------------------------------------------------------------- | ----------------------------------------- |
| `incr()` returns the chain                                       | Yes                                       |
| `incrBy()` returns the chain                                     | Yes                                       |
| `incrByFloat()` returns the chain                                | Yes                                       |
| `decr()` returns the chain                                       | Yes                                       |
| `decrBy()` returns the chain                                     | Yes                                       |
| Counter builders execute Redis immediately                       | No                                        |
| A later counter builder replaces the earlier operation           | Yes                                       |
| `incrBy()` accepts zero                                          | No                                        |
| `decrBy()` accepts a negative amount                             | No                                        |
| `incrByFloat()` accepts finite negative values                   | Yes                                       |
| `toCommand()` includes a configured TTL for counters             | No                                        |
| `exec()` selects SET when no operation exists                    | Yes                                       |
| `exec()` prioritizes the operation when one exists               | Yes                                       |
| `save()` prioritizes the counter operation                       | No; it always compiles SET                |
| `ifNew()` configures SET NX                                      | No                                        |
| `ifNew()` prevents an existing counter from changing             | No                                        |
| Counter plus TTL without `ifNew()` uses two commands             | Yes                                       |
| The two-command path is atomic as a unit                         | No                                        |
| Script support is detected by `scripts.define` and `scripts.run` | Yes                                       |
| Lua checks existence before executing the counter                | Yes                                       |
| Lua applies TTL only when that existence result is zero          | Yes                                       |
| Lua supports `KEEPTTL`                                           | No                                        |
| Fallback result equality proves the key was absent               | No                                        |
| Fallback can apply TTL to an existing key                        | Yes                                       |
| Fallback can reject after the counter succeeds                   | Yes                                       |
| Script execution can involve `NOSCRIPT` recovery                 | Yes, through ScriptManager                |
| The chain parses floating-point results                          | No                                        |
| The standard parser normally exposes `INCRBYFLOAT` as Buffer     | Yes, under current default parser options |
| Successful counter execution clears `_op`                        | No                                        |
| Successful TTL application clears `_ttl`                         | No                                        |
| Chain-local metrics always include script-backed execution       | No                                        |
| No chain-specific cleanup is required                            | Yes                                       |

Reply: “Begin Chapter 9” to continue.

[1]: https://redis.io/docs/latest/commands/incr/ "INCR | Docs"
[2]: https://redis.io/docs/latest/commands/incrby/ "INCRBY | Docs"
[3]: https://redis.io/docs/latest/commands/incrbyfloat/ "INCRBYFLOAT | Docs"
[4]: https://redis.io/docs/latest/commands/decr/ "DECR | Docs"
[5]: https://redis.io/docs/latest/commands/decrby/ "DECRBY | Docs"
[6]: https://redis.io/docs/latest/commands/expire/?utm_source=chatgpt.com "EXPIRE | Docs"
[7]: https://redis.io/docs/latest/develop/programmability/eval-intro/?utm_source=chatgpt.com "Scripting with Lua | Docs"
