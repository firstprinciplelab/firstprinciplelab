# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**

## **CHAPTER 1 — Introduction, Scope, and Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/client.js`, `src/redis/utils/crc16.js`, `src/redis/utils/scripts.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Module Summary**

`src/redis/skins/fluent/chain.js` defines RawNode Redis’s fluent, mutable, single-key command builder.

Its primary export, `KeyMutationChain`, associates one Redis key with:

* A pending value.
* Optional `SET` expiration and condition options.
* Optional old-value return behavior.
* A pending numeric counter operation.
* Immediate key, string, and hash command helpers.
* Redis Cluster slot diagnostics.
* Small Lua-backed coordination helpers.
* Optional chain-local callbacks and metrics.

The chain compiles commands into ordinary command arrays and delegates transport to a RawNodeRedis-compatible client through:

```js
client.sendCommand(commandArray)
```

It does not open a connection, encode RESP frames, parse replies, route cluster commands, manage transactions, or own the underlying client lifecycle.

The chain is **mutable and reusable**. Builder calls change the same chain instance and generally return `this`. Executing a command does not automatically clear the configured value, TTL, condition, parsing mode, or counter operation.

---

# **2. Documentation Set**

1. **Introduction, Scope, and Mental Model**
2. **Construction, Key Validation, Options, and Internal State**
3. **Fluent State, Chainability, Builders, Inspectors, and Terminators**
4. **Value Preparation: Raw, Text, Number, Buffer, and JSON**
5. **SET Compilation: TTL Modes, NX/XX, KEEPTTL, and Old-Value Returns**
6. **Command Inspection, Preview Redaction, Clone, and Reset**
7. **GET, JSON Parsing, Key Lifecycle, and Rename Operations**
8. **Counters, `exec()`, TTL Application, `ifNew()`, and Lua/Fallback Semantics**
9. **String and Hash Command Helpers**
10. **Cluster Slot Diagnostics and Same-Slot Validation**
11. **Lock, Unlock, and Race-Aware `getOrSet()`**
12. **Observers, Client Listener Callbacks, Metrics, and Redaction**
13. **Errors, Validation, Failure Propagation, and External Redis Errors**
14. **Performance, Atomicity, Security, and Runtime Compatibility**
15. **Production Recipes**
16. **Troubleshooting**
17. **FAQ and Reference Appendix**

---

# **3. Position Within RawNode Redis**

`KeyMutationChain` belongs to RawNode Redis’s high-level fluent command layer.

The current `RawNodeRedis` client constructs it through three equivalent client methods:

```js
redis.chain(key, options)
redis.key(key, options)
redis.forKey(key, options)
```

Each method returns a new `KeyMutationChain` associated with the supplied key.

The current package root re-exports `KeyMutationChain`, making the class package-public through the root `rawnode-redis` entrypoint. `KeyMutationChainError` is exported by `chain.js` but is not re-exported by the current root entrypoint.

| Export                  | Type             | Current classification                  | Purpose                                                           | Stability                                   |
| ----------------------- | ---------------- | --------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| `KeyMutationChain`      | Class            | Package-public export and module export | Builds, inspects, and executes commands centered on one Redis key | Public                                      |
| `KeyMutationChainError` | `Error` subclass | Module export only                      | Represents validation and compilation errors created by the chain | Package-public reachability not established |

The constructor is also callable directly:

```js
new KeyMutationChain(client, key, options)
```

Direct construction requires a compatible client object. Most command methods eventually require:

```js
client.sendCommand(commandArray)
```

Lua-backed helpers additionally depend on:

```js
client.scripts.define(name, lua, metadata)
client.scripts.run(name, numKeys, args)
```

---

# **4. Responsibility Boundary**

## **4.1 What the chain owns**

`KeyMutationChain` owns or coordinates:

| Responsibility             | Behavior                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| Key association            | Retains one `string`, `Buffer`, `Uint8Array`, or `ArrayBuffer` key                                        |
| Fluent mutation state      | Stores a pending value, TTL mode, condition, old-value flag, counter operation, and parsing mode          |
| Local validation           | Validates key types, value rules, positive integer TTLs, option conflicts, and selected numeric arguments |
| Value preparation          | Supports raw, text, finite-number, binary, and explicit JSON preparation                                  |
| `SET` compilation          | Produces a command in the order `SET key value [TTL] [condition] [GET]`                                   |
| Counter compilation        | Produces one configured `INCR`, `INCRBY`, `INCRBYFLOAT`, `DECR`, or `DECRBY` command                      |
| Immediate helpers          | Builds and executes selected key, string, and hash commands                                               |
| Local result normalization | Optionally parses `GET` as JSON and maps `HGETALL` arrays into a null-prototype object                    |
| Slot diagnostics           | Calls the imported `calculateSlot()` utility                                                              |
| Coordination helpers       | Implements small lock, unlock, and race-aware get-or-set workflows                                        |
| Chain observability        | Maintains optional chain-local counters and invokes configured callbacks                                  |

## **4.2 What the chain delegates**

| Delegated responsibility           | Owner                                                |
| ---------------------------------- | ---------------------------------------------------- |
| Command transport                  | `client.sendCommand(args)`                           |
| RESP argument encoding             | The client and its encoder path                      |
| Reply parsing                      | The client and parser path                           |
| Socket connection and reconnection | The underlying client/connection                     |
| Redis command execution            | Redis server                                         |
| Redis Cluster slot calculation     | `src/redis/utils/crc16.js` through `calculateSlot()` |
| Actual cluster routing             | Cluster-aware client implementation, not the chain   |
| Script loading and execution       | `client.scripts`                                     |
| Transaction ownership              | Transaction APIs outside this module                 |
| Pipeline batching                  | Client pipeline APIs outside this module             |
| Client shutdown                    | The underlying client                                |

> **Boundary rule**
>
> A command array produced by the chain is not proof that the command has been encoded, admitted to a socket, routed, executed, or acknowledged. Those stages belong to the client, transport, topology implementation, and Redis server.

---

# **5. When to Use `KeyMutationChain`**

Use the chain when an operation is naturally centered on one Redis key and fluent state makes the intent clearer.

Typical uses include:

* Building `SET` with one TTL mode.
* Adding `NX` or `XX`.
* Requesting the previous value with `SET GET`.
* Explicitly serializing a JSON value.
* Parsing a later `GET` as JSON.
* Storing a `Buffer`, `Uint8Array`, or `ArrayBuffer`.
* Executing a counter and optionally applying a TTL.
* Running immediate key, string, or hash commands against the associated key.
* Inspecting a command before execution.
* Checking Redis Cluster slot compatibility before rename operations.
* Acquiring a small `SET ... NX` lock token.
* Releasing a matching token with the provided Lua helper.
* Implementing a race-aware cache fill with `getOrSet()`.
* Recording chain-local command metrics or callback observations.

A representative `SET` builder is:

```js
redis
  .chain('profile:42')
  .json({ active: true })
  .ex(60)
  .nx()
  .save();
```

The chain prepares the command state and `save()` sends the resulting command through the client.

---

# **6. When Not to Use It**

| Requirement                                           | Why this chain is not the correct owner                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Opening or closing Redis connections                  | The chain retains a client reference but does not create or close sockets                 |
| Executing unrelated commands as one batch             | Use the client pipeline API; the chain is associated with one key                         |
| `MULTI`/`EXEC` transaction ownership                  | `exec()` here is a chain terminator, not Redis transaction execution                      |
| Atomic execution of arbitrary multi-command workflows | Only specific single-command or Lua-backed paths are present                              |
| Cluster node selection or redirection handling        | Slot helpers diagnose keys but do not route commands                                      |
| Pub/Sub subscription management                       | No subscription connection or handler registry exists here                                |
| Redis Streams consumption                             | No stream controller or consumer lifecycle exists here                                    |
| A complete distributed-lock protocol                  | `lock()` and `unlock()` are small token helpers, not Redlock or a lease-management system |
| Exactly-once cache population                         | `getOrSet()` may run multiple factories concurrently                                      |
| Automatic object serialization through `.data()`      | Raw value storage deliberately performs no JSON serialization                             |

The current client exposes separate pipeline and transaction surfaces. Those adjacent APIs should be used when command batching or transaction ownership is the actual requirement.

---

# **7. Public-Surface Overview**

This chapter introduces the surface without replacing the detailed API chapters.

## **7.1 Construction and visible properties**

```js
new KeyMutationChain(client, key, options = {})
```

A constructed chain exposes these runtime-visible properties:

| Property  | Purpose                                                | Classification       |
| --------- | ------------------------------------------------------ | -------------------- |
| `client`  | Client used for command execution and optional scripts | Visible but unstable |
| `key`     | Redis key associated with this chain                   | Visible but unstable |
| `options` | Normalized chain options                               | Visible but unstable |

The constructor validates the key synchronously. Accepted key types are exactly:

```txt
string
Buffer
Uint8Array
ArrayBuffer
```

Internal fields such as `_value`, `_ttl`, `_condition`, `_op`, `_parse`, `_serializer`, and `_metrics` are implementation machinery rather than stable public API.

## **7.2 Value preparation**

| Purpose                   | Public methods               |
| ------------------------- | ---------------------------- |
| Raw value                 | `data()`, `value()`, `set()` |
| JSON serialization        | `json()`                     |
| JSON parsing mode         | `asJson()`                   |
| Binary value              | `buffer()`                   |
| String conversion         | `text()`                     |
| Finite numeric conversion | `number()`                   |

`data()`, `value()`, and `set()` are aliases for raw storage. They do not invoke `JSON.stringify()`.

`json()` serializes immediately and synchronously. `asJson()` changes later `GET` parsing; it does not serialize a pending value and does not execute a command.

## **7.3 `SET` options**

| Purpose                    | Public methods                          |
| -------------------------- | --------------------------------------- |
| Relative seconds           | `expire()`, `ex()`                      |
| Relative milliseconds      | `expireMs()`, `px()`                    |
| Absolute Unix seconds      | `expireAt()`, `exAt()`                  |
| Absolute Unix milliseconds | `expireAtMs()`, `pxAt()`                |
| Preserve existing TTL      | `keepTTL()`                             |
| Set only when absent       | `notExists()`, `nx()`                   |
| Set only when present      | `xx()` and context-dependent `exists()` |
| Return old value           | `getOld()`, `returnOld()`               |

The compiled order is:

```txt
SET key value
    [EX seconds | PX milliseconds | EXAT unix-seconds | PXAT unix-ms | KEEPTTL]
    [NX | XX]
    [GET]
```

Only one TTL mode and one condition mode can be active at a time.

## **7.4 Inspection and reusable state**

```txt
toCommand()
command()
dryRun()
preview()
debug()
clone()
reset()
```

These methods support command compilation, redacted inspection, state copying, and state clearing.

`toCommand()` and `preview()` perform no Redis network operation. They can nevertheless throw synchronously when the state is invalid or when slot calculation fails.

## **7.5 Execution and immediate commands**

| Category                            | Public methods                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Compiled `SET` execution            | `save()`                                                                              |
| Generic `SET` or counter terminator | `exec()`                                                                              |
| Read and key lifecycle              | `get()`, `del()`, `delete()`, `ttl()`, `pttl()`, `persist()`, `touch()`, `type()`     |
| Rename                              | `rename()`, `renameNX()`, `renameNx()`                                                |
| Standalone TTL application          | `applyTTL()`                                                                          |
| Counter builders                    | `incr()`, `incrBy()`, `incrByFloat()`, `decr()`, `decrBy()`                           |
| String commands                     | `append()`, `strlen()`, `getRange()`, `setRange()`                                    |
| Hash commands                       | `hset()`, `hget()`, `hgetall()`, `hdel()`, `hexists()`, `hincrBy()`, `hincrByFloat()` |

Counter methods are builders. They do not execute until `exec()`.

Most key, string, and hash helpers execute immediately and do not consume or clear pending `SET` state.

## **7.6 Slot, coordination, and observability helpers**

| Category                | Public methods                                           |
| ----------------------- | -------------------------------------------------------- |
| Slot diagnostics        | `slot()`, `slotInfo()`, `sameSlot()`, `assertSameSlot()` |
| Lock helpers            | `lock()`, `unlock()`                                     |
| Race-aware cache helper | `getOrSet()`                                             |
| Chain-local counters    | `metrics()`                                              |
| Counter TTL policy      | `ifNew()`                                                |

`ifNew()` is associated with the counter-plus-TTL execution path. It is not an alias for `NX`.

---

# **8. Mental Model**

A `KeyMutationChain` has two broad command styles.

## **8.1 Mutable builder followed by compilation or execution**

Builder methods mutate stored state:

```txt
value
TTL
condition
old-value flag
counter operation
if-new flag
GET parsing mode
```

That state is later:

* Compiled by `toCommand()`.
* Inspected by `preview()`.
* Executed as `SET` by `save()`.
* Executed as a counter or `SET` by `exec()`.

```txt
RawNodeRedis-compatible client
        │
        └──► new KeyMutationChain(client, key, options)
                    │
                    ├── mutable builder state
                    │     value
                    │     TTL
                    │     NX / XX
                    │     GET-old flag
                    │     counter operation
                    │
                    ├── inspection
                    │     toCommand()
                    │     preview()
                    │     clone()
                    │     reset()
                    │     slot()
                    │
                    └── terminator
                          save()
                          exec()
                          get()
                          del()
                          string/hash helper
                          lock()
                          getOrSet()
                              │
                              ▼
                    client.sendCommand(args)
                              │
                              ▼
                         Redis server
```

## **8.2 Immediate command execution**

Methods such as `get()`, `del()`, `append()`, and `hget()` construct a command and immediately call the client.

For example:

```js
chain.append('suffix');
```

uses the associated key to execute:

```js
['APPEND', chain.key, 'suffix']
```

Pending `SET` or counter state is not automatically incorporated into this command.

---

# **9. `SET` State Flow**

```txt
data() / json() / buffer() / text() / number()
                         │
                         ├── TTL
                         │     EX | PX | EXAT | PXAT | KEEPTTL
                         │
                         ├── condition
                         │     NX | XX
                         │
                         └── optional old-value return
                               GET
                                │
                                ▼
                     internal SET compiler
                                │
                                ▼
        ['SET', key, value, ...ttl, ...condition, ...get]
                                │
                       ┌────────┴────────┐
                       ▼                 ▼
                  toCommand()          save()
                  preview()              │
                                         ▼
                               client.sendCommand(args)
```

Compilation requires a configured value. A TTL, condition, or `GET` flag alone is not sufficient.

---

# **10. Mutable-State Lifecycle**

The chain has no socket lifecycle and no disposal method. Its lifecycle is the lifecycle of a mutable JavaScript object.

```txt
construct
   │
   ├── validate key synchronously
   ▼
empty fluent state
   │
   ├── mutate with builder methods
   ├── execute immediate commands
   ├── inspect compiled state
   └── execute save()/exec()
           │
           ├── state remains configured
           ├── clone() creates another chain
           └── reset() clears fluent mutation state
```

Important lifecycle properties:

* Builder methods generally return the same chain.
* Terminal execution does not reset the chain.
* `clone()` produces a separate chain object.
* `reset()` keeps `client`, `key`, normalized options, and existing metric counters.
* The chain itself owns no sockets, workers, intervals, or reconnect timers.
* No chain-specific cleanup call is required.
* Client cleanup remains the application’s responsibility.
* Until reset or garbage collection, the chain retains references to its key, client, options, and pending raw value.

---

# **11. Command and Reply Model**

The chain primarily exposes results returned by the client. It does not define a universal Redis reply conversion policy.

| Layer                     | Behavior                                                                          |
| ------------------------- | --------------------------------------------------------------------------------- |
| RawNode Redis chain sends | A JavaScript command array such as `['SET', key, value, 'EX', 60]`                |
| Redis normally replies    | ⚠️ External Redis behavior determined by the command, options, and Redis version  |
| Chain exposes             | Usually the client result unchanged; selected methods perform local normalization |

Local normalization is limited and explicit:

* `get()` can parse a non-null reply with `JSON.parse()`.
* Buffer and `Uint8Array` replies are decoded as UTF-8 before that JSON parse.
* `hgetall()` converts an alternating field/value array into an object with a null prototype.
* Most other helpers pass the client/Redis result through.

Encoder and parser behavior outside these transformations belongs to the underlying client.

---

# **12. Minimal Quick Start**

The current package entrypoint exports `RawNodeRedis`, and the client exposes `chain()`.

This example requires a reachable Redis server at `127.0.0.1:6379`.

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

  const writeResult = await redis
    .chain(key)
    .json({
      active: true,
      role: 'member',
    })
    .ex(60)
    .save();

  const value = await redis
    .chain(key)
    .asJson()
    .get();

  console.log({
    writeResult,
    value,
  });
} finally {
  await redis.close();
}
```

The first chain prepares and sends a command equivalent to:

```js
[
  'SET',
  'session:42',
  '{"active":true,"role":"member"}',
  'EX',
  60,
]
```

The second chain sends:

```js
['GET', 'session:42']
```

The handling of those results is separated as follows:

| Layer                  | Behavior                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| Chain sends            | One `SET` command followed by one `GET` command                                             |
| Redis normally replies | ⚠️ External Redis behavior                                                                  |
| Chain exposes          | `save()` passes the client result through; `asJson().get()` parses a non-null reply as JSON |

`writeResult` should therefore be treated as a client/Redis-controlled result rather than a chain-defined constant.

---

# **13. Confirmed Limitations and Operational Caveats**

| Limitation                                           | Consequence                                                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| The chain is mutable                                 | Reusing one instance can carry earlier state into later operations                                                                     |
| Terminal methods do not reset state                  | Call `reset()` or construct/clone another chain when independent state is required                                                     |
| `.data()` does not serialize JSON                    | Use `.json(value)` for explicit JSON serialization                                                                                     |
| `json: true` does not make `.data(value)` serialize  | The option initializes internal JSON markers and enables JSON parsing, but the pending raw value remains unchanged                     |
| `exists()` has two return modes                      | With no `SET` state it returns a Promise for `EXISTS`; with `SET` state it applies `XX` and returns the chain                          |
| `ifNew()` is not `NX`                                | It changes only the counter-plus-TTL execution branch                                                                                  |
| Counter plus TTL can require multiple commands       | Without the Lua `ifNew()` path, the counter and TTL application are not atomic as a unit                                               |
| The no-script counter fallback is race-prone         | Comparing the counter result with an expected initial value does not prove creation under every existing-value or concurrency scenario |
| Counter `KEEPTTL` handling is limited                | The counter Lua helper has no `KEEPTTL` branch, while standalone `applyTTL()` rejects `KEEPTTL`                                        |
| Slot checks do not route commands                    | They only calculate and compare Redis Cluster slots                                                                                    |
| Rename slot validation is enabled by default         | A standalone client can receive a local cross-slot validation error unless `validateClusterKeys: false` is configured                  |
| `lock()` is acquisition only                         | No renewal, fencing token, quorum, failover ownership, or Redlock protocol is implemented                                              |
| `unlock()` requires script support                   | It cannot operate with only `sendCommand()`                                                                                            |
| `getOrSet()` is not single-flight                    | Multiple callers may execute the factory concurrently                                                                                  |
| Immediate helpers ignore pending builder state       | Calling `append()`, `hget()`, or another immediate method does not execute or clear a pending `SET`                                    |
| Preview redaction is positional                      | It is not a general secret detector                                                                                                    |
| Callback payloads contain the key                    | Key names are not redacted by the chain                                                                                                |
| Script-backed paths can bypass chain command metrics | Not every Lua execution increments `_executeCommand()` counters                                                                        |
| The chain does not own client cleanup                | Applications must close or otherwise manage the underlying client                                                                      |

---

# **14. Code/Comment Mismatch**

> **`asJson()` JSDoc mismatch**
>
> The method comment says it “optionally sets JSON value when value is provided.” The executable method accepts no parameter and only performs:
>
> ```js
> this._parse = 'json';
> ```
>
> Therefore, `asJson()` changes later `GET` parsing only. It does not set, serialize, or execute a value.

---

# **15. Stability Classification**

| Surface                                                                                         | Classification                                                 |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `KeyMutationChain` root export                                                                  | Package-public                                                 |
| `KeyMutationChain` constructor and non-underscore methods                                       | Public instance API                                            |
| Returned chain instances                                                                        | Public-by-return API                                           |
| Preview, metrics, and slot-information objects                                                  | Public-by-return API                                           |
| `KeyMutationChainError`                                                                         | Module export; not currently re-exported from the package root |
| `client`, `key`, `options`                                                                      | Visible but unstable                                           |
| `_value`, `_serializer`, `_parse`, `_ttl`, `_condition`, `_getOld`, `_op`, `_ifNew`, `_metrics` | Internal machinery                                             |
| `_` methods and Lua script registry names                                                       | Internal / unstable                                            |
| `VALUE_MISSING`, TTL constants, condition constants, helper functions                           | Internal / not exported                                        |

Reply: “Begin Chapter 2” to continue.
