# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 1 — Introduction, Scope, and Mental Model**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/utils/crc16.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/skins/cluster/index.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` is RawNode Redis’s **connection-affine transaction builder and execution coordinator**. It captures Redis commands through a constructor-returned `Proxy`, stores ordinary transaction commands locally, sends `WATCH` and `UNWATCH` as immediate control operations, validates discovered key slots, coordinates `MULTI`/queued commands/`EXEC`, detects `EXEC === null` optimistic-lock aborts, and manages an optional transaction-role connection lease.

The module does not implement Redis itself. Socket ownership, RESP encoding and parsing, pending-reply ordering, command-admission policy, topology discovery, connection pooling, and server-side transaction semantics are delegated to the supplied client, supporting modules, and Redis server.

---

## **Documentation Set**

1. **Introduction, Scope, and Mental Model**
2. **Construction, Options, Proxy Semantics, and Initial State**
3. **Command Capture: Dynamic Commands, Raw Commands, and Typed Helpers**
4. **WATCH, UNWATCH, Immediate Control Commands, and Optimistic Locking**
5. **Execution: MULTI, QUEUED Replies, EXEC, Detailed Results, and Aborts**
6. **Connection Isolation, Transaction Role Leases, and Pool Lifecycle**
7. **Key Discovery, Route Keys, Redis Cluster Slots, and Cross-Slot Validation**
8. **Timeouts, AbortSignal, Failure Ambiguity, and Dirty-Lease Handling**
9. **Discard, Dispose, Async Disposal, and Cleanup Guarantees**
10. **Inspection, Preview, Redaction, Clone, Reset, and State Queries**
11. **Retry Coordination with `retryOnAbort()` and `RawNodeRedis.withTransaction()`**
12. **Events, Observers, Dispatcher Integration, and Error Reference**
13. **Performance Characteristics and Operational Safety**
14. **Production Recipes**
15. **Troubleshooting**
16. **FAQ and Reference Appendix**

---

## **1. Module Role**

`TransactionChain` sits between an application-facing Redis client and the client’s normal command-sending path.

Its primary responsibilities are:

| Responsibility            | Current behavior                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| Transaction construction  | Creates local transaction state and returns a command-capturing `Proxy`                       |
| Command capture           | Stores dynamic, raw, and typed-helper commands in a local `pipeline` array                    |
| Control sequencing        | Starts `WATCH` and `UNWATCH` operations immediately                                           |
| Transaction execution     | Sends `MULTI`, each queued command, and `EXEC` in order                                       |
| Optimistic-lock detection | Interprets an `EXEC` result of `null` as an aborted transaction                               |
| Connection affinity       | Optionally acquires and caches a transaction-role lease                                       |
| Cluster preparation       | Discovers keys, calculates slots, chooses a route key, and validates same-slot use            |
| Local cancellation        | Races transaction completion against a timeout or `AbortSignal`                               |
| Inspection                | Exposes command, key, state, result, preview, and slot inspection APIs                        |
| Cleanup                   | Releases or destroys a lease and performs best-effort `UNWATCH` during disposal               |
| Observability             | Optionally forwards transaction events to observers, the client, or an application dispatcher |

The target source defines the exact transaction states, normalized defaults, error type, Proxy behavior, command queue, control flow, execution flow, and lease lifecycle. 

---

## **2. What `TransactionChain` Is—and Is Not**

| `TransactionChain` is                                                        | `TransactionChain` is not                                      |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A local builder for a future Redis `MULTI`/`EXEC` sequence                   | A TCP connection or socket implementation                      |
| A `Proxy` that turns unknown property names into Redis command names         | A generated, metadata-validated command-method catalog         |
| A coordinator for immediate `WATCH`/`UNWATCH` controls and deferred commands | A generic pipeline where every call is sent immediately        |
| An optional consumer of a dedicated transaction-role lease                   | The implementation of `ConnectionPool` or `ConnectionLease`    |
| A local Redis Cluster slot validator and route-key selector                  | A Cluster topology-discovery or `MOVED`/`ASK` handler          |
| A detector of Redis optimistic-lock aborts                                   | A rollback engine                                              |
| A source of local timeout and abort errors                                   | A mechanism that cancels Redis work already admitted           |
| A callback coordinator through `retryOnAbort()`                              | An automatic transaction retry, backoff, or idempotency system |
| A command and key inspection surface                                         | A comprehensive secret-classification or redaction system      |

> **Important distinction**
>
> The chain coordinates transaction protocol commands, but the Redis server determines the actual transaction semantics and replies. Redis-controlled behavior is marked as external throughout this documentation.

---

## **3. When to Use It**

Use `TransactionChain` when an operation requires one or more of the following:

* Multiple Redis commands executed through `MULTI` and `EXEC`.
* Optimistic locking with `WATCH`.
* A transaction-scoped, optionally isolated execution connection.
* Local same-slot checking before sending a transaction.
* A fluent command-building API.
* Inspection or redacted preview of a transaction before execution.
* Detection of an optimistic-lock abort through `EXEC === null`.
* Optional detailed results containing `MULTI`, queued-command, and final `EXEC` replies.
* Transaction-specific timeout, `AbortSignal`, events, or observer callbacks.

### **Do not use it when**

| Requirement                                                   | Better fit or limitation                                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| One independent Redis command                                 | Call the client’s ordinary command API                                                                     |
| Several commands that do not need Redis transaction semantics | Use a normal pipeline                                                                                      |
| Commands intentionally span Redis Cluster slots               | A single Redis transaction cannot be represented by this chain unless all discovered keys hash to one slot |
| SQL-style rollback is required                                | Redis transactions do not provide SQL-style rollback                                                       |
| Exactly-once execution is required                            | `TransactionChain` does not establish exactly-once delivery                                                |
| A timeout must guarantee that Redis stopped work              | Local timeout or abort does not cancel admitted server work                                                |
| Commands come from an untrusted property name or raw array    | The chain does not validate dynamic command names against Redis command metadata while queueing            |
| Automatic retry or backoff is required                        | Application code must explicitly coordinate retries                                                        |
| Comprehensive secret redaction is required                    | `preview()` redaction covers only selected commands                                                        |

---

## **4. Confirmed Module Exports**

The target module has exactly two named exports:

```js
export class TransactionChainError extends Error
export class TransactionChain
```

No default export is defined.

No current package entrypoint is part of this documentation baseline. These symbols are therefore classified as **module exports**, not proven package-public exports.

| Export                  | Type                                      | Purpose                                                      | Package-public? | Stability     |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------ | --------------- | ------------- |
| `TransactionChainError` | Class extending `Error`                   | Structured errors created by the transaction module          | Not proven      | Module export |
| `TransactionChain`      | Class whose constructor returns a `Proxy` | Builds, inspects, executes, and cleans up Redis transactions | Not proven      | Module export |

### **`TransactionChainError` at a glance**

A `TransactionChainError` exposes these fields:

| Field           | Meaning                                         |
| --------------- | ----------------------------------------------- |
| `name`          | Always `'TransactionChainError'`                |
| `code`          | Supplied code, or `'TX_ERROR'`                  |
| `transactionId` | Associated transaction identifier when supplied |
| `command`       | Associated command when supplied                |
| `commandIndex`  | Associated queued-command index when supplied   |
| `cause`         | Underlying error when wrapped                   |
| `detail`        | Structured contextual information when supplied |

---

## **5. Public Surface Overview**

Chapter 1 introduces the surface without replacing the later method-by-method reference.

| API group                 | Public surface                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| Construction              | `new TransactionChain(client, options = {})`                                                          |
| Visible queue information | `pipeline`, `length`                                                                                  |
| Generic command capture   | `command()`, `add()`, `raw()`                                                                         |
| Typed helpers             | `set()`, `get()`, `del()`, `hset()`, `expire()`, `incr()`, `incrBy()`, `xadd()`                       |
| Dynamic Proxy commands    | Any unknown string property, converted to an uppercase command name                                   |
| Optimistic controls       | `watch()`, `watchNow()`, `unwatch()`, `unwatchNow()`                                                  |
| Key and slot APIs         | `key()`, `keys()`, `allKeys()`, `slot()`, `slotInfo()`, `assertSameSlot()`                            |
| Inspection                | `commands()`, `toPipeline()`, `preview()`                                                             |
| Local mutation            | `clear()`, `reset()`, `clone()`                                                                       |
| State queries             | `isEmpty()`, `isExecuted()`, `isDiscarded()`, `isAborted()`, `state()`, `lastResult()`, `lastError()` |
| Execution                 | `exec()`, `discard()`, `retryOnAbort()`                                                               |
| Cleanup                   | `dispose()`, `[Symbol.asyncDispose]()`                                                                |

### **Proxy-based command capture**

The constructor returns a `Proxy`, not the unwrapped class instance.

For an unknown string property:

```js
tx.zadd('scores:{1}', 100, 'member');
```

the Proxy queues the equivalent command shape:

```js
['ZADD', 'scores:{1}', 100, 'member']
```

The Proxy also:

* Binds known methods to the underlying target.
* Returns `undefined` for `then`, preventing the chain from being treated as a Promise-like thenable.
* Reports `TransactionChain` through `Symbol.toStringTag`.
* Returns `undefined` for unknown symbol properties.

Dynamic command capture does **not** prove that the command exists, is allowed, has valid arguments, or uses the expected key positions.

---

## **6. How `RawNodeRedis` Exposes `TransactionChain`**

The current client source imports `TransactionChain` and exposes it through `multi()`, `transaction()`, and `tx()`. 

| Client call                           | Behavior                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `redis.multi(options)`                | Returns a new `TransactionChain`                                                          |
| `redis.transaction(options)`          | Returns a new `TransactionChain`                                                          |
| `redis.tx(options)`                   | Delegates to `transaction()` and returns a new chain                                      |
| `redis.transaction(handler)`          | Delegates to `withTransaction()` and returns its Promise; the callback receives the chain |
| `redis.transaction(options, handler)` | Delegates to `withTransaction(options, handler)`                                          |
| `redis.tx(handler)`                   | Uses the same handler overloads as `transaction()`                                        |

Example construction through the client:

```js
const tx = redis.multi({
  isolate: true,
  validateClusterKeys: true,
});
```

At this point:

* No `MULTI` command has been sent.
* The chain is in the `building` state.
* Ordinary commands are still local.
* A transaction-role connection has not necessarily been acquired yet.

`RawNodeRedis.withTransaction()` provides additional handler coordination, optional watch setup, automatic execution or discard decisions, and retry-loop behavior. Those semantics are documented in Chapter 11.

---

## **7. Core Mental Model**

The chain has two fundamentally different command paths:

1. **Ordinary transaction commands** are stored locally.
2. **`WATCH` and `UNWATCH` controls** begin sending immediately because they must occur outside `MULTI`.

```txt
builder Proxy
  ├─ dynamic/typed commands ──► local pipeline array
  ├─ WATCH / UNWATCH ─────────► immediate control command
  ├─ key hints / extracted keys ► slot validation + route key
  └─ exec()
       ├─ optional transaction-role lease
       ├─ await control promises
       ├─ MULTI
       ├─ command 1 ... command N
       ├─ EXEC
       ├─ map replies / detect null abort
       └─ release or destroy lease
```

### **Immediate versus deferred behavior**

| Operation                              | Local or immediate?          | What happens                                                                                |
| -------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- |
| `new TransactionChain(...)`            | Local                        | Creates state and returns the Proxy                                                         |
| Dynamic command such as `tx.zadd(...)` | Local                        | Appends an uppercase command array                                                          |
| Typed helper such as `tx.set(...)`     | Local                        | Appends a command through `command()`                                                       |
| `raw(['GET', key])`                    | Local                        | Normalizes and appends a copied outer command array                                         |
| `watch(key)`                           | Immediate control initiation | Starts `_send(['WATCH', key])`, stores its Promise, and returns the Proxy before settlement |
| `watchNow(key)`                        | Immediate and awaited        | Starts `WATCH`, then waits for all stored control Promises                                  |
| `unwatch()`                            | Immediate control initiation | Clears the local watched-key list, starts `UNWATCH`, and returns the Proxy                  |
| `unwatchNow()`                         | Immediate and awaited        | Starts `UNWATCH`, then waits for all stored control Promises                                |
| `exec()`                               | Execution boundary           | Waits for stored controls, then sends the transaction sequence                              |
| `discard()`                            | Cleanup boundary             | Clears the local queue and sends `UNWATCH` only when watched keys remain                    |

> Calling `watch()` without awaiting it does not allow `MULTI` to pass it: `exec()` waits for stored control Promises before sending `MULTI`. Use `watchNow()` when application work must begin only after the control reply has settled.

---

## **8. State and Lifecycle Model**

The exact state strings are:

```txt
building
watching
executing
executed
discarded
failed
```

### **Primary state flow**

```txt
building ──watch()──► watching
   │                    │
   ├────exec()───────────┴──► executing ──success/abort──► executed
   │                                 └──error────────────► failed
   └────discard()────────────────────────────────────────► discarded
```

This diagram represents the normal transaction path. It is not a claim that every other method call or transition is mechanically prohibited.

### **State meanings**

| State       | Meaning                                                                        |
| ----------- | ------------------------------------------------------------------------------ |
| `building`  | Initial state; commands and key hints can be added                             |
| `watching`  | At least one `watch()` call has added watched keys                             |
| `executing` | `exec()` has begun its main execution path                                     |
| `executed`  | The final `EXEC` result was received, including an `EXEC === null` abort       |
| `discarded` | The local transaction was discarded                                            |
| `failed`    | An error was caught in the main `MULTI`/command/`EXEC` result-collection phase |

Important lifecycle details:

* An optimistic-lock abort is **not** represented by `failed`.
* When `EXEC` returns `null`, state becomes `executed` and `isAborted()` becomes `true`.
* `dispose()` does not change the transaction state.
* `reset()` returns the chain to `building` and clears local flags and arrays.
* Mutation methods reject use while `executing`, after `failed`, after execution, or after discard according to their individual guards.
* `watch()` and `unwatch()` use a narrower executed/discarded guard rather than the full mutable-state guard; the diagram should therefore not be interpreted as a complete enforcement matrix.

---

## **9. Execution Flow**

The ordinary `exec()` path is:

```txt
Application calls exec()
          │
          ▼
Validate client and terminal flags
          │
          ├── no commands + no watched keys
          │       └──► state = executed
          │            return [] without Redis commands
          │
          ▼
Optional same-slot validation
          │
          ▼
state = executing
emit transaction:exec:start when observability is enabled
          │
          ▼
Await all stored WATCH / UNWATCH control Promises
          │
          ▼
Resolve execution target
          │
          ├── transaction-role lease, when supported and enabled
          │
          └── original supplied client otherwise
          │
          ▼
Send MULTI
          │
          ▼
Send command 1 ... command N
          │
          ▼
Send EXEC
          │
          ▼
Collect all replies with Promise.all()
          │
          ├── optional local timeout / AbortSignal race
          │
          ▼
Extract:
  multi   = first reply
  queued  = intermediate replies
  results = final EXEC reply
          │
          ├── results === null
          │       └──► aborted = true, state = executed
          │
          ├── normal result
          │       └──► aborted = false, state = executed
          │
          └── caught execution error
                  └──► state = failed, lease marked dirty
          │
          ▼
Release or destroy transaction lease
```

Once execution enters the main reply-collection `try` block, lease release runs from `finally`. Callers should still use `dispose()` for abandoned chains and for failures that occur before that phase, including a rejected stored control Promise.

### **Redis request/reply separation**

| Layer                      | Behavior                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends        | Optional immediate `WATCH`/`UNWATCH`; during execution, `MULTI`, each queued command, then `EXEC`                                                        |
| Redis normally replies     | **External Redis behavior:** control acknowledgements, a `MULTI` acknowledgement, `QUEUED` replies, and either an `EXEC` result array or `null`          |
| `TransactionChain` exposes | By default, the final `EXEC` result; with detailed mode, a wrapper containing `multi`, `queued`, `results`, commands, state, slots, counts, and duration |

---

## **10. Minimal Quick Start**

The package-level import surface is not part of this source baseline, so this example uses repository-relative module imports.

This example also uses the current `enterprise` client profile, which enables transaction-role pools in the supporting configuration.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const tx = redis.multi();

try {
  // Both keys use the same Redis Cluster hash tag.
  tx
    .set('account:{42}:status', 'ready')
    .incr('account:{42}:version');

  const results = await tx.exec();

  // `results` is the final Redis EXEC reply.
  // Individual element values and types are controlled by Redis and the client parser.
  console.log(results);
} finally {
  // Safe after success, and important when execution is abandoned or fails early.
  await tx.dispose();
  await redis.close({ drain: true });
}
```

### **What happens**

1. `redis.multi()` creates the Proxy-backed chain.

2. `set()` and `incr()` append local command arrays.

3. Neither method sends a Redis command.

4. `exec()` validates that the discovered keys share a slot.

5. The chain acquires a transaction-role lease when available.

6. It sends:

   ```txt
   MULTI
   SET account:{42}:status ready
   INCR account:{42}:version
   EXEC
   ```

7. The non-detailed return value is the final Redis `EXEC` result.

8. The lease is released after execution.

---

## **11. WATCH-Based Quick Start**

`WATCH` is an immediate control command. Use `watchNow()` when the application must confirm that `WATCH` settled before it reads data and builds the transaction.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const key = 'counter:{orders}';
const tx = redis.multi();

try {
  await tx.watchNow(key);

  // This read is performed through the client, not queued in the transaction.
  const rawCurrent = await redis.sendCommand(['GET', key]);
  const textCurrent = Buffer.isBuffer(rawCurrent)
    ? rawCurrent.toString('utf8')
    : rawCurrent;

  const current = textCurrent == null ? 0 : Number(textCurrent);
  const next = current + 1;

  tx.set(key, String(next));

  const results = await tx.exec();

  if (results === null) {
    // External Redis behavior: a watched key changed before EXEC.
    // The application decides whether and how to retry.
    console.log('Transaction aborted because the watched key changed.');
  } else {
    console.log('Transaction committed:', results);
  }
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

### **Behavioral notes**

* `watchNow(key)` starts `WATCH` and waits for all stored control operations.
* The read is not part of the transaction queue.
* `set()` remains local until `exec()`.
* Redis may return `null` from `EXEC` when the watched key was modified.
* A `null` result is a normal optimistic-lock abort, not a `TransactionChainError`.
* No automatic retry occurs in this example.
* The application must ensure that repeating the operation is safe.

---

## **12. Dedicated Lease and Isolation Summary**

Transaction isolation is requested by default because normalized `isolate` is `true` unless explicitly set to `false`. A dedicated role lease is used only when all three conditions hold:

```txt
transaction option isolate !== false
client.acquireRole is a function
client.options.roles.enabled !== false
```

When those conditions hold, the chain requests:

```js
client.acquireRole('transaction', {
  timeoutMs: acquireTimeoutMs,
  routeKey,
});
```

It then uses `lease.client` or `lease.resource` as the transaction execution client and caches that client for the chain.

### **Profile integration**

The target module does not select a client profile. The supporting configuration currently defines:

| Client profile | Role behavior                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compat`       | `roles.enabled` is `false`; the transaction falls back to the supplied client                                                                                    |
| `enterprise`   | `roles.enabled` is `true`; a transaction pool is configured with `min: 0`, `max: 8`, `acquireTimeoutMs: 5_000`, `idleTimeoutMs: 30_000`, and `maxWaiters: 2_048` |



### **Lease lifecycle**

A current `ConnectionLease`:

* Exposes the underlying resource through both `resource` and `client`.
* Tracks `id`, `role`, acquisition time, release state, and dirty state.
* Can be marked dirty with `markDirty()`.
* Destroys the resource on release when explicitly requested or marked dirty.
* Supports asynchronous disposal. 

`TransactionChain` releases its lease after normal execution, transaction abort, caught execution failure, discard, or explicit disposal. On an error path, the lease is marked dirty and can be destroyed when `destroyLeaseOnError` remains enabled.

### **Redis Cluster routing**

For a current cluster client, transaction-role acquisition uses the chain’s `routeKey` to calculate a slot, selects a master, obtains the corresponding node client, and delegates role acquisition to that client. 

> **Isolation is conditional**
>
> `isolate: true` expresses a request. It does not guarantee a dedicated resource when the supplied client has no `acquireRole()` method or role pools are disabled. In fallback mode, the chain uses the original client and the target module itself does not reserve an exclusive connection lane.

---

## **13. Redis Transaction Limitations**

### **No SQL-style rollback**

⚠️ **External Redis behavior**

Redis transactions execute queued commands in order, but they do not provide SQL-style rollback. A command error represented inside the `EXEC` result does not imply that other transaction commands were undone.

### **Optimistic aborts return `null`**

⚠️ **External Redis behavior**

When a watched key changes before `EXEC`, Redis may return `null`. `TransactionChain` responds by:

```txt
_executed = true
_aborted = true
_state = "executed"
_lastResult = null
```

It does not throw merely because the transaction was aborted.

### **Cluster keys must share a slot**

`validateClusterKeys` defaults to enabled. Before ordinary execution, the chain gathers key hints, watched keys, and internally extracted command keys, then checks their calculated Redis Cluster slots.

The validation is not conditioned on the supplied client being a cluster client. Multiple discovered keys with different calculated slots can therefore be rejected even when using a standalone client unless validation is disabled.

### **Key discovery is pragmatic, not exhaustive**

The internal extraction switch understands selected command shapes. Unknown commands default to treating argument index `1` as a key.

Consequences include:

* A command with no key at argument `1` may be routed or validated incorrectly.
* A command with several nonstandard key positions may be only partially represented.
* Explicit `key()` or `keys()` hints may be needed.
* Local validation does not replace Redis command metadata.

### **Local timeout and abort do not cancel Redis**

A transaction timeout or `AbortSignal` rejection is a local Promise race. After commands have been admitted, delivery or execution may be ambiguous.

The chain marks the lease dirty on the caught error path and can destroy it to avoid unsafe reuse, but that does not:

* Withdraw commands already written.
* Roll back server effects.
* Prove that `EXEC` did or did not run.
* Make an automatic retry safe.

---

## **14. Major Safety Caveats**

| Concern                | Current behavior                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Construction           | Creating a chain does not send `MULTI`                                                                                       |
| Ordinary command calls | Commands remain local until `exec()`                                                                                         |
| `WATCH`/`UNWATCH`      | These begin sending immediately                                                                                              |
| Command validation     | Dynamic and raw commands are not validated against Redis command metadata while being queued                                 |
| Command policy         | Any policy enforcement belongs to the delegated client path, not the builder itself                                          |
| `EXEC === null`        | Treated as an abort with state `executed`, not as an exception                                                               |
| Automatic retry        | ❌ Not implemented by `exec()`                                                                                                |
| Rollback               | ❌ Not implemented by Redis transactions or this module                                                                       |
| Exactly-once execution | ❌ Not established                                                                                                            |
| Timeout cancellation   | ❌ Local timeout does not cancel admitted Redis work                                                                          |
| Cross-slot validation  | Depends on incomplete internal key extraction and explicit hints                                                             |
| Default slot checking  | Runs regardless of whether the supplied client is standalone or clustered                                                    |
| `discard()`            | Clears the local queue and may send `UNWATCH`; it does not send Redis `DISCARD`                                              |
| `reset()`              | Clears local watch/control state but does not itself send `UNWATCH` or release an existing lease                             |
| `clone()`              | Copies watched-key values but does not replay `WATCH`, copy control Promises, or copy an active lease                        |
| Empty fast path        | A chain with no commands and no watched keys returns `[]` without sending Redis commands                                     |
| Cleanup                | `dispose()` should be retained in `finally`, especially for abandoned chains or failures before the main execution `finally` |
| Redaction              | `preview()` redacts selected positions only for `SET`, `MSET`, `MSETNX`, `HSET`, `XADD`, and `EVAL`                          |
| Raw inspection         | Unredacted previews, key lists, route keys, slot details, and errors may expose operational data                             |
| Dedicated isolation    | Falls back to the supplied client when role acquisition is unavailable or disabled                                           |

---

## **15. Runtime Assumptions**

The current module requires or uses:

```txt
ES modules
node:buffer
Proxy
Promise and async/await
Redis Cluster CRC16 slot calculation
AbortSignal when cancellation is requested
Symbol.asyncDispose when explicit async resource management is used
A client implementing sendCommand(args)
Optionally, sendCommandToKey() and acquireRole()
A Redis server supporting the invoked transaction commands
```

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Package-level import reachability is not established by the current documentation baseline. Examples therefore use repository-relative source imports.

Reply: “Begin Chapter 2” to continue.
