# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 7 — Transactions and Fluent Key Chains**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/index.js`, `src/redis/config/options.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/skins/fluent/chain.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/utils/crc16.js`, `src/redis/core/encoders.js`, `src/redis/public/errors.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` exposes two stateful command-building surfaces:

* `TransactionChain` for `WATCH`, `MULTI`, queued commands, and `EXEC`.
* `KeyMutationChain` for building or immediately executing commands centered on one Redis key.

Both classes are package-public exports and public-by-return APIs from `RawNodeRedis`. They delegate actual command dispatch to the client rather than owning sockets, encoders, parsers, or pending-reply queues.

A transaction chain can acquire an exclusive transaction-role client, keep `WATCH` and `EXEC` on that connection, validate Redis Cluster slot compatibility, and return either the raw `EXEC` result or a detailed execution record. A key chain provides fluent value shaping, `SET` options, immediate key and hash operations, counter-plus-TTL helpers, JSON conversion, slot inspection, and small script-backed coordination helpers.

---

# **2. What Problems Do These APIs Solve?**

## **2.1 Challenge 1 — Redis transactions require connection affinity**

Redis transaction control is connection-scoped:

```txt
WATCH
MULTI
queued commands
EXEC
```

Those commands must target the same Redis connection for the transaction to behave as intended.

`TransactionChain` can hold a transaction-role pool lease so that its control commands and queued transaction sequence use the same dedicated `RawNodeRedis` client.

## **2.2 Challenge 2 — Transaction commands must be collected before `MULTI`**

Applications often need to build a variable command set before execution.

```js
const tx = redis.multi();

tx
  .set('profile:{42}:state', 'active')
  .get('profile:{42}:state');

const result = await tx.exec();
```

The chain stores commands locally. It does not send `MULTI` or the queued commands until `exec()`.

## **2.3 Challenge 3 — `WATCH` must happen before application work**

Optimistic transactions often require this sequence:

```txt
WATCH key
read current state
calculate next state
MULTI
queue mutation
EXEC
```

`watch()` and `watchNow()` are immediate control operations rather than locally queued transaction commands.

## **2.4 Challenge 4 — Redis Cluster transactions need a routing key and one slot**

The transaction helper extracts or accepts key hints, calculates Redis Cluster slots, and can reject transactions whose known keys do not hash to the same slot.

The same validation is enabled by default even on the standalone base client.

## **2.5 Challenge 5 — Common key operations are repetitive**

A normal conditional `SET` can require manually assembling several Redis tokens:

```js
['SET', key, value, 'PX', 30_000, 'NX', 'GET']
```

`KeyMutationChain` provides a fluent builder:

```js
await redis
  .key(key)
  .text(value)
  .px(30_000)
  .nx()
  .getOld()
  .save();
```

## **2.6 Challenge 6 — Some key operations need more than one Redis command**

A counter that receives a TTL only when first created cannot always be represented as one ordinary counter command.

The key chain can:

* Use a script-backed counter-plus-TTL-if-new path when `client.scripts` is available.
* Fall back to a counter followed by TTL application when that manager is absent.
* Expose the limitations of that fallback rather than claiming transaction or lock guarantees.

---

# **3. Public Surface and Classification**

| Surface                 | Kind                    | Classification                                 | Purpose                                                 | Package reachability                  |
| ----------------------- | ----------------------- | ---------------------------------------------- | ------------------------------------------------------- | ------------------------------------- |
| `multi()`               | `RawNodeRedis` method   | Public instance API                            | Create a transaction chain                              | `RawNodeRedis` package surface        |
| `transaction()`         | `RawNodeRedis` method   | Public instance API                            | Create a chain or run a managed transaction             | `RawNodeRedis` package surface        |
| `tx()`                  | `RawNodeRedis` method   | Public instance API                            | Alias of `transaction()`                                | `RawNodeRedis` package surface        |
| `withTransaction()`     | `RawNodeRedis` method   | Public instance API                            | Run a managed transaction handler with optional retries | `RawNodeRedis` package surface        |
| `TransactionChain`      | Class returning a Proxy | Package-public export and public-by-return API | Build and execute a connection-affine transaction       | Named export from `rawnode-redis`     |
| `chain()`               | `RawNodeRedis` method   | Public instance API                            | Create a fluent single-key chain                        | `RawNodeRedis` package surface        |
| `key()`                 | `RawNodeRedis` method   | Public instance API                            | Alias of `chain()`                                      | `RawNodeRedis` package surface        |
| `forKey()`              | `RawNodeRedis` method   | Public instance API                            | Alias of `chain()`                                      | `RawNodeRedis` package surface        |
| `KeyMutationChain`      | Class                   | Package-public export and public-by-return API | Build and execute key-focused commands                  | Named export from `rawnode-redis`     |
| `TransactionChainError` | Error class             | Supporting-module export                       | Transaction validation and orchestration failures       | Not re-exported from the package root |
| `KeyMutationChainError` | Error class             | Supporting-module export                       | Key-chain validation and conversion failures            | Not re-exported from the package root |

> **API boundary**
>
> `TransactionChain` and `KeyMutationChain` are public. Their underscore-prefixed fields and methods, held pool leases, local command arrays, and routing state are internal.

---

# **4. RawNodeRedis Transaction Entry Points**

## **4.1 `multi()`**

### **Signature**

```js
multi(options = {}): TransactionChain
```

`multi()` creates and returns a new `TransactionChain`.

It does not send Redis `MULTI` at construction time.

```js
const tx = redis.multi();

console.log(tx.length); // 0
```

## **4.2 `transaction()`**

### **Signatures**

```js
transaction(options = {}): TransactionChain

transaction(
  handler: (tx: TransactionChain) => unknown,
): Promise<unknown>

transaction(
  options: object,
  handler: (context: {
    redis: RawNodeRedis,
    tx: TransactionChain,
    attempt: number,
  }) => unknown,
): Promise<unknown>
```

Behavior is selected from the argument types.

| Invocation                      | Behavior                                                     |
| ------------------------------- | ------------------------------------------------------------ |
| `transaction()`                 | Returns a new chain                                          |
| `transaction(options)`          | Returns a new chain using those options                      |
| `transaction(handler)`          | Runs `withTransaction()` and passes only `tx` to the handler |
| `transaction(options, handler)` | Runs `withTransaction()` and passes the full context object  |

### **Handler-shape distinction**

```js
await redis.transaction(async (tx) => {
  tx.set('account:{42}', 'active');
});
```

The one-function shorthand receives the transaction chain directly.

```js
await redis.transaction(
  {
    watch: ['account:{42}'],
    retries: 3,
  },
  async ({ redis, tx, attempt }) => {
    // Full managed context.
  },
);
```

The options-plus-handler form receives `{ redis, tx, attempt }`.

## **4.3 `tx()`**

```js
tx(optionsOrHandler = {}, maybeHandler = undefined)
```

`tx()` delegates directly to `transaction()` and has the same overload behavior.

## **4.4 `withTransaction()`**

### **Signature**

```js
withTransaction(
  options = {},
  handler,
): Promise<unknown>
```

The handler must be a function. Because `withTransaction()` is async, an invalid handler produces a rejected Promise containing:

```txt
TypeError: withTransaction(options, handler) expects a handler function.
```

---

# **5. Transaction Mental Model**

```txt
redis.multi(options)
        │
        ▼
TransactionChain Proxy
        │
        ├─► queue commands locally
        │      tx.set(...)
        │      tx.get(...)
        │      tx.raw(...)
        │
        ├─► optionally send WATCH immediately
        │      tx.watch(...)
        │      tx.watchNow(...)
        │
        ├─► collect key hints and validate slots
        │
        ▼
tx.exec()
        │
        ├─► optionally acquire transaction-role lease
        ├─► await WATCH control commands
        ├─► send MULTI
        ├─► send each queued command
        ├─► send EXEC
        ├─► collect replies
        └─► release or destroy transaction lease
```

The local chain is not itself a Redis transaction until `exec()` sends `MULTI`.

---

# **6. Transaction State Model**

`TransactionChain` uses these exact internal state strings:

```txt
building
watching
executing
executed
discarded
failed
```

```txt
                         watch()
building ─────────────────────────► watching
   │                                   │
   │ exec()                            │ exec()
   └──────────────────┬────────────────┘
                      ▼
                  executing
                  ┌───┴────┐
                  │        │
             success    error/timeout
                  │        │
                  ▼        ▼
              executed   failed

building / watching
          │
          └─► discard() ─► discarded

executed / discarded / failed
          │
          └─► reset() ─► building
```

An optimistic-lock abort does **not** create a separate state. When Redis `EXEC` returns `null`:

```txt
state()     = "executed"
isExecuted() = true
isAborted()  = true
lastResult() = null
```

---

# **7. Transaction Options**

`TransactionChain` applies its own normalization independently of the main client’s options.

| Option                | Type                      |                      Default | Meaning                                                          |
| --------------------- | ------------------------- | ---------------------------: | ---------------------------------------------------------------- |
| `validateClusterKeys` | Boolean                   |                       `true` | Validate known keys as one Redis Cluster slot before execution   |
| `observable`          | Boolean                   |                      `false` | Enable transaction event forwarding                              |
| `redact`              | Boolean                   |                       `true` | Redact selected values in `preview()`                            |
| `detailed`            | Boolean                   |                      `false` | Return a detailed execution object                               |
| `commandLimit`        | Positive safe integer     |                     `100000` | Maximum locally queued transaction commands                      |
| `timeoutMs`           | Positive finite number    |                          `0` | Whole `MULTI`/commands/`EXEC` race timeout; `0` disables         |
| `isolate`             | Boolean                   |                       `true` | Request a dedicated transaction-role lease when available        |
| `acquireTimeoutMs`    | Positive finite number    |                       `5000` | Pool acquisition timeout                                         |
| `destroyLeaseOnError` | Boolean                   |                       `true` | Destroy the leased client after an execution failure             |
| `events`              | Dispatcher object         |                       `null` | Receives `redis:transaction:*` events                            |
| `observer`            | Function or object        |                       `null` | Receives transaction lifecycle callbacks                         |
| `keys`                | Array                     |                         `[]` | Initial key hints for routing and slot validation                |
| `watch`               | Array                     | Not a chain-normalized field | Used by `RawNodeRedis.withTransaction()` to call `watchNow()`    |
| `retries`             | Non-negative safe integer |                          `0` | Used by `RawNodeRedis.withTransaction()` for strict-`null` retry |

## **7.1 Profile interaction**

`isolate` defaults to true in the chain, but isolation also requires the client’s role support.

| Client configuration         | Transaction execution path                             |
| ---------------------------- | ------------------------------------------------------ |
| `roles.enabled: true`        | Transaction chain can acquire an exclusive role client |
| `roles.enabled: false`       | Transaction uses the supplied client directly          |
| Client lacks `acquireRole()` | Transaction uses the supplied client directly          |
| `isolate: false`             | Transaction uses the supplied client directly          |

Current profile defaults are:

```txt
compat:     roles.enabled = false
enterprise: roles.enabled = true
```

> **Connection-exclusivity warning**
>
> With the default `compat` profile, transactions run on the main shared connection unless roles are explicitly enabled. The chain still sends its transaction commands through one client, but it does not prevent unrelated commands from sharing that connection.

---

# **8. Transaction Proxy and Dynamic Command Capture**

The constructor returns a Proxy around the `TransactionChain` instance.

## **8.1 Non-thenable behavior**

```js
tx.then === undefined
```

The chain is deliberately non-thenable.

```js
const tx = redis.multi();
const same = await tx;

console.log(same === tx); // true
```

`await tx` does not execute the transaction.

## **8.2 Dynamic command methods**

An unknown string property becomes a command-capture function.

```js
tx
  .sadd('set:{42}', 'a')
  .scard('set:{42}');
```

This queues:

```js
[
  ['SADD', 'set:{42}', 'a'],
  ['SCARD', 'set:{42}'],
]
```

The property name is uppercased.

## **8.3 Typographical errors are not detected locally**

```js
tx.gett('account:{42}');
```

queues:

```js
['GETT', 'account:{42}']
```

⚠️ **External Redis behavior:** Redis normally returns an unknown-command error if the command is unsupported.

## **8.4 Existing method names take precedence**

Names such as:

```txt
exec
discard
watch
state
commands
set
get
```

resolve to the chain’s actual methods rather than generic dynamic commands.

Use `raw()` when exact command-array control is needed.

---

# **9. Transaction Command-Capture API**

## **9.1 Generic capture**

| Member         | Signature                | Returns    | Behavior                                 |
| -------------- | ------------------------ | ---------- | ---------------------------------------- |
| `command()`    | `command(name, ...args)` | Same chain | Normalizes the name and queues a command |
| `raw()`        | `raw(commandArray)`      | Same chain | Normalizes and queues a command array    |
| `add()`        | `add(commandArray)`      | Same chain | Alias of `raw()`                         |
| Dynamic method | `<name>(...args)`        | Same chain | Queues `[UPPERCASE_NAME, ...args]`       |

`command()` emits `transaction:queued` when observability is active.

`raw()` and `add()` do not currently emit that event.

## **9.2 Specialized transaction methods**

| Method                              | Queued command                       |
| ----------------------------------- | ------------------------------------ |
| `set(key, value, ...options)`       | `SET key value ...options`           |
| `get(key)`                          | `GET key`                            |
| `del(...keys)`                      | `DEL ...keys`                        |
| `hset(key, field, value)`           | `HSET key field value`               |
| `hset(key, objectOrMapOrFlatArray)` | Flattened `HSET` arguments           |
| `expire(key, seconds)`              | `EXPIRE key seconds`                 |
| `incr(key)`                         | `INCR key`                           |
| `incrBy(key, amount)`               | `INCRBY key amount`                  |
| `xadd(stream, id, fields)`          | Flattened `XADD stream id ...fields` |

## **9.3 `hset()` input forms**

The transaction helper accepts:

```js
tx.hset('profile:{42}', {
  name: 'Ada',
  role: 'architect',
});
```

```js
tx.hset(
  'profile:{42}',
  new Map([
    ['name', 'Ada'],
    ['role', 'architect'],
  ]),
);
```

```js
tx.hset(
  'profile:{42}',
  ['name', 'Ada', 'role', 'architect'],
);
```

A flat array must have an even number of entries.

## **9.4 `xadd()` field forms**

`xadd()` accepts:

* A plain object.
* A `Map`.
* An array of `[field, value]` pairs.
* A flat field/value array.

```js
tx.xadd(
  'events:{42}',
  '*',
  {
    type: 'created',
    actor: 'service-a',
  },
);
```

⚠️ **External Redis behavior:** Redis controls stream ID validation and command results.

## **9.5 Command limit**

When the current command count is already at `commandLimit`, a new command throws synchronously with:

```txt
Code: TX_INVALID_COMMAND
Message: Transaction command limit exceeded (<limit>).
```

---

# **10. Command Inspection and Local Mutation**

| Member                | Return          | Behavior                                                  |
| --------------------- | --------------- | --------------------------------------------------------- |
| `length`              | Number          | Current queued command count                              |
| `commands()`          | Array           | Shallow copies of queued command arrays                   |
| `toPipeline(options)` | Array           | Logical `MULTI`/commands/`EXEC` representation            |
| `preview(options)`    | Object          | Redacted or unredacted local summary                      |
| `clear()`             | Same chain      | Removes queued commands, preserving watches and key hints |
| `reset()`             | Same chain      | Resets local transaction state                            |
| `clone()`             | New chain       | Shallowly copies commands, watches, and key hints         |
| `isEmpty()`           | Boolean         | Whether no transaction commands are queued                |
| `isExecuted()`        | Boolean         | Whether `exec()` reached an execution result              |
| `isDiscarded()`       | Boolean         | Whether `discard()` completed its local transition        |
| `isAborted()`         | Boolean         | Whether the final `EXEC` result was `null`                |
| `state()`             | String          | Current transaction state                                 |
| `lastResult()`        | Any             | Last `EXEC` result                                        |
| `lastError()`         | Error or `null` | Error retained from a failed execution                    |

## **10.1 `toPipeline()`**

```js
tx.toPipeline();
```

returns:

```js
[
  ['MULTI'],
  ...tx.commands(),
  ['EXEC'],
]
```

When:

```js
tx.toPipeline({ includeWatch: true });
```

and watched keys exist, a leading `WATCH` command is included.

This is an inspection representation. Calling it does not submit commands.

## **10.2 `preview()`**

The result contains:

```js
{
  id,
  state,
  commandCount,
  watchedKeysCount,
  keySlots,
  routeKey,
  commands,
  watchedKeys,
  redacted,
}
```

Current redaction recognizes selected values in:

* `SET`
* `MSET`
* `MSETNX`
* `HSET`
* `XADD`
* `EVAL`

It is not a universal secret detector.

## **10.3 Shallow-copy boundary**

Commands, previews, and clones copy command arrays but do not deeply clone every argument.

Buffers, typed arrays, Maps, and ordinary objects can remain shared references. Do not mutate captured values while execution can still use them.

---

# **11. WATCH and UNWATCH**

## **11.1 `watch()`**

### **Signature**

```js
watch(...keys): TransactionChain
```

`watch()`:

1. Requires at least one non-null key.
2. Adds keys to local watched-key state.
3. Selects a route key.
4. Starts an immediate `WATCH` command.
5. Stores the resulting Promise for later awaiting.
6. Returns the chain immediately.

```js
const tx = redis.multi();

tx.watch('account:{42}');
```

The network operation may still be pending when `watch()` returns.

To await it immediately, use `watchNow()`.

## **11.2 `watchNow()`**

```js
await tx.watchNow('account:{42}');
```

This calls `watch()` and waits for all current transaction control Promises.

It resolves with the chain.

## **11.3 `unwatch()`**

```js
tx.unwatch();
```

`unwatch()` starts an immediate `UNWATCH` command, clears the local watched-key list, moves state back to `building`, and returns the chain without awaiting the command.

## **11.4 `unwatchNow()`**

```js
await tx.unwatchNow();
```

This waits for the pending `UNWATCH` control operation and resolves with the chain.

## **11.5 WATCH control ordering**

`exec()` calls `_awaitControl()` before sending `MULTI`.

```txt
WATCH promise(s)
       │
       ▼
all control operations resolve
       │
       ▼
MULTI
queued commands
EXEC
```

A failed `WATCH` causes execution to reject rather than silently continuing without the watch.

---

# **12. Transaction Connection Affinity**

## **12.1 Dedicated transaction-role lease**

When isolation is available, the first command requiring an execution client calls:

```txt
acquireRole("transaction")
```

with:

```txt
timeoutMs = acquireTimeoutMs
routeKey  = current route key
```

The lease exposes the duplicate client through:

```txt
lease.client
```

or:

```txt
lease.resource
```

The chain caches that execution client until release.

## **12.2 Affinity flow**

```txt
watchNow()
    │
    ▼
acquire transaction lease
    │
    ▼
WATCH on leased client
    │
    ▼
handler work
    │
    ▼
MULTI / commands / EXEC
on the same leased client
    │
    ▼
lease.release()
```

## **12.3 Default transaction pool**

When no more specific role settings override it, `RawNodeRedis` computes:

```txt
min = 0
max = 8
acquireTimeoutMs = 5000
idleTimeoutMs = 30000
```

An enterprise profile also supplies a transaction-role pool with a maximum of eight resources.

## **12.4 Lease release**

A transaction lease is released after:

* Successful `exec()`.
* `EXEC` returning `null`.
* Failed `exec()`.
* `discard()`.
* `dispose()`.

On execution error, the chain marks the lease dirty. With the default:

```js
destroyLeaseOnError: true
```

the pool destroys that client instead of returning it to the idle pool.

## **12.5 Shared-main-connection mode**

When isolation is unavailable or disabled:

```txt
TransactionChain
      │
      └─► parent RawNodeRedis client
              └─► main connection
```

No exclusive pool lease exists.

This reduces socket use, but the transaction does not own an exclusive lane.

---

# **13. Routing Keys and Redis Cluster Slot Validation**

## **13.1 Key sources**

The transaction’s known key list is assembled from:

1. `options.keys`
2. Keys passed to `key()` or `keys()`
3. Watched keys
4. Keys extracted from queued commands

## **13.2 Key hints**

```js
tx.key('account:{42}');
```

adds one routing and validation hint.

```js
tx.keys(
  'account:{42}',
  'audit:{42}',
);
```

adds multiple hints.

Calling `keys()` without arguments returns the current deduplicated key list:

```js
const keys = tx.keys();
```

`allKeys()` is the explicit getter equivalent.

> **Naming distinction**
>
> `redis.key(value)` creates a `KeyMutationChain`.
> `tx.key(value)` adds a transaction routing/key hint.

## **13.3 Slot helpers**

| Member             | Return                                           |
| ------------------ | ------------------------------------------------ |
| `slot()`           | Slot number, or `undefined` when no key is known |
| `slotInfo()`       | `{ slot, keys, commandCount, watchedKeys }`      |
| `assertSameSlot()` | Same chain or synchronous error                  |

Redis hash tags are honored by `calculateSlot()`.

```js
tx
  .set('account:{42}:state', 'active')
  .set('account:{42}:updated', 'now')
  .assertSameSlot();
```

## **13.4 Default validation applies to standalone clients too**

`validateClusterKeys` defaults to true, and `exec()` calls `assertSameSlot()` without checking whether the client is actually a Cluster client.

Therefore, this standalone transaction can be rejected locally:

```js
const tx = redis.multi();

tx
  .set('key-a', '1')
  .set('key-b', '2');

await tx.exec();
```

when those keys calculate to different slots.

Use one of these source-supported approaches:

```js
const tx = redis.multi({
  validateClusterKeys: false,
});
```

or use matching hash tags:

```js
tx
  .set('{group}:key-a', '1')
  .set('{group}:key-b', '2');
```

## **13.5 Key-extraction rules**

| Command category                                                                             | Keys recognized by the transaction helper       |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `PING`, `AUTH`, `HELLO`, `SELECT`, `MULTI`, `EXEC`, `DISCARD`, `UNWATCH`, `SCRIPT`, `CLIENT` | None                                            |
| `EVAL`, `EVALSHA`, `EVAL_RO`, `EVALSHA_RO`                                                   | Number of keys declared by the command          |
| `MGET`, `DEL`, `UNLINK`, `EXISTS`, `TOUCH`                                                   | Every argument after the command                |
| `MSET`, `MSETNX`                                                                             | Alternating key positions                       |
| `RENAME`, `RENAMENX`, `SMOVE`, `RPOPLPUSH`, `BRPOPLPUSH`, `LMOVE`, `BLMOVE`                  | First two arguments                             |
| `BLPOP`, `BRPOP`, `BZPOPMIN`, `BZPOPMAX`                                                     | All key arguments except the final timeout      |
| `XREAD`, `XREADGROUP`                                                                        | First half of the arguments following `STREAMS` |
| Other commands                                                                               | First argument after the command                |

This is a static extraction system. It does not understand every Redis command grammar.

## **13.6 Base-client routing**

When a route key is known, `TransactionChain` calls:

```js
target.sendCommandToKey(
  routeKey,
  args,
  {
    dedicated: false,
    role: 'transaction',
  },
);
```

The base `RawNodeRedis.sendCommandToKey()` ignores the key and delegates to `sendCommand()`.

The route-key hook exists for topology-aware clients; the standalone base client performs no slot routing.

---

# **14. Transaction Execution Flow**

`exec()` executes this sequence:

```txt
validate client and state
        │
        ├─► reject pre-aborted signal
        │
        ├─► empty + no WATCH?
        │      └─► return []
        │
        ├─► validate known key slots
        │
        ├─► state = executing
        │
        ├─► await WATCH / UNWATCH controls
        │
        ├─► send MULTI
        │
        ├─► send each queued command
        │
        ├─► send EXEC
        │
        ├─► await all command Promises
        │
        ├─► store final EXEC result
        │
        └─► release transaction-role lease
```

The transaction commands are sent through ordinary `sendCommand()` calls. They are not packed into the client’s pipeline envelope.

## **14.1 Sent sequence**

For:

```js
const tx = redis.multi();

tx
  .set('profile:{42}', 'active')
  .get('profile:{42}');

await tx.exec();
```

RawNode Redis sends:

```txt
MULTI
SET profile:{42} active
GET profile:{42}
EXEC
```

## **14.2 Command options used internally**

Transaction commands use:

```js
{
  dedicated: false,
  role: 'transaction',
}
```

The chain does not pass its `timeoutMs` or `signal` into each individual `sendCommand()` call.

Individual commands therefore still use the executing client’s normal default command timeout.

---

# **15. `exec()` Return Shapes**

## **15.1 Ordinary mode**

```js
const results = await tx.exec();
```

returns only the final `EXEC` reply.

⚠️ **External Redis behavior:** this is normally:

* An array of command results.
* `null` when watched data changed.
* A Redis error for transaction-level failure.

The chain does not return the `MULTI` or intermediate queue acknowledgements in ordinary mode.

## **15.2 Detailed mode**

Enable through construction or execution:

```js
const tx = redis.multi({
  detailed: true,
});
```

or:

```js
const detail = await tx.exec({
  detailed: true,
});
```

The returned object is:

```js
{
  ok,
  aborted,
  transactionId,
  state,
  multi,
  queued,
  results,
  commands,
  watchedKeysCount,
  keySlots,
  durationMs,
}
```

| Field              | Meaning                                             |
| ------------------ | --------------------------------------------------- |
| `ok`               | `false` only when `EXEC` returned `null`            |
| `aborted`          | Whether `EXEC` returned `null`                      |
| `transactionId`    | Internal transaction-chain ID                       |
| `state`            | Current state, normally `executed`                  |
| `multi`            | Reply to `MULTI`                                    |
| `queued`           | Replies to commands sent between `MULTI` and `EXEC` |
| `results`          | Final `EXEC` reply                                  |
| `commands`         | Shallow copies of queued command arrays             |
| `watchedKeysCount` | Current watched-key count                           |
| `keySlots`         | Calculated slots for known keys                     |
| `durationMs`       | Time from execution start through the reply group   |

## **15.3 Empty transaction**

When there are no queued commands and no watched keys:

```js
await redis.multi().exec();
```

returns:

```js
[]
```

No Redis command is sent.

Detailed mode returns:

```js
{
  ok: true,
  aborted: false,
  transactionId,
  state: 'executed',
  multi: undefined,
  queued: [],
  results: [],
  commands: [],
  watchedKeysCount: 0,
  keySlots: [],
  durationMs: 0,
}
```

## **15.4 Error elements inside `EXEC`**

The chain does not inspect individual elements of the final `EXEC` result.

If the parser exposes an Error inside the returned result array, the array is returned with that Error element. Only a rejected command Promise or top-level error reply causes the transaction’s `Promise.all()` to reject.

---

# **16. Redis Request/Reply Separation for Transactions**

| Layer                  | Behavior                                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Optional immediate `WATCH`, then `MULTI`, every queued command, and `EXEC`                                                                      |
| Redis normally replies | ⚠️ **External Redis behavior:** `WATCH` acknowledgement, `MULTI` acknowledgement, queue acknowledgements, then an `EXEC` result array or `null` |
| RawNode Redis exposes  | Final `EXEC` result by default; all response layers in detailed mode                                                                            |

> **No rollback claim**
>
> Redis transactions do not provide SQL-style rollback. An error result for one operation does not imply that earlier successful operations are reversed.

---

# **17. Transaction Timeout and Abort Behavior**

## **17.1 Execution options**

```js
await tx.exec({
  timeoutMs: 5_000,
  signal,
});
```

`timeoutMs` and `signal` are combined into a Promise raced against the grouped `MULTI`/queued-command/`EXEC` work.

## **17.2 Timeout coverage**

The transaction timer is created **after** pending `WATCH`/`UNWATCH` control Promises have been awaited.

Therefore it does not bound the earlier WATCH-control wait.

For a transaction without existing controls, the grouped command Promises can include transaction-role acquisition time because those `_send()` calls begin before the race is awaited.

## **17.3 Individual command timeouts still apply**

The transaction-level timeout is separate from the executing client’s command-ticket timeout.

A command’s normal client timeout can reject before the transaction-level timeout expires.

## **17.4 Timeout error**

```txt
Class: TransactionChainError
Code: TX_TIMEOUT
Message: Transaction timed out after <ms>ms.
```

## **17.5 Abort errors**

Before command execution begins:

```txt
Code: TX_ABORTED
Message: Transaction was aborted before execution.
```

While the grouped execution is pending:

```txt
Code: TX_ABORTED
Message: Transaction was aborted.
```

## **17.6 Timeout and abort do not cancel Redis work**

The grouped command Promise has a rejection handler attached, but the underlying commands continue their own wire lifecycle.

A timeout or abort does not:

* Remove already submitted transaction commands.
* Send Redis `DISCARD`.
* Send Redis `UNWATCH`.
* Cancel Redis execution.
* Prove that no mutation occurred.

On execution failure, the default lease policy destroys an isolated transaction client before it can be reused.

## **17.7 Timer-reference behavior**

The transaction timeout timer is not unreferenced by `TransactionChain`.

Unlike client command tickets configured with `unrefTimers`, an active transaction timeout can keep the Node.js process alive until it settles.

---

# **18. Managed Transactions With `withTransaction()`**

## **18.1 Execution algorithm**

```txt
for attempt = 0 through retries
        │
        ▼
create new TransactionChain
        │
        ├─► options.watch array?
        │      └─► await watchNow(...)
        │
        ▼
call handler({ redis, tx, attempt })
        │
        ├─► handler executed/discarded tx?
        │      └─► use handler return
        │
        ├─► handler returned non-undefined and tx is empty?
        │      ├─► discard/unwatch
        │      └─► use handler return
        │
        └─► otherwise
               └─► tx.exec(options)
        │
        ▼
result === null?
        ├─► yes: retry
        └─► no: return
```

## **18.2 Retry count**

```js
{
  retries: 3,
}
```

permits up to four handler executions:

```txt
attempt 0
attempt 1
attempt 2
attempt 3
```

An invalid retry value becomes zero retries.

## **18.3 What is retried**

The wrapper retries only when its final `lastResult` is strictly:

```js
null
```

It does not retry:

* Thrown handler errors.
* Transaction execution errors.
* Timeouts.
* Aborts.
* Pool acquisition errors.
* Redis errors other than an `EXEC` result equal to `null`.

## **18.4 Handler return behavior**

| Handler outcome                                        | Managed behavior                                    |
| ------------------------------------------------------ | --------------------------------------------------- |
| Queues commands and does not execute                   | Wrapper calls `tx.exec(options)`                    |
| Calls `tx.exec()` itself                               | Wrapper does not execute again                      |
| Calls `tx.discard()` itself                            | Wrapper does not execute                            |
| Returns non-`undefined` while chain is empty           | Wrapper calls `discard()` and returns handler value |
| Returns `undefined` while chain is empty and unwatched | Wrapper calls `exec()`, which returns `[]`          |
| Throws                                                 | Wrapper calls `dispose()` and rethrows              |

## **18.5 Manually executed transaction return value**

When the handler executes the transaction itself, `withTransaction()` returns the handler’s return value.

```js
const result = await redis.withTransaction({}, async ({ tx }) => {
  tx.set('key:{1}', 'value');

  // Returning this result is required when the managed call should expose it.
  return tx.exec();
});
```

If the handler does:

```js
await tx.exec();
// no return
```

the managed result is `undefined`.

## **18.6 Detailed-mode retry interaction**

When `detailed: true`, an aborted `tx.exec()` returns an object:

```js
{
  aborted: true,
  results: null,
  // ...
}
```

That object is not strictly `null`.

Therefore:

```js
await redis.withTransaction({
  retries: 3,
  detailed: true,
}, handler);
```

does not automatically retry the detailed aborted result.

Use ordinary mode for the wrapper’s built-in strict-`null` retry, or implement explicit handling of `detail.aborted`.

## **18.7 Empty-handler `null` interaction**

A handler that returns `null` while leaving the chain empty enters the managed empty-chain branch and can trigger the same strict-`null` retry logic.

Do not use `null` as an ordinary empty-handler result when retries are configured unless that behavior is intended.

---

# **19. Managed WATCH Retry Example**

> **Prerequisites**
>
> The Redis server must support `WATCH`, `MULTI`, and `EXEC`. An `EXEC` result of `null` is external Redis optimistic-lock behavior.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

const key = 'counter:{account-42}';

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const results = await redis.withTransaction(
    {
      watch: [key],
      retries: 3,
      timeoutMs: 5_000,
    },
    async ({ redis: client, tx, attempt }) => {
      const currentReply = await client.get(key);

      const current = currentReply === null
        ? 0
        : Number(
            Buffer.isBuffer(currentReply)
              ? currentReply.toString('utf8')
              : currentReply
          );

      if (!Number.isFinite(current)) {
        throw new TypeError('Counter value is not numeric.');
      }

      tx.set(key, String(current + 1));

      console.log('Transaction attempt:', attempt);
    },
  );

  console.log('EXEC results:', results);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Each attempt gets a new transaction chain.
* `WATCH` completes before the handler runs.
* The read uses the parent client.
* The mutation is queued on the transaction chain.
* `MULTI`, `SET`, and `EXEC` run on the chain’s transaction execution client.
* A strict `null` `EXEC` result reruns the handler until retries are exhausted.

---

# **20. `discard()`, `dispose()`, `reset()`, and `clone()`**

## **20.1 `discard()`**

### **Signature**

```js
discard(): Promise<unknown>
```

The transaction chain stores commands locally and has not sent `MULTI` before `exec()`.

Consequently, `discard()` does **not** send Redis `DISCARD`.

It:

1. Clears the local command array.
2. Marks the chain discarded.
3. Awaits existing control commands.
4. Sends `UNWATCH` only when watched keys remain.
5. Otherwise returns the synthetic string `"OK"`.
6. Releases the transaction lease.

### **Request/reply separation**

| Layer                  | Behavior                                                                    |
| ---------------------- | --------------------------------------------------------------------------- |
| RawNode Redis sends    | `UNWATCH` only when watched keys exist; otherwise no Redis command          |
| Redis normally replies | ⚠️ **External Redis behavior:** ordinarily an acknowledgement for `UNWATCH` |
| RawNode Redis exposes  | Redis `UNWATCH` result or synthetic `"OK"`                                  |

A repeated `discard()` returns `"OK"`.

Discarding an already executed transaction rejects with `TX_ALREADY_EXECUTED`.

## **20.2 `dispose()`**

```js
await tx.dispose();
```

Before release, `dispose()` attempts `UNWATCH` when:

* The transaction was not executed.
* It was not discarded.
* Watched keys remain.

If that `UNWATCH` fails, the lease is marked dirty and destroyed during release.

## **20.3 `Symbol.asyncDispose`**

`TransactionChain` implements:

```js
await tx[Symbol.asyncDispose]();
```

It delegates to `dispose()`.

Use of `await using` syntax depends on deployment runtime support for explicit resource management.

## **20.4 `reset()`**

`reset()` clears local state and makes the same chain mutable again.

It does not:

* Send `UNWATCH`.
* Send `DISCARD`.
* Release an acquired transaction lease.
* Cancel pending control Promises.
* Reconstruct a server-side watch.

> **Active-WATCH warning**
>
> Do not use `reset()` as cleanup for a chain that has called `watch()`. Use `unwatchNow()`, `discard()`, or `dispose()` first.

## **20.5 `clone()`**

`clone()` creates a new chain and shallowly copies:

* Queued command arrays.
* Watched-key metadata.
* Key hints.
* Local state designation.

It does not send `WATCH` for the new chain and does not copy the active execution lease.

> **WATCH-clone limitation**
>
> A clone can report copied watched keys without having established the equivalent server-side `WATCH`. Do not treat `clone()` as a duplicate optimistic-lock session.

---

# **21. `retryOnAbort()`**

### **Signature**

```js
retryOnAbort(
  retries,
  fn: (tx: TransactionChain, attempt: number) => unknown,
): Promise<unknown>
```

The method:

1. Uses the current chain for attempt zero.
2. Uses `clone().reset()` for later attempts.
3. Calls `fn(tx, attempt)`.
4. Inspects `tx.lastResult()` when `fn` executed the chain.
5. Returns when the transaction result is not `null`.
6. Stops after `retries + 1` attempts.

The callback is responsible for rebuilding and executing each later transaction. Because later chains use `clone().reset()`, their queues and watched-key state are empty.

```js
const base = redis.multi();

const result = await base.retryOnAbort(3, async (tx, attempt) => {
  await tx.watchNow('item:{42}');

  tx
    .clear()
    .set('item:{42}', `attempt-${attempt}`);

  return tx.exec();
});
```

This helper retries only according to callback results and `lastResult()`. It does not automatically rerun a prebuilt command set.

---

# **22. Transaction Events**

Transaction events are produced only when at least one of these is configured:

```txt
observable: true
observer
events
```

Client event listeners alone do not activate transaction emission.

Every payload begins with:

```js
{
  id,
  transactionId,
  commandCount,
  watchedKeysCount,
  keySlots,
}
```

| Event                        | Additional payload               | When it fires                                                 | Notes                                     |
| ---------------------------- | -------------------------------- | ------------------------------------------------------------- | ----------------------------------------- |
| `transaction:queued`         | —                                | `command()` or a specialized command queues an entry          | `raw()` and `add()` do not emit it        |
| `transaction:exec:start`     | —                                | Before awaiting controls and sending the transaction sequence | State is `executing`                      |
| `transaction:exec:success`   | `{ durationMs, aborted: false }` | `EXEC` result is not `null`                                   | Does not inspect result elements          |
| `transaction:exec:abort`     | `{ durationMs, aborted: true }`  | `EXEC` result is `null`                                       | State still becomes `executed`            |
| `transaction:exec:error`     | `{ durationMs, errorCode }`      | Execution rejects                                             | Chain state becomes `failed`              |
| `transaction:discard`        | —                                | Local discard and any required `UNWATCH` complete             | Command and watch counts are zero         |
| `transaction:lease:acquired` | `{ leaseId, role }`              | Dedicated transaction lease is acquired                       | Role normally `transaction`               |
| `transaction:lease:released` | `{ leaseId, destroyed }`         | Lease release completes                                       | `destroyed` reflects dirty-release policy |
| `transaction:lease:error`    | `{ leaseId, errorCode }`         | Lease release rejects                                         | Error is not rethrown from release helper |

## **22.1 Observer callback**

Function form:

```js
const tx = redis.multi({
  observer(event, payload) {
    console.log(event, payload);
  },
});
```

Object form can use the full event name or the name without `transaction:`:

```js
const tx = redis.multi({
  observer: {
    'transaction:exec:success'(payload) {
      console.log(payload);
    },
    'exec:error'(payload) {
      console.error(payload);
    },
  },
});
```

## **22.2 Client EventEmitter forwarding**

When enabled, the chain calls the client’s matching event name if listeners exist.

Listener exceptions are caught and suppressed.

## **22.3 External dispatcher**

An `events` dispatcher receives names such as:

```txt
redis:transaction:exec:start
redis:transaction:exec:success
```

A dispatcher can expose either:

```js
dispatch(name, payload)
```

or:

```js
emit(name, payload)
```

Synchronous and Promise-based dispatcher failures are suppressed.

---

# **23. Transaction Error Inventory**

`TransactionChainError` contains:

```txt
name
code
transactionId
command
commandIndex
cause
detail
```

| Error code                       | Trigger                                                                                 | Delivery form                                   |
| -------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `TX_INVALID_COMMAND`             | Empty name, invalid command array, malformed HSET/XADD input, or command-limit overflow | Usually synchronous throw during building       |
| `TX_WATCH_FAILED`                | `watch()` receives no usable key                                                        | Synchronous throw                               |
| `TX_CLUSTER_CROSS_SLOT`          | Known keys calculate to different slots                                                 | Synchronous throw or rejected `exec()` Promise  |
| `TX_ABORTED`                     | Pre-aborted or later-aborted execution signal                                           | Rejected Promise                                |
| `TX_TIMEOUT`                     | Transaction-level execution timer expires                                               | Rejected Promise                                |
| `TX_EXEC_FAILED`                 | Non-transaction error rejects grouped execution                                         | Rejected Promise with original error in `cause` |
| `TX_DISCARD_FAILED`              | `UNWATCH` or discard cleanup fails                                                      | Rejected Promise                                |
| `TX_ALREADY_EXECUTED`            | Mutation or discard attempted after execution                                           | Throw or rejection depending caller method      |
| `TX_ALREADY_DISCARDED`           | Mutation or execution attempted after discard                                           | Throw or rejection depending caller method      |
| `TX_INVALID_STATE`               | Mutation attempted while executing or failed                                            | Synchronous throw                               |
| `TX_CLIENT_MISSING_SEND_COMMAND` | Supplied client lacks `sendCommand()`                                                   | Rejected execution                              |
| `TX_LEASE_ACQUIRE_FAILED`        | Transaction-role acquisition fails                                                      | Rejected Promise; pool error is in `cause`      |
| `TX_LEASE_INVALID`               | Pool lease has no client/resource                                                       | Rejected Promise                                |
| `TX_ERROR`                       | Default supporting error code                                                           | Used when no specific code is supplied          |

## **23.1 Delivery metadata**

A wrapped `TX_EXEC_FAILED` does not copy the underlying client error’s:

```txt
delivery
ambiguous
retryClass
ticketId
```

Inspect:

```js
error.cause
```

when command-level delivery classification is required.

## **23.2 Timeout ambiguity**

`TX_TIMEOUT` and `TX_ABORTED` themselves do not expose client ticket-delivery fields.

The underlying Redis commands may already have been admitted or written. The transaction error alone must not be interpreted as proof that Redis performed no work.

---

# **24. Basic Isolated Transaction Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const tx = redis.multi();

  tx
    .set('profile:{42}:state', 'active')
    .get('profile:{42}:state');

  const results = await tx.exec({
    timeoutMs: 5_000,
  });

  const [setReply, getReply] = results;

  console.log({
    setReply,
    value: Buffer.isBuffer(getReply)
      ? getReply.toString('utf8')
      : getReply,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* The enterprise profile enables transaction-role pooling.
* Both keys use the same hash tag and pass local slot validation.
* `MULTI`, `SET`, `GET`, and `EXEC` use the transaction execution client.
* The normal result is the final `EXEC` array.
* Cleanup closes the parent and all role pools.

---

# **25. Detailed Transaction Example**

```js
const tx = redis.multi({
  detailed: true,
});

tx
  .set('inventory:{7}:state', 'reserved')
  .get('inventory:{7}:state');

const detail = await tx.exec();

console.log({
  ok: detail.ok,
  aborted: detail.aborted,
  multi: detail.multi,
  queued: detail.queued,
  results: detail.results,
  commandCount: detail.commands.length,
  durationMs: detail.durationMs,
});
```

⚠️ **External Redis behavior:** `multi`, `queued`, and `results` contain Redis-controlled replies.

---

# **26. KeyMutationChain Overview**

`RawNodeRedis` provides three equivalent constructors:

```js
chain(key, options = {})
key(key, options = {})
forKey(key, options = {})
```

Each returns:

```js
new KeyMutationChain(this, key, options)
```

Example:

```js
const chain = redis.key('session:{42}');
```

Unlike `TransactionChain`, `KeyMutationChain` is not a Proxy.

It is a mutable object with two types of operation:

1. **Builder operations** that configure state and require `save()` or `exec()`.
2. **Immediate operations** that send a Redis command as soon as the method is called.

---

# **27. What Problem Does KeyMutationChain Solve?**

The key chain groups operations around one key and avoids repeatedly supplying that key.

```js
const profile = redis.key('profile:{42}');

await profile.hset({
  name: 'Ada',
  role: 'architect',
});

const role = await profile.hget('role');
```

It also provides source-defined validation for:

* Key types.
* Positive TTL values.
* Conflicting TTL modes.
* Conflicting `NX`/`XX` conditions.
* Finite number conversion.
* JSON serialization and parsing.
* Same-slot rename checks.

---

# **28. KeyMutationChain Options**

| Option                | Type               |     Default | Meaning                                           |
| --------------------- | ------------------ | ----------: | ------------------------------------------------- |
| `allowNull`           | Boolean            |      `true` | Permit `null` as a pending SET value              |
| `allowUndefined`      | Boolean            |     `false` | Permit `undefined` through chain-level validation |
| `json`                | Boolean            |     `false` | Initializes JSON parse mode                       |
| `parseJson`           | Boolean            |     `false` | Parse `get()` results as JSON                     |
| `asJson`              | Boolean            |     `false` | Alias input for `parseJson`                       |
| `observable`          | Boolean            |     `false` | Enable chain event forwarding                     |
| `metrics`             | Boolean            |     `false` | Enable local chain counters                       |
| `redact`              | Boolean            |      `true` | Redact selected preview values                    |
| `observer`            | Function or object | `undefined` | Receive chain callbacks                           |
| `validateClusterKeys` | Boolean            |      `true` | Validate destination slot for rename operations   |

## **28.1 Accepted key types**

The constructor accepts:

```txt
string
Buffer
Uint8Array
ArrayBuffer
```

Any other key type throws synchronously:

```txt
Class: KeyMutationChainError
Code: CHAIN_INVALID_KEY
Message: Redis key must be string, Buffer, Uint8Array, or ArrayBuffer.
```

## **28.2 `allowUndefined` integration boundary**

Setting:

```js
{
  allowUndefined: true,
}
```

suppresses the chain’s own value rejection.

The canonical `RawNodeRedis` command encoder still rejects undefined arguments by default. A later `save()` can therefore reject with the client’s encode error.

This option does not alter encoder policy.

## **28.3 `json: true` boundary**

`json: true` enables JSON parsing for `get()`, but it does not cause:

```js
chain.data(value)
```

to call `JSON.stringify()`.

Use:

```js
chain.json(value)
```

for serialization.

---

# **29. Key-Chain Mental Model**

```txt
redis.key(key, options)
        │
        ▼
KeyMutationChain
        │
        ├─► SET builder state
        │      data / json / text / number / buffer
        │      EX / PX / EXAT / PXAT / KEEPTTL
        │      NX / XX
        │      GET old value
        │      └─► save() or exec()
        │
        ├─► counter builder state
        │      incr / decr / incrBy / ...
        │      optional TTL / ifNew
        │      └─► exec()
        │
        └─► immediate commands
               get / del / ttl / hget / hset / ...
```

Builder state remains on the object after execution until `reset()` is called.

---

# **30. SET Builder API**

## **30.1 Value methods**

| Method          | Behavior                                      | Returns    |
| --------------- | --------------------------------------------- | ---------- |
| `data(value)`   | Store value without chain-side serialization  | Same chain |
| `value(value)`  | Alias of `data()`                             | Same chain |
| `set(value)`    | Alias of `data()`                             | Same chain |
| `json(value)`   | Store `JSON.stringify(value)`                 | Same chain |
| `text(value)`   | Store `String(value)`                         | Same chain |
| `number(value)` | Validate finite number and store decimal text | Same chain |
| `buffer(value)` | Accept Buffer, Uint8Array, or ArrayBuffer     | Same chain |
| `asJson()`      | Parse later `get()` results as JSON           | Same chain |

> **Naming distinction**
>
> `redis.set(key, value)` immediately sends Redis `SET`.
> `redis.key(key).set(value)` only stores a pending value; call `save()` or `exec()` to send it.

## **30.2 TTL methods**

| Method                                | Redis SET option |
| ------------------------------------- | ---------------- |
| `expire(seconds)` / `ex(seconds)`     | `EX`             |
| `expireMs(ms)` / `px(ms)`             | `PX`             |
| `expireAt(seconds)` / `exAt(seconds)` | `EXAT`           |
| `expireAtMs(ms)` / `pxAt(ms)`         | `PXAT`           |
| `keepTTL()`                           | `KEEPTTL`        |

Numeric TTL inputs must be positive safe integers.

Only one TTL mode can be active. A different second mode throws `CHAIN_OPTION_CONFLICT`.

Calling the same mode again replaces its value.

## **30.3 Condition methods**

| Method                        | Redis SET option |
| ----------------------------- | ---------------- |
| `notExists()` / `nx()`        | `NX`             |
| `xx()`                        | `XX`             |
| `exists()` in builder context | `XX`             |

`NX` and `XX` conflict.

## **30.4 Old-value methods**

```js
chain.getOld();
chain.returnOld();
```

Both add Redis `GET` to the pending SET command.

## **30.5 Compilation order**

The chain compiles:

```txt
SET <key> <value>
[EX|PX|EXAT|PXAT <value> | KEEPTTL]
[NX|XX]
[GET]
```

## **30.6 Compile without execution**

```js
const command = redis
  .key('session:{42}')
  .text('active')
  .px(30_000)
  .nx()
  .toCommand();
```

Result:

```js
[
  'SET',
  'session:{42}',
  'active',
  'PX',
  30000,
  'NX',
]
```

Aliases:

```js
command()
```

and:

```js
dryRun()
```

where `dryRun()` returns the preview object rather than only the array.

## **30.7 Preview**

```js
chain.preview();
```

returns:

```js
{
  key,
  slot,
  command,
  args,
  redacted,
}
```

`debug()` is equivalent to:

```js
preview({ redact: true })
```

## **30.8 Execute**

```js
await chain.save();
```

compiles and sends the pending SET.

```js
await chain.exec();
```

also calls `save()` when no counter operation is configured.

Neither method automatically resets builder state.

---

# **31. SET Builder Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  const result = await redis
    .key('session:{42}')
    .text('active')
    .px(30_000)
    .nx()
    .save();

  console.log(result);
} finally {
  await redis.close({
    drain: true,
  });
}
```

### **Request/reply separation**

| Layer                  | Behavior                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------- |
| RawNode Redis sends    | `SET session:{42} active PX 30000 NX`                                              |
| Redis normally replies | ⚠️ **External Redis behavior:** success result or a condition-specific null result |
| RawNode Redis exposes  | Parsed Redis result without additional wrapping                                    |

---

# **32. Context-Aware `exists()`**

`exists()` has two behaviors.

## **32.1 Immediate existence check**

On an otherwise unconfigured chain:

```js
const count = await redis
  .key('session:{42}')
  .exists();
```

RawNode Redis sends:

```txt
EXISTS session:{42}
```

## **32.2 SET condition alias**

When any SET-builder context exists—value, TTL, old-value request, or condition—`exists()` aliases `xx()`.

```js
await redis
  .key('session:{42}')
  .text('refreshed')
  .exists()
  .save();
```

RawNode Redis sends:

```txt
SET session:{42} refreshed XX
```

This overload is based on local builder state, not Redis key state.

---

# **33. Immediate Key Commands**

The following methods immediately call `client.sendCommand()`.

| Method                                  | Redis command                   | Return                            |
| --------------------------------------- | ------------------------------- | --------------------------------- |
| `get()`                                 | `GET key`                       | Parsed value; optional JSON parse |
| `del()` / `delete()`                    | `DEL key`                       | Redis result                      |
| `ttl()`                                 | `TTL key`                       | Redis result                      |
| `pttl()`                                | `PTTL key`                      | Redis result                      |
| `persist()`                             | `PERSIST key`                   | Redis result                      |
| `touch()`                               | `TOUCH key`                     | Redis result                      |
| `type()`                                | `TYPE key`                      | Redis result                      |
| `rename(newKey)`                        | `RENAME key newKey`             | Redis result                      |
| `renameNX(newKey)` / `renameNx(newKey)` | `RENAMENX key newKey`           | Redis result                      |
| `append(value)`                         | `APPEND key value`              | Redis result                      |
| `strlen()`                              | `STRLEN key`                    | Redis result                      |
| `getRange(start, end)`                  | `GETRANGE key start end`        | Redis result                      |
| `setRange(offset, value)`               | `SETRANGE key offset value`     | Redis result                      |
| `hset(...)`                             | `HSET key ...`                  | Redis result                      |
| `hget(field)`                           | `HGET key field`                | Redis result                      |
| `hgetall()`                             | `HGETALL key`                   | Null-prototype object             |
| `hdel(...fields)`                       | `HDEL key ...fields`            | Redis result                      |
| `hexists(field)`                        | `HEXISTS key field`             | Redis result                      |
| `hincrBy(field, amount)`                | `HINCRBY key field amount`      | Redis result                      |
| `hincrByFloat(field, amount)`           | `HINCRBYFLOAT key field amount` | Redis result                      |

These calls do not consume or clear pending SET-builder state.

---

# **34. JSON Values**

## **34.1 Serialize**

```js
const chain = redis.key('profile:{42}');

await chain
  .json({
    name: 'Ada',
    role: 'architect',
  })
  .save();
```

`json()` calls `JSON.stringify()` synchronously before command dispatch.

It throws `CHAIN_JSON_STRINGIFY_FAILED` when serialization fails or returns `undefined`.

## **34.2 Parse**

```js
const profile = await redis
  .key('profile:{42}', {
    parseJson: true,
  })
  .get();
```

The chain:

1. Receives the parser result.
2. Converts a Buffer or Uint8Array to UTF-8.
3. Calls `JSON.parse()`.

A parse failure rejects with:

```txt
Code: CHAIN_JSON_PARSE_FAILED
Message: JSON parse failed.
```

## **34.3 Null handling**

A Redis null reply remains:

```js
null
```

and is not passed to `JSON.parse()`.

## **34.4 Main-thread behavior**

Both `JSON.stringify()` and `JSON.parse()` run on the main JavaScript thread in `KeyMutationChain`.

The JSON worker-stringify policy used by `publishJSON()` does not apply here.

---

# **35. Binary Values**

```js
const payload = Buffer.from([0x01, 0x02, 0x03]);

await redis
  .key('binary:{42}')
  .buffer(payload)
  .save();
```

Accepted forms are:

```txt
Buffer
Uint8Array
ArrayBuffer
```

The chain can retain the supplied Buffer or a view over the same backing memory.

Do not mutate the binary data until the command has settled.

---

# **36. Hash Operations**

## **36.1 `hset()` forms**

```js
await redis
  .key('profile:{42}')
  .hset({
    name: 'Ada',
    role: 'architect',
  });
```

```js
await redis
  .key('profile:{42}')
  .hset(
    new Map([
      ['name', 'Ada'],
      ['role', 'architect'],
    ]),
  );
```

```js
await redis
  .key('profile:{42}')
  .hset([
    'name', 'Ada',
    'role', 'architect',
  ]);
```

Flat arrays must contain an even number of items.

A Map field that is null, undefined, or an empty string is rejected. Plain-object field names come from `Object.entries()`.

## **36.2 `hgetall()` return shape**

`hgetall()` maps an alternating array into an object created with:

```js
Object.create(null)
```

Field names are converted to strings. Values are preserved in their parser-provided form.

```js
const profile = await redis
  .key('profile:{42}')
  .hgetall();

console.log(Object.getPrototypeOf(profile)); // null
```

If the parser reply is not an array, the current implementation returns an empty null-prototype object.

> **RESP3 shaping boundary**
>
> A parser configuration that exposes `HGETALL` as a `Map` is not handled by this converter; the current method returns an empty object for any non-array input.

---

# **37. Counter Builder**

These methods configure a pending counter operation and return the chain:

| Method                | Pending command          |
| --------------------- | ------------------------ |
| `incr()`              | `INCR key`               |
| `incrBy(amount)`      | `INCRBY key amount`      |
| `incrByFloat(amount)` | `INCRBYFLOAT key amount` |
| `decr()`              | `DECR key`               |
| `decrBy(amount)`      | `DECRBY key amount`      |

Call:

```js
exec()
```

to send the operation.

```js
const value = await redis
  .key('counter:{42}')
  .incr()
  .exec();
```

A later counter-builder call replaces the previously configured operation.

## **37.1 Numeric validation**

`incrBy()` and `decrBy()` require positive safe integers.

`incrByFloat()` accepts any finite number and sends its string form.

---

# **38. Counter TTL Behavior**

## **38.1 TTL after every counter operation**

```js
await redis
  .key('counter:{42}')
  .incr()
  .ex(60)
  .exec();
```

The current chain performs:

```txt
INCR counter:{42}
EXPIRE counter:{42} 60
```

These are two separate commands.

If the counter succeeds and TTL application fails, the counter mutation remains.

## **38.2 TTL only when the counter is new**

```js
await redis
  .key('counter:{42}')
  .incr()
  .ex(60)
  .ifNew()
  .exec();
```

When the client exposes `scripts.define()` and `scripts.run()`, the chain defines and runs a Lua script that:

1. Checks whether the key existed.
2. Executes the counter command.
3. Applies the configured TTL only when the key was absent.
4. Returns the counter result.

`RawNodeRedis` constructs a `ScriptManager`, so this script-backed path is available on the normal client.

## **38.3 Fallback without a script manager**

For a compatible client lacking `scripts`, the chain:

1. Executes the counter command.
2. Compares the result with the expected newly created value.
3. Applies TTL only when they match.

This fallback is not one atomic Redis server-side operation.

## **38.4 `ifNew()` scope**

`ifNew()` affects only:

```txt
counter operation + configured TTL
```

It does not add `NX` to the SET builder. Use `nx()` for conditional SET.

Without a configured TTL, `ifNew()` has no effect on counter execution.

## **38.5 KEEPTTL boundary**

`KEEPTTL` is a SET option. It cannot be applied by `applyTTL()` as a standalone command.

Using `keepTTL()` with a counter operation is not a supported counter-TTL mode. In the non-`ifNew` path, the counter can execute before `applyTTL()` rejects.

---

# **39. Standalone TTL Application**

```js
const chain = redis
  .key('session:{42}')
  .ex(60);

await chain.applyTTL();
```

`applyTTL()` maps:

| Chain TTL mode | Sent command |
| -------------- | ------------ |
| `EX`           | `EXPIRE`     |
| `PX`           | `PEXPIRE`    |
| `EXAT`         | `EXPIREAT`   |
| `PXAT`         | `PEXPIREAT`  |

Calling it without a configured TTL rejects with `CHAIN_INVALID_TTL`.

Calling it with `KEEPTTL` also rejects because no standalone Redis TTL command represents that SET option.

---

# **40. Slot and Rename Helpers**

| Method                     | Behavior                                         |
| -------------------------- | ------------------------------------------------ |
| `slot()`                   | Calculate the current key’s Redis Cluster slot   |
| `slotInfo()`               | Return `{ key, slot }`                           |
| `sameSlot(otherKey)`       | Boolean slot comparison                          |
| `assertSameSlot(otherKey)` | Return chain or throw `CHAIN_CLUSTER_CROSS_SLOT` |

`rename()` and `renameNX()` call same-slot validation when:

```js
validateClusterKeys !== false
```

This happens even on the standalone base client.

```js
await redis
  .key('{user}:old')
  .rename('{user}:new');
```

To allow a standalone cross-slot rename based on Redis’s non-Cluster behavior:

```js
await redis
  .key('old', {
    validateClusterKeys: false,
  })
  .rename('new');
```

The explicit `assertSameSlot()` method always validates regardless of that option.

---

# **41. `lock()` and `unlock()`**

## **41.1 `lock()`**

### **Signature**

```js
lock(token, options = {}): Promise<unknown>
```

The chain sends:

```txt
SET <key> <token> PX <milliseconds> NX
```

when `options.px` is supplied.

Otherwise it sends:

```txt
SET <key> <token> EX <seconds> NX
```

using:

```txt
options.ex
options.seconds
default 30 seconds
```

### **Example**

```js
const lockKey = redis.key('lock:{resource-42}');

const acquired = await lockKey.lock('request-token', {
  px: 10_000,
});
```

> **Operational boundary**
>
> This is a small conditional-SET helper. It is not documented as a complete distributed-lock protocol.

## **41.2 `unlock()`**

`unlock(token)` requires:

```txt
client.scripts.define()
client.scripts.run()
```

It defines a compare-and-delete Lua script whose intent is:

```txt
if stored value equals token:
    delete key
else:
    return 0
```

### **Request/reply separation**

| Layer                  | Behavior                                                      |
| ---------------------- | ------------------------------------------------------------- |
| RawNode Redis sends    | Script-manager execution using one key and the supplied token |
| Redis normally replies | ⚠️ **External Redis behavior:** deletion count or zero        |
| RawNode Redis exposes  | Script-manager result                                         |

No full distributed-lock correctness guarantee is established by this chain.

---

# **42. `getOrSet()`**

### **Signature**

```js
getOrSet(factoryOrValue, options = {}): Promise<unknown>
```

The method:

1. Calls `GET`.
2. Returns the existing value when non-null.
3. Otherwise evaluates `factoryOrValue`.
4. Creates a fresh cloned/reset SET builder.
5. Adds `NX`.
6. Optionally applies JSON conversion and TTL options.
7. Sends the conditional SET.
8. Returns the produced value if it won.
9. Otherwise performs a second `GET`.

Supported options are:

```txt
json
ex
px
keepTTL
```

### **Example**

```js
const profile = await redis
  .key('profile:{42}', {
    parseJson: true,
  })
  .getOrSet(
    async () => ({
      name: 'Ada',
      role: 'architect',
    }),
    {
      json: true,
      ex: 300,
    },
  );
```

## **42.1 Concurrency behavior**

Multiple callers can evaluate the factory concurrently.

Only a caller whose `SET ... NX` succeeds is considered the winner.

Factory side effects are not deduplicated. Use application-level idempotency when factory evaluation performs expensive or external work.

## **42.2 Return-shape nuance**

The winning caller receives the original factory value.

A losing caller receives the result of a second `get()`.

Without consistent JSON parse configuration, those two paths can produce different JavaScript shapes—for example, an object for the winner and a Buffer containing JSON for the loser.

---

# **43. Key-Chain Observability and Metrics**

## **43.1 Chain events**

Events are active only when:

```txt
observable: true
or
observer is supplied
```

| Event                    | Payload                                                                 | When it fires                        |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------ |
| `chain:command`          | `{ key, command, argsPreview, slot }`                                   | Before `client.sendCommand()`        |
| `chain:success`          | `{ key, command, argsPreview, durationMs, ok: true, slot }`             | Command resolves                     |
| `chain:error`            | `{ key, command, argsPreview, durationMs, ok: false, errorCode, slot }` | Client command rejects               |
| `chain:validation-error` | `{ key, command, errorCode, ok: false, slot }`                          | Chain validation constructs an error |

Selected command values are redacted in event previews.

## **43.2 Observer forms**

Function:

```js
const chain = redis.key('profile:{42}', {
  observer(event, payload) {
    console.log(event, payload);
  },
});
```

Object:

```js
const chain = redis.key('profile:{42}', {
  observer: {
    success(payload) {
      console.log(payload);
    },
    'chain:error'(payload) {
      console.error(payload);
    },
  },
});
```

## **43.3 Client listener forwarding**

The chain manually reads matching listeners from the client and invokes them in `try/catch`.

This is defensive forwarding rather than ordinary `EventEmitter.emit()` propagation. Listener exceptions are suppressed.

## **43.4 Metrics**

Enable with:

```js
{
  metrics: true,
}
```

`metrics()` then returns:

```js
{
  commands,
  successes,
  errors,
  validationErrors,
}
```

When disabled:

```js
{
  enabled: false,
}
```

Metrics do not by themselves activate event forwarding.

---

# **44. Key-Chain Error Inventory**

`KeyMutationChainError` contains:

```txt
name
code
key
command
option
cause
detail
```

| Error code                          | Trigger                                                                                  | Typical delivery                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `CHAIN_INVALID_KEY`                 | Constructor receives unsupported key type                                                | Synchronous throw                                |
| `CHAIN_INVALID_VALUE`               | Unsupported binary input, invalid number, malformed hash input, forbidden null/undefined | Usually synchronous throw                        |
| `CHAIN_JSON_STRINGIFY_FAILED`       | `JSON.stringify()` throws or returns undefined                                           | Synchronous throw from `json()`                  |
| `CHAIN_JSON_PARSE_FAILED`           | `get()` result is invalid JSON                                                           | Rejected Promise                                 |
| `CHAIN_INVALID_TTL`                 | Invalid TTL, absent TTL for `applyTTL()`, or standalone `KEEPTTL` use                    | Throw or rejected Promise                        |
| `CHAIN_OPTION_CONFLICT`             | Conflicting TTL or condition mode                                                        | Synchronous throw                                |
| `CHAIN_MISSING_VALUE`               | `save()` or SET-mode `exec()` has no value                                               | Rejected Promise; synchronous from `toCommand()` |
| `CHAIN_INVALID_COMMAND`             | `toCommand()` is requested with no pending operation in operation mode                   | Throw or rejection depending caller              |
| `CHAIN_CLUSTER_CROSS_SLOT`          | Explicit or rename slot validation fails                                                 | Usually synchronous throw                        |
| `CHAIN_CLIENT_MISSING_SEND_COMMAND` | Client lacks command or script-manager support required by the operation                 | Throw or rejected Promise                        |
| `CHAIN_ERROR`                       | Default supporting error code                                                            | Used when no more specific code is supplied      |

## **44.1 Passed-through client errors**

`_executeCommand()` does not wrap ordinary client command failures.

Errors from:

* Command policy.
* Encoding.
* Admission.
* Timeout.
* Disconnect.
* Redis replies.

are rethrown as supplied by `client.sendCommand()`.

This preserves command-ticket delivery fields where the underlying error carries them.

---

# **45. Key-Chain Request/Reply Separation**

## **45.1 SET builder**

| Layer                  | Behavior                                                                      |
| ---------------------- | ----------------------------------------------------------------------------- |
| RawNode Redis sends    | Compiled `SET key value` with configured TTL, condition, and old-value tokens |
| Redis normally replies | ⚠️ **External Redis behavior:** command- and option-specific result           |
| RawNode Redis exposes  | Parsed Redis reply                                                            |

## **45.2 JSON GET**

| Layer                  | Behavior                                                    |
| ---------------------- | ----------------------------------------------------------- |
| RawNode Redis sends    | `GET key`                                                   |
| Redis normally replies | ⚠️ **External Redis behavior:** bulk value or null          |
| RawNode Redis exposes  | `null`, or `JSON.parse()` output when parse mode is enabled |

## **45.3 Counter with ordinary TTL**

| Layer                  | Behavior                                                   |
| ---------------------- | ---------------------------------------------------------- |
| RawNode Redis sends    | Counter command, then a separate TTL command               |
| Redis normally replies | ⚠️ **External Redis behavior:** one reply for each command |
| RawNode Redis exposes  | Counter result; TTL result is awaited but not returned     |

## **45.4 Counter TTL-if-new**

| Layer                  | Behavior                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| RawNode Redis sends    | Script-manager execution when available; otherwise counter plus possible TTL |
| Redis normally replies | ⚠️ **External Redis behavior:** counter result or script error               |
| RawNode Redis exposes  | Counter result                                                               |

## **45.5 `getOrSet()`**

| Layer                  | Behavior                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `GET`, possibly `SET ... NX`, and possibly a second `GET`                                |
| Redis normally replies | ⚠️ **External Redis behavior:** existing value, conditional SET result, or winning value |
| RawNode Redis exposes  | Existing value, winning factory value, or second GET result                              |

---

# **46. Stateful-Object Concurrency**

Both returned APIs are mutable.

## **46.1 TransactionChain**

Do not:

* Queue commands while `exec()` is in progress.
* Call overlapping `exec()` operations on the same chain.
* Call `reset()` while WATCH or execution work is active.
* Mutate captured Buffer or object arguments before terminal settlement.
* Assume a cloned chain owns the original chain’s server-side WATCH.

Use a new transaction chain for concurrent work.

## **46.2 KeyMutationChain**

Do not concurrently mutate and execute the same chain.

This is unsafe:

```js
const chain = redis.key('counter:{42}');

const first = chain.incr().exec();
const second = chain.decr().exec();
```

Both calls share `_op`, TTL, condition, and value state.

Create separate chains or clones:

```js
const base = redis.key('counter:{42}');

const first = base.clone().reset().incr().exec();
const second = base.clone().reset().decr().exec();

await Promise.all([first, second]);
```

A clone is only a shallow copy for many stored values.

---

# **47. Performance and Resource Characteristics**

## **47.1 Transaction command storage**

Transaction commands are held in a JavaScript array until execution.

Memory use grows with:

```txt
queued command count
argument count
retained Buffer/object values
key-hint count
watched-key count
```

The default local command limit is `100000`.

## **47.2 Transaction network operations**

A transaction with `N` queued commands sends:

```txt
N + 2 command operations
```

for:

```txt
MULTI
N queued commands
EXEC
```

An immediate WATCH adds another command operation.

The transaction helper does not encode these into one client pipeline envelope.

## **47.3 Dedicated transaction clients**

An isolated transaction can create or reuse an additional Redis socket through the transaction role pool.

The number of active transaction sockets is bounded by the configured pool maximum, not by the chain itself.

## **47.4 Slot calculation**

Slot validation calculates CRC16/XMODEM over each known key or hash tag.

Validation cost grows with the number and byte length of known keys.

## **47.5 Local inspection allocations**

These methods allocate arrays or objects:

```txt
commands()
toPipeline()
preview()
clone()
allKeys()
slotInfo()
```

## **47.6 Key-chain JSON**

`json()` and JSON-enabled `get()` use synchronous `JSON.stringify()` and `JSON.parse()`.

Large values can delay the event loop.

## **47.7 Script-backed helpers**

`unlock()` and counter-TTL-if-new use `ScriptManager`. Script registration and execution costs belong to that manager and are documented with script integration.

## **47.8 No benchmark claim**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **48. Confirmed Limitations and Operational Boundaries**

## **48.1 `multi()` is a local builder**

It does not send Redis `MULTI` until `exec()`.

## **48.2 Transactions may use the shared main connection**

The `compat` profile disables role pools by default. `isolate: true` cannot acquire an isolated lane when client roles are disabled.

## **48.3 Same-slot validation is enabled on standalone clients**

Multi-key standalone transactions can be rejected unless validation is disabled or matching hash tags are used.

## **48.4 Key extraction is incomplete by design**

Unknown commands are assumed to use their first argument as a key. Complex unsupported grammars can produce incorrect slot analysis.

Use `key()` or `keys()` hints and verify `slotInfo()` for commands outside the recognized set.

## **48.5 Transaction timeout does not cover earlier WATCH waits**

The timeout race begins after transaction control Promises have been awaited.

## **48.6 Transaction timeout and abort do not cancel Redis commands**

Already submitted commands continue their client and wire lifecycle.

## **48.7 Detailed managed transactions do not use strict-null retry**

An aborted detailed result is an object, not `null`.

## **48.8 `discard()` does not send Redis `DISCARD`**

Because `MULTI` is not sent before `exec()`, discard clears local state and sends only `UNWATCH` when required.

## **48.9 `reset()` is not server cleanup**

It neither unwatches nor releases an active transaction lease.

## **48.10 `clone()` does not recreate WATCH**

Copied watched-key metadata is not an active server-side watch.

## **48.11 Dynamic transaction methods accept typographical errors**

Unknown properties become uppercase command names.

## **48.12 EXEC result elements are not inspected**

An Error inside an `EXEC` array is returned as part of that array.

## **48.13 Redis transactions provide no SQL-style rollback**

Error results do not imply reversal of successful operations.

## **48.14 `KeyMutationChain.set()` does not execute**

It sets the pending builder value. Use `save()` or `exec()`.

## **48.15 Key chains have no per-operation timeout option**

Immediate and built commands call `client.sendCommand(command)` without chain-specific timeout or signal options.

The client’s default command timeout still applies.

## **48.16 `allowUndefined` does not reconfigure the encoder**

The chain can accept the value locally and still fail during command encoding.

## **48.17 `json: true` does not stringify `data()`**

Call `json(value)` explicitly.

## **48.18 Counter plus ordinary TTL is not atomic**

The counter can succeed before TTL application fails.

## **48.19 `KEEPTTL` is not a counter TTL mode**

Use it only with the SET builder.

## **48.20 `hgetall()` expects an array reply**

A non-array result currently becomes an empty null-prototype object.

## **48.21 `getOrSet()` can compute more than once**

Concurrent callers can all evaluate the factory before one `SET NX` wins.

## **48.22 Lock helpers do not establish a complete distributed-lock protocol**

They provide conditional set and compare-and-delete primitives only.

## **48.23 Returned chains are not concurrency-safe mutable coordinators**

Use one chain per logical operation.

---

# **49. Chapter Summary**

`RawNodeRedis` exposes transaction and key-focused command builders through:

```txt
multi()
transaction()
tx()
withTransaction()

chain()
key()
forKey()
```

A `TransactionChain`:

```txt
queues commands locally
        │
optionally WATCHes immediately
        │
acquires a transaction-role connection when available
        │
validates known Redis Cluster slots
        │
sends MULTI / commands / EXEC
        │
returns the EXEC result
        │
releases or destroys its lease
```

Its most important boundaries are:

```txt
MULTI is deferred until exec().

WATCH is immediate.

Isolation depends on client role support.

Slot validation is enabled by default even on standalone clients.

Timeout and abort do not cancel Redis execution.

EXEC null is an executed-but-aborted transaction state.

No SQL-style rollback is provided.
```

A `KeyMutationChain`:

```txt
binds operations to one key
        │
builds SET or counter state
        │
or executes immediate key commands
        │
delegates to client.sendCommand()
```

Its most important boundaries are:

```txt
chain.set(value) is a builder method, not immediate Redis SET.

save() or exec() performs a pending SET.

JSON conversion is explicit and synchronous.

Counter + ordinary TTL uses separate commands.

The script-backed ifNew counter path is available through RawNodeRedis.scripts.

The chain owns no socket and must not be mutated concurrently.
```

Reply: “Begin Chapter 8” to continue.
