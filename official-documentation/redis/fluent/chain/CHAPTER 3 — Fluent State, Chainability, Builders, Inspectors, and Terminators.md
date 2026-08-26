# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 3 — Fluent State, Chainability, Builders, Inspectors, and Terminators**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/utils/crc16.js`
> Source status: Current source verified for this chapter.  

# **1. Chapter Scope**

This chapter documents the fluent chain’s behavioral model:

* Which methods mutate pending state.
* Which methods inspect state without Redis I/O.
* Which methods execute immediately.
* How `save()` and `exec()` choose what to execute.
* Which methods return the same chain, a new chain, a synchronous result, or a Promise.
* How aliases behave.
* How pending `SET` and counter-operation state can coexist.
* Why terminal execution does not consume or reset the chain.
* The exact context-sensitive behavior of `exists()`.

Detailed value conversion, `SET` option compilation, counter atomicity, Redis replies, and observability payloads are outside this chapter’s scope except where needed to explain state selection and return behavior.

---

# **2. Core Mental Model**

A `KeyMutationChain` is a mutable JavaScript object with several independent state groups. It is not a one-way command object and does not have an “executed” or “finished” state.

```txt
new KeyMutationChain(client, key, options)
                    │
                    ├── SET-oriented state
                    │     value
                    │     TTL
                    │     NX / XX
                    │     old-value GET flag
                    │
                    ├── operation state
                    │     INCR / INCRBY / INCRBYFLOAT
                    │     DECR / DECRBY
                    │     counter TTL-if-new flag
                    │
                    ├── read state
                    │     raw or JSON GET parsing
                    │
                    ├── inspection
                    │     toCommand()
                    │     preview()
                    │     slot()
                    │     metrics()
                    │
                    ├── compiled terminators
                    │     save()  ──► always SET
                    │     exec()  ──► operation when present,
                    │                  otherwise SET
                    │
                    └── immediate execution
                          get()
                          del()
                          ttl()
                          append()
                          hget()
                          lock()
                          ...
```

Most fluent builders mutate the current object and return the same object:

```js
const chain = redis.chain('account:42');

const returned = chain
  .text('active')
  .ex(60)
  .nx();

console.log(returned === chain); // true
```

By contrast:

* `clone()` returns a different `KeyMutationChain`.
* Inspectors such as `toCommand()` and `preview()` return data.
* Diagnostics such as `slot()` return numbers or booleans.
* Execution methods generally return Promises.
* `exists()` returns either the chain or a Promise, depending on existing state.

---

# **3. Internal State Groups**

The fields below explain the mental model but remain **🔒 internal / unstable API**. Applications should use the public methods that write or consume them.

| State group        | Internal field(s)       | Public writers                                                           | Main consumers                                       |
| ------------------ | ----------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------- |
| Pending value      | `_value`, `_serializer` | `data()`, `value()`, `set()`, `json()`, `buffer()`, `text()`, `number()` | `save()`, `toCommand()` when no operation is present |
| GET parsing mode   | `_parse`                | `asJson()`; constructor options; `reset()`                               | `get()`                                              |
| TTL                | `_ttl`                  | `ex()`, `px()`, `exAt()`, `pxAt()`, `keepTTL()` and aliases              | Compiled `SET`, `applyTTL()`, counter execution      |
| `SET` condition    | `_condition`            | `nx()`, `xx()`, aliases, builder branch of `exists()`                    | Compiled `SET`                                       |
| Old-value flag     | `_getOld`               | `getOld()`, `returnOld()`                                                | Compiled `SET`                                       |
| Counter operation  | `_op`                   | `incr()`, `incrBy()`, `incrByFloat()`, `decr()`, `decrBy()`              | `toCommand()`, `exec()`                              |
| Counter TTL policy | `_ifNew`                | `ifNew()`                                                                | Counter execution when a TTL is present              |
| Chain counters     | `_metrics`              | Internal execution and validation paths                                  | `metrics()`                                          |

These groups are orthogonal. For example, one chain can simultaneously contain:

* A pending `SET` value.
* A TTL.
* An `NX` condition.
* A pending `INCRBY` operation.
* JSON parsing mode for later `GET` calls.

The selected public method determines which state is consumed.

---

# **4. Chainability Rules**

## **4.1 Builders return the same object**

The following categories return `this` after successful validation:

* Value builders.
* TTL builders.
* `NX`/`XX` builders.
* Old-value builders.
* Counter builders.
* `ifNew()`.
* `asJson()`.
* `reset()`.
* `assertSameSlot()` on success.

No new chain is created by these methods.

## **4.2 Builders overwrite selected state**

Some state groups allow replacement:

| State             | Replacement behavior                                                           |
| ----------------- | ------------------------------------------------------------------------------ |
| Pending value     | A later value builder replaces the earlier pending value and serializer marker |
| JSON parse mode   | `asJson()` sets JSON mode; no public method switches it back except `reset()`  |
| Counter operation | A later counter builder replaces the earlier operation                         |
| Same TTL mode     | Repeating the same mode replaces its stored value                              |
| Same condition    | Repeating `NX` or repeating `XX` leaves that condition configured              |
| Old-value flag    | Once enabled, remains enabled until `reset()`                                  |
| `ifNew` flag      | Once enabled, remains enabled until `reset()`                                  |

Different TTL modes and opposing conditions do not replace one another; they produce validation errors.

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .incrBy(5);

// The later counter builder wins.
console.log(chain.toCommand());
// ['INCRBY', 'counter:42', 5]
```

## **4.3 Terminal methods do not reset state**

Calling a terminal method does not clear the chain.

```js
const chain = redis
  .chain('status:42')
  .text('ready')
  .ex(60);

await chain.save();
await chain.save();
```

Both calls compile and submit a `SET` command. There is no executed-state guard.

The same applies to:

* `exec()`.
* Immediate key commands.
* String and hash commands.
* `lock()` and `unlock()`.
* Inspection calls.
* Slot diagnostics.

Explicitly call `reset()` or construct another chain when subsequent work must begin from cleared fluent state.

## **4.4 Immediate commands usually leave pending builder state untouched**

```js
const chain = redis
  .chain('status:42')
  .text('ready')
  .ex(60);

await chain.ttl();

// The pending SET value and TTL remain.
console.log(chain.toCommand());
// ['SET', 'status:42', 'ready', 'EX', 60]
```

Important state-aware exceptions include:

* `get()` reads the `_parse` mode.
* `applyTTL()` reads the configured TTL.
* `exists()` inspects selected `SET` builder fields.
* `exec()` inspects operation, TTL, and `ifNew` state.
* `save()` consumes pending `SET` state.
* `getOrSet()` uses the original chain for reads and a cloned/reset chain for its write attempt.

---

# **5. Command-Selection Precedence**

`save()`, `exec()`, and `toCommand()` do not all select state in the same way.

| Method                   | Selection rule                                                 | Redis I/O? |
| ------------------------ | -------------------------------------------------------------- | ---------: |
| `toCommand()`            | Compiles `_op` when present; otherwise compiles `SET`          |         No |
| `command()`              | Alias for `toCommand()`                                        |         No |
| `preview()`              | Uses `toCommand()`, then adds slot and redaction information   |         No |
| `dryRun()`               | Alias for `preview()`                                          |         No |
| `debug()`                | Uses a redacted `preview()`                                    |         No |
| `save()`                 | Always compiles and executes `SET`, even when `_op` is present |        Yes |
| `exec()`                 | Executes `_op` when present; otherwise calls `save()`          |        Yes |
| Immediate command helper | Constructs and executes its own command                        |        Yes |

## **5.1 SET and operation state can coexist**

```js
const chain = redis
  .chain('counter:42')
  .text('initial')
  .incrBy(2);
```

The same object now contains both:

```txt
SET state:       value = "initial"
operation state: INCRBY 2
```

The selected method determines the result:

```js
chain.toCommand();
// ['INCRBY', 'counter:42', 2]

await chain.save();
// Sends SET counter:42 initial

await chain.exec();
// Sends INCRBY counter:42 2
```

Neither execution clears either state.

> **Operational implication**
>
> Adding a counter operation does not erase a pending `SET` value. Adding a value does not erase a pending counter operation. Use `reset()` or separate chains when the states should not coexist.

## **5.2 `toCommand()` does not represent an entire execution workflow**

For a configured counter operation, `toCommand()` returns only the counter command:

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60);

console.log(chain.toCommand());
// ['INCR', 'counter:42']
```

It does not include:

* A later standalone TTL command.
* The Lua script path used by `ifNew()` with a TTL.
* Any fallback workflow.

`toCommand()` is therefore a compiler for the primary pending command, not a complete execution-plan serializer.

---

# **6. Fluent Builder Matrix**

All methods in this section are synchronous state mutators. They return the same chain after successful validation.

## **6.1 Value and parsing builders**

| Method        | Classification      | State effect                                    | Returns    |
| ------------- | ------------------- | ----------------------------------------------- | ---------- |
| `data(val)`   | Chain builder       | Stores `val` as the pending raw value           | Same chain |
| `value(val)`  | Chain builder alias | Calls `data(val)`                               | Same chain |
| `set(val)`    | Chain builder alias | Calls `data(val)`                               | Same chain |
| `json(val)`   | Chain builder       | Immediately serializes and stores a JSON string | Same chain |
| `asJson()`    | Read-mode builder   | Sets later `get()` parsing to JSON              | Same chain |
| `buffer(val)` | Chain builder       | Stores a supported binary value as a Buffer     | Same chain |
| `text(val)`   | Chain builder       | Stores `String(val)`                            | Same chain |
| `number(val)` | Chain builder       | Stores a finite numeric conversion as a string  | Same chain |

A later value builder replaces the previous pending value:

```js
const chain = redis
  .chain('example')
  .text('first')
  .number(42);

console.log(chain.toCommand());
// ['SET', 'example', '42']
```

`asJson()` does not set a value and does not execute `GET`.

## **6.2 TTL builders**

| Method                       | Classification      | State effect                   | Returns    |
| ---------------------------- | ------------------- | ------------------------------ | ---------- |
| `expire(seconds)`            | Chain builder alias | Calls `ex(seconds)`            | Same chain |
| `ex(seconds)`                | Chain builder       | Configures `EX`                | Same chain |
| `expireMs(ms)`               | Chain builder alias | Calls `px(ms)`                 | Same chain |
| `px(ms)`                     | Chain builder       | Configures `PX`                | Same chain |
| `expireAt(timestampSeconds)` | Chain builder alias | Calls `exAt(timestampSeconds)` | Same chain |
| `exAt(timestampSeconds)`     | Chain builder       | Configures `EXAT`              | Same chain |
| `expireAtMs(timestampMs)`    | Chain builder alias | Calls `pxAt(timestampMs)`      | Same chain |
| `pxAt(timestampMs)`          | Chain builder       | Configures `PXAT`              | Same chain |
| `keepTTL()`                  | Chain builder       | Configures `KEEPTTL`           | Same chain |

Repeating one TTL mode updates its value:

```js
const chain = redis
  .chain('example')
  .text('value')
  .ex(30)
  .ex(90);

console.log(chain.toCommand());
// ['SET', 'example', 'value', 'EX', 90]
```

Changing to a different mode produces `CHAIN_OPTION_CONFLICT` synchronously:

```js
redis
  .chain('example')
  .ex(30)
  .px(5000); // throws synchronously
```

## **6.3 Condition and flag builders**

| Method        | Classification         | State effect                        | Returns    |
| ------------- | ---------------------- | ----------------------------------- | ---------- |
| `notExists()` | Chain builder alias    | Calls `nx()`                        | Same chain |
| `nx()`        | Chain builder          | Configures `SET NX`                 | Same chain |
| `xx()`        | Chain builder          | Configures `SET XX`                 | Same chain |
| `getOld()`    | Chain builder          | Enables `GET` on compiled `SET`     | Same chain |
| `returnOld()` | Chain builder alias    | Calls `getOld()`                    | Same chain |
| `ifNew()`     | Counter-policy builder | Enables counter TTL-if-new behavior | Same chain |

Repeating the same condition is accepted:

```js
const chain = redis
  .chain('example')
  .text('value')
  .nx()
  .nx();
```

Opposing conditions conflict:

```js
redis
  .chain('example')
  .nx()
  .xx(); // throws CHAIN_OPTION_CONFLICT
```

`ifNew()` is independent of the `SET` condition field. It does not configure `NX`.

## **6.4 Counter builders**

| Method                | Classification    | Configured operation | Returns    |
| --------------------- | ----------------- | -------------------- | ---------- |
| `incr()`              | Operation builder | `INCR`               | Same chain |
| `incrBy(amount)`      | Operation builder | `INCRBY amount`      | Same chain |
| `incrByFloat(amount)` | Operation builder | `INCRBYFLOAT amount` | Same chain |
| `decr()`              | Operation builder | `DECR`               | Same chain |
| `decrBy(amount)`      | Operation builder | `DECRBY amount`      | Same chain |

Counter builders do not execute Redis I/O. A later counter builder overwrites the earlier `_op`.

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .decrBy(3);

console.log(chain.toCommand());
// ['DECRBY', 'counter:42', 3]
```

## **6.5 Reset**

| Method    | Classification      | State effect                                                                                                                    | Returns    |
| --------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `reset()` | Chain state mutator | Clears pending value, TTL, condition, old-value flag, operation, and `ifNew`; restores constructor parsing/serializer baselines | Same chain |

`reset()` does not replace or clear:

* `client`.
* `key`.
* `options`.
* Existing metric counters.

```js
const chain = redis
  .chain('example', { parseJson: true, metrics: true })
  .text('value')
  .ex(60)
  .nx()
  .incr()
  .ifNew();

chain.reset();

console.log(chain.metrics());
// Existing counters remain available.

console.log(chain.toCommand());
// Rejects/throws because no SET value or operation is configured.
```

Because `toCommand()` is synchronous, its missing-value failure is a synchronous throw.

---

# **7. The Dual Behavior of `exists()`**

`exists()` is the only public method in this module whose return category changes according to fluent state.

```js
exists()
```

Its executable decision is:

```txt
_value is configured
OR a TTL is configured
OR GET-old is enabled
OR a condition is configured
        │
        ├── yes ──► call xx()
        │           return the chain
        │
        └── no  ──► execute EXISTS key
                    return a Promise
```

## **7.1 Return matrix**

| Current state                 | Behavior                                                      | Return     |
| ----------------------------- | ------------------------------------------------------------- | ---------- |
| Fresh chain                   | Executes `EXISTS key`                                         | `Promise`  |
| Only `asJson()` called        | Executes `EXISTS key`                                         | `Promise`  |
| Only a counter builder called | Executes `EXISTS key`; counter operation remains pending      | `Promise`  |
| Only `ifNew()` called         | Executes `EXISTS key`                                         | `Promise`  |
| Pending value exists          | Configures `XX`                                               | Same chain |
| TTL exists                    | Configures `XX`                                               | Same chain |
| `getOld()` was called         | Configures `XX`                                               | Same chain |
| `XX` already configured       | Reapplies `XX`                                                | Same chain |
| `NX` already configured       | Attempts to configure `XX` and throws `CHAIN_OPTION_CONFLICT` | No return  |

## **7.2 Fresh-chain execution**

```js
const existsPromise = redis
  .chain('profile:42')
  .exists();

const result = await existsPromise;
```

The chain sends:

```js
['EXISTS', 'profile:42']
```

The returned value is the client/Redis result.

## **7.3 SET-builder use**

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .exists();

console.log(chain.toCommand());
// ['SET', 'profile:42', 'active', 'XX']
```

Here, `exists()` does not contact Redis.

## **7.4 Condition-conflict edge case**

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .nx();

chain.exists();
// Throws CHAIN_OPTION_CONFLICT because exists() selects xx().
```

## **7.5 Operation state is not part of the test**

A counter operation alone does not make `exists()` enter the `XX` builder branch:

```js
const chain = redis
  .chain('counter:42')
  .incr();

await chain.exists();

// The INCR operation remains pending.
console.log(chain.toCommand());
// ['INCR', 'counter:42']
```

However, adding a TTL does make the state test true:

```js
const chain = redis
  .chain('counter:42')
  .incr()
  .ex(60)
  .exists();

// exists() returned the chain and configured XX.
// exec() still prioritizes the INCR operation; XX is not part of that command.
console.log(chain.toCommand());
// ['INCR', 'counter:42']
```

This follows directly from the module’s literal state predicate: `_op` is not checked, while `_ttl` is checked.

---

# **8. Inspector and Diagnostic Matrix**

These methods perform no Redis command execution.

| Method                     | Classification                   | Return                                   |                  Can fail synchronously? |
| -------------------------- | -------------------------------- | ---------------------------------------- | ---------------------------------------: |
| `toCommand()`              | State inspector/compiler         | Newly constructed command array          |                                      Yes |
| `command()`                | Inspector alias                  | Result of `toCommand()`                  |                                      Yes |
| `preview(options = {})`    | State inspector                  | Preview object                           |                                      Yes |
| `dryRun(options = {})`     | Inspector alias                  | Result of `preview(options)`             |                                      Yes |
| `debug()`                  | Redacted inspector               | Result of `preview({ redact: true })`    |                                      Yes |
| `clone()`                  | State copier                     | New `KeyMutationChain`                   | Yes, through construction/key validation |
| `slot()`                   | Synchronous diagnostic           | Redis Cluster slot number                |              Yes, from `calculateSlot()` |
| `slotInfo()`               | Synchronous diagnostic           | `{ key, slot }`                          |                                      Yes |
| `sameSlot(otherKey)`       | Synchronous diagnostic           | Boolean                                  |                                      Yes |
| `assertSameSlot(otherKey)` | Chainable synchronous diagnostic | Same chain on success                    |                                      Yes |
| `metrics()`                | State inspector                  | Metrics snapshot or `{ enabled: false }` |       No chain-generated validation path |

## **8.1 `toCommand()` and `command()`**

```js
toCommand()
command()
```

Selection rule:

```js
if (operationIsConfigured) {
  return operationCommand;
}

return setCommand;
```

Possible results include:

```js
['SET', key, value, ...options]
```

or:

```js
['INCRBY', key, amount]
```

The returned array is newly allocated, but its key and pending value entries are not deep-cloned. For example, a Buffer key or Buffer value remains the same underlying object reference in the compiled array.

`toCommand()` can throw synchronously for conditions such as:

* Missing `SET` value when no operation is configured.
* Invalid state encountered during error reporting or slot-related callbacks.

## **8.2 `preview()`**

```js
preview(options = {})
```

Return shape:

```js
{
  key,
  slot,
  command,
  args,
  redacted,
}
```

| Field      | Meaning                                                   |
| ---------- | --------------------------------------------------------- |
| `key`      | The chain’s retained key                                  |
| `slot`     | Result of `slot()`                                        |
| `command`  | Uppercase command name                                    |
| `args`     | Redacted or unredacted shallow command-array copy         |
| `redacted` | Boolean indicating whether preview redaction was selected |

The redaction decision is:

```js
options.redact ?? this.options.redact
```

`preview()` performs no Redis I/O, but it can throw because it:

1. Calls `toCommand()`.
2. Calls `slot()`.

## **8.3 `dryRun()`**

```js
dryRun(options = {})
```

`dryRun()` is a direct alias for `preview(options)`. It does not simulate a Redis reply or validate server support.

## **8.4 `debug()`**

```js
debug()
```

`debug()` always requests a redacted preview:

```js
return this.preview({ redact: true });
```

It ignores a chain-level `redact: false` setting for that call.

## **8.5 Slot diagnostics**

```js
slot()
slotInfo()
sameSlot(otherKey)
assertSameSlot(otherKey)
```

These methods delegate slot calculation to the imported `calculateSlot()` utility.

They do not:

* Contact Redis.
* Inspect cluster topology.
* Route a command.
* Follow a redirection.
* Verify that a slot is owned by a reachable node.

`assertSameSlot()` returns the same chain when the slots match, so it can be used inside a fluent expression:

```js
const chain = redis
  .chain('profile:{42}')
  .assertSameSlot('cache:{42}')
  .text('active');
```

---

# **9. `clone()` and `reset()`**

`clone()` and `reset()` are the two explicit state-reuse controls.

## **9.1 `clone()`**

```js
clone()
```

`clone()` constructs a new `KeyMutationChain` with the same client, key, and normalized option values, then copies fluent state.

| Item                     | Clone behavior                                                      |
| ------------------------ | ------------------------------------------------------------------- |
| Client                   | Shared reference                                                    |
| Key                      | Shared value/reference                                              |
| Normalized options       | Re-normalized into a new options object                             |
| Pending Buffer value     | Copied with `Buffer.from()`                                         |
| Pending array value      | Shallow-copied with `slice()`                                       |
| Arbitrary pending object | Shared reference                                                    |
| Serializer marker        | Copied                                                              |
| GET parsing mode         | Copied                                                              |
| TTL object               | New shallow object                                                  |
| Condition                | Copied                                                              |
| Old-value flag           | Copied                                                              |
| Operation object         | New shallow object                                                  |
| Operation argument array | Shallow-copied                                                      |
| `ifNew` flag             | Copied                                                              |
| Metric counts            | Not copied; the new constructor creates fresh counters when enabled |

Example:

```js
const base = redis
  .chain('profile:42')
  .text('active')
  .ex(60);

const createOnly = base
  .clone()
  .nx();

console.log(base.toCommand());
// ['SET', 'profile:42', 'active', 'EX', 60]

console.log(createOnly.toCommand());
// ['SET', 'profile:42', 'active', 'EX', 60, 'NX']
```

Changing the clone’s condition does not change the original chain’s condition.

A clone is not necessarily a deep copy. If the pending raw value is an arbitrary object, both chains retain the same object reference.

## **9.2 `reset()`**

```js
reset()
```

`reset()` mutates the existing chain and returns it.

```txt
Before reset                    After reset
────────────────────────────────────────────────
pending value                   missing
serializer marker               constructor-option baseline
GET parse mode                  constructor-option baseline
TTL                             null
condition                       null
old-value flag                  false
operation                       null
ifNew                           false
client                          retained
key                             retained
options                         retained
metrics                         retained
```

Example:

```js
const chain = redis
  .chain('profile:42')
  .text('active')
  .ex(60)
  .nx();

const reused = chain
  .reset()
  .text('inactive');

console.log(reused === chain); // true
console.log(chain.toCommand());
// ['SET', 'profile:42', 'inactive']
```

---

# **10. Compiled Terminators**

Compiled terminators execute state previously configured through builders.

## **10.1 `save()`**

```js
async save()
```

| Property              | Behavior                                           |
| --------------------- | -------------------------------------------------- |
| Classification        | Compiled `SET` terminator                          |
| Selection             | Always compiles `SET`                              |
| Operation state       | Ignored by `save()`                                |
| Return                | Promise adopting the client result                 |
| State after execution | Unchanged                                          |
| Missing value         | Rejected Promise with a chain error                |
| Redis/client failure  | Rejected Promise with the original delegated error |

Because `save()` is declared `async`, a compiler failure inside it becomes a rejected Promise rather than escaping as a synchronous throw.

```js
const chain = redis.chain('profile:42');

await chain.save();
// Rejects because no value is configured.
```

## **10.2 `exec()`**

```js
async exec()
```

| State                           | Execution path                                              |
| ------------------------------- | ----------------------------------------------------------- |
| No `_op`                        | Calls `save()`                                              |
| `_op` present                   | Executes the compiled operation                             |
| Counter + TTL without `ifNew()` | Executes counter, then may execute a standalone TTL command |
| Counter + TTL + `ifNew()`       | Uses the script-backed or fallback counter path             |

`exec()` is not Redis `MULTI`/`EXEC` transaction execution.

It returns a Promise and leaves all fluent state configured after completion or failure.

---

# **11. Immediate Command Terminators**

Immediate command terminators construct their own command and begin execution when called. They do not first require `save()` or `exec()`.

## **11.1 Read and key lifecycle methods**

| Method             | Classification                   | Command intent                                     | Return                                    |
| ------------------ | -------------------------------- | -------------------------------------------------- | ----------------------------------------- |
| `get()`            | Immediate async terminator       | `GET key`                                          | Promise; may apply local JSON parsing     |
| `del()`            | Immediate command terminator     | `DEL key`                                          | Promise of client result                  |
| `delete()`         | Immediate alias                  | Calls `del()`                                      | Promise of client result                  |
| `ttl()`            | Immediate command terminator     | `TTL key`                                          | Promise of client result                  |
| `pttl()`           | Immediate command terminator     | `PTTL key`                                         | Promise of client result                  |
| `persist()`        | Immediate command terminator     | `PERSIST key`                                      | Promise of client result                  |
| `touch()`          | Immediate command terminator     | `TOUCH key`                                        | Promise of client result                  |
| `type()`           | Immediate command terminator     | `TYPE key`                                         | Promise of client result                  |
| `rename(newKey)`   | Validating immediate terminator  | `RENAME key newKey`                                | Promise after synchronous slot validation |
| `renameNX(newKey)` | Validating immediate terminator  | `RENAMENX key newKey`                              | Promise after synchronous slot validation |
| `renameNx(newKey)` | Immediate alias                  | Calls `renameNX(newKey)`                           | Promise or synchronous slot error         |
| `applyTTL()`       | State-aware immediate terminator | Standalone expiration command selected from `_ttl` | Promise, or synchronous chain error       |

`get()` is declared `async`. It returns the client result unchanged unless JSON parsing mode is active and the result is non-null.

`rename()` and `renameNX()` can throw synchronously before returning a Promise because same-slot validation runs first when enabled.

`applyTTL()` is not declared `async`. It therefore throws synchronously when:

* No TTL is configured.
* The configured mode is `KEEPTTL`.

When a standalone TTL command can be formed, it returns the Promise produced by command execution.

## **11.2 String commands**

| Method                    | Classification               | Command intent              | Return  |
| ------------------------- | ---------------------------- | --------------------------- | ------- |
| `append(value)`           | Immediate command terminator | `APPEND key value`          | Promise |
| `strlen()`                | Immediate command terminator | `STRLEN key`                | Promise |
| `getRange(start, end)`    | Immediate command terminator | `GETRANGE key start end`    | Promise |
| `setRange(offset, value)` | Immediate command terminator | `SETRANGE key offset value` | Promise |

These methods do not read or clear pending `SET` or counter-operation state.

## **11.3 Hash commands**

| Method                                   | Classification                  | Command intent                  | Return                                   |
| ---------------------------------------- | ------------------------------- | ------------------------------- | ---------------------------------------- |
| `hset(fieldOrObject, value = undefined)` | Validating immediate terminator | `HSET key ...fields`            | Promise, or synchronous flattening error |
| `hget(field)`                            | Immediate command terminator    | `HGET key field`                | Promise                                  |
| `hgetall()`                              | Immediate async terminator      | `HGETALL key`                   | Promise of a null-prototype object       |
| `hdel(...fields)`                        | Immediate command terminator    | `HDEL key ...fields`            | Promise                                  |
| `hexists(field)`                         | Immediate command terminator    | `HEXISTS key field`             | Promise                                  |
| `hincrBy(field, amount)`                 | Validating immediate terminator | `HINCRBY key field amount`      | Promise, or synchronous validation error |
| `hincrByFloat(field, amount)`            | Validating immediate terminator | `HINCRBYFLOAT key field amount` | Promise, or synchronous validation error |

`hgetall()` performs local normalization after the command resolves. The other methods generally expose the client result unchanged.

---

# **12. Promise-Returning Coordination Helpers**

| Method                            | Classification                     | Execution model                                                     | Return  |
| --------------------------------- | ---------------------------------- | ------------------------------------------------------------------- | ------- |
| `lock(token, options = {})`       | Immediate Promise-returning helper | Sends one `SET ... NX` command using helper-local TTL options       | Promise |
| `unlock(token)`                   | Async script helper                | Defines and runs a compare-and-delete Lua script                    | Promise |
| `getOrSet(factory, options = {})` | Async multi-step helper            | GET, factory evaluation, cloned SET-NX attempt, possible second GET | Promise |

## **12.1 `lock()`**

`lock()` ignores pending fluent TTL and condition state. It constructs its command from its own `options` argument.

Validation of its TTL occurs synchronously before `_executeCommand()` is called, so invalid TTL input can throw synchronously.

## **12.2 `unlock()`**

`unlock()` is declared `async`.

Missing script-manager support therefore produces a rejected Promise, even though the capability check appears before the first `await`.

It does not consume or clear pending fluent state.

## **12.3 `getOrSet()`**

`getOrSet()` is declared `async` and always returns a Promise.

Its write attempt uses:

```js
this.clone().reset().data(value).nx()
```

Consequently, pending value, TTL, condition, operation, and `ifNew` state from the original chain are not copied into that write attempt after the reset.

The original chain itself is not reset.

---

# **13. Complete Return-Type Summary**

| Return category                     | Methods                                                                                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same `KeyMutationChain`             | `data`, `value`, `set`, `json`, `asJson`, `buffer`, `text`, `number`, all TTL builders, `notExists`, `nx`, `xx`, `getOld`, `returnOld`, `ifNew`, all counter builders, `reset`, successful `assertSameSlot`; builder branch of `exists` |
| New `KeyMutationChain`              | `clone`                                                                                                                                                                                                                                 |
| Command array                       | `toCommand`, `command`                                                                                                                                                                                                                  |
| Preview object                      | `preview`, `dryRun`, `debug`                                                                                                                                                                                                            |
| Slot number                         | `slot`                                                                                                                                                                                                                                  |
| Slot information object             | `slotInfo`                                                                                                                                                                                                                              |
| Boolean                             | `sameSlot`                                                                                                                                                                                                                              |
| Metrics object                      | `metrics`                                                                                                                                                                                                                               |
| Promise of client/normalized result | `save`, `exec`, `get`, `del`, `delete`, `ttl`, `pttl`, `persist`, `touch`, `type`, `rename`, `renameNX`, `renameNx`, valid `applyTTL`, string methods, hash methods, `lock`, `unlock`, `getOrSet`; immediate branch of `exists`         |
| Context-dependent chain or Promise  | `exists`                                                                                                                                                                                                                                |

---

# **14. Synchronous Throws Versus Promise Rejections**

The return category determines how failures surface.

| Method category                                        | Validation/error timing                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------- |
| Ordinary builders                                      | Validation throws synchronously                                             |
| `toCommand()` and aliases                              | Compilation failures throw synchronously                                    |
| `preview()` and aliases                                | Compilation or slot failures throw synchronously                            |
| Slot diagnostics                                       | Slot-calculation failures throw synchronously                               |
| `clone()`                                              | Constructor/key-validation failure can throw synchronously                  |
| `save()`                                               | Chain compilation and execution failures reject its Promise                 |
| `exec()`                                               | Selection, compilation, and execution failures reject its Promise           |
| `get()` and `hgetall()`                                | Command or normalization failures reject their Promises                     |
| Simple immediate methods returning `_executeCommand()` | Client capability and client/Redis failures reject the returned Promise     |
| `rename()` / `renameNX()`                              | Slot validation can throw synchronously; execution failures reject          |
| `applyTTL()`                                           | Missing or unsupported TTL throws synchronously; execution failures reject  |
| `hset()`                                               | Hash flattening can throw synchronously; execution failures reject          |
| `hincrBy()` / `hincrByFloat()`                         | Numeric validation can throw synchronously; execution failures reject       |
| `lock()`                                               | TTL validation can throw synchronously; execution failures reject           |
| `unlock()`                                             | Capability and script failures reject because the method is async           |
| `getOrSet()`                                           | Read, factory, write, and parse failures reject because the method is async |
| `exists()`                                             | Builder branch can throw synchronously; command branch returns a Promise    |

Example:

```js
try {
  redis.chain('example').ex(0);
} catch (error) {
  // Synchronous builder validation.
}

try {
  await redis.chain('example').save();
} catch (error) {
  // Rejected Promise from async save().
}
```

---

# **15. Reuse and Isolation Patterns**

## **15.1 Reuse one chain deliberately**

```js
const chain = redis
  .chain('status:42')
  .text('active');

await chain.save();

chain
  .text('inactive')
  .ex(60);

await chain.save();
```

The second value builder replaces the pending value. The same chain remains in use.

## **15.2 Clone a configured base**

```js
const base = redis
  .chain('session:42')
  .ex(60);

const createOnly = base
  .clone()
  .text('new')
  .nx();

const updateOnly = base
  .clone()
  .text('existing')
  .xx();

console.log(createOnly.toCommand());
console.log(updateOnly.toCommand());
```

The two clones hold independent condition and pending-value fields.

## **15.3 Reset before switching operation type**

```js
const chain = redis
  .chain('counter:42')
  .incrBy(5);

await chain.exec();

chain
  .reset()
  .text('0');

await chain.save();
```

Without `reset()`, setting a value would not remove the existing `INCRBY` operation, and `exec()` would continue to prioritize that operation.

---

# **16. Mutability and Concurrent Use**

The module does not implement locking, snapshots, or synchronization around fluent state mutation.

A shared chain can therefore be changed by one code path while another code path intends to reuse it.

```js
const chain = redis.chain('example');

chain.text('first');
const firstCommand = chain.toCommand();

chain.text('second');
const secondCommand = chain.toCommand();
```

The two compiled arrays are separate:

```js
firstCommand;
// ['SET', 'example', 'first']

secondCommand;
// ['SET', 'example', 'second']
```

However, compiled arrays contain shallow key/value references. Mutable Buffer or object values are not universally deep-copied by compilation.

Use separate chains or `clone()` when independent fluent mutation is required. `clone()` itself is only partly deep: arbitrary object values remain shared.

---

# **17. Code/Comment Mismatch**

> **`asJson()` behavior**
>
> The method comment says that it “optionally sets JSON value when value is provided.” The executable signature accepts no argument:
>
> ```js
> asJson()
> ```
>
> Its only state change is:
>
> ```js
> this._parse = 'json';
> ```
>
> It therefore affects later `get()` parsing only. It does not set a value, serialize data, execute `GET`, or return a Promise.

---

# **18. Fluent-State Invariants**

| Invariant                                                         | Confirmed behavior                |
| ----------------------------------------------------------------- | --------------------------------- |
| Builders mutate the existing chain                                | Yes                               |
| Most builders return `this`                                       | Yes                               |
| `clone()` returns a separate chain object                         | Yes                               |
| Terminal execution resets the chain                               | No                                |
| Repeated terminal execution is prevented                          | No                                |
| SET and counter state can coexist                                 | Yes                               |
| `toCommand()` prioritizes operation state                         | Yes                               |
| `exec()` prioritizes operation state                              | Yes                               |
| `save()` prioritizes operation state                              | No; it always selects `SET`       |
| Immediate command methods automatically execute pending SET state | No                                |
| Immediate command methods clear pending state                     | No                                |
| A later value builder replaces an earlier value                   | Yes                               |
| A later counter builder replaces an earlier counter operation     | Yes                               |
| Repeating the same TTL mode can update its value                  | Yes                               |
| Different TTL modes can coexist                                   | No                                |
| Repeating the same condition is accepted                          | Yes                               |
| `NX` and `XX` can coexist                                         | No                                |
| `getOld()` can be disabled without reset                          | No public method                  |
| `ifNew()` can be disabled without reset                           | No public method                  |
| `asJson()` can switch back to raw parsing without reset           | No public method                  |
| `exists()` always returns a Promise                               | No                                |
| `exec()` is a Redis transaction API                               | No                                |
| `dryRun()` contacts Redis                                         | No                                |
| `preview()` can calculate a slot                                  | Yes                               |
| Slot diagnostics route commands                                   | No                                |
| `metrics()` returns the live internal metrics object              | No; it returns a shallow snapshot |
| `reset()` clears metric counts                                    | No                                |

Reply: “Begin Chapter 4” to continue.
