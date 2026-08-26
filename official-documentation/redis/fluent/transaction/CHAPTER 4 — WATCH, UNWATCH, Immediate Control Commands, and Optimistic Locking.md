# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 4 — WATCH, UNWATCH, Immediate Control Commands, and Optimistic Locking**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` treats `WATCH` and `UNWATCH` differently from ordinary transaction commands.

Ordinary commands such as `SET`, `GET`, and `INCR` are captured in the local `pipeline` until `exec()` begins. By contrast, `watch()` and `unwatch()` immediately initiate asynchronous Redis control commands, retain their Promises in an internal control ledger, and return the transaction Proxy before the Redis reply settles.

The awaited variants—`watchNow()` and `unwatchNow()`—provide an acknowledgement barrier by waiting for every control Promise currently stored by the chain.

---

# **1. Optimistic-Locking Mental Model**

Redis `WATCH` provides optimistic check-and-set behavior. It does not prevent other clients from modifying a key. Instead, Redis monitors the watched keys and makes the later `EXEC` conditional: if at least one watched key changes before `EXEC`, the transaction is aborted and `EXEC` returns a null reply. ([Redis][1])

```txt
TransactionChain                 Redis connection
       │
       │ watchNow(key)
       ├────────────────────────► WATCH key
       │                         monitor key changes
       │◄──────────────────────── OK
       │
       │ application reads value
       │ and computes update
       │
       │ set(key, newValue)
       ├──► local pipeline only
       │
       │ exec()
       ├────────────────────────► MULTI
       ├────────────────────────► SET key newValue
       ├────────────────────────► EXEC
       │
       │       key unchanged ───► result array
       │       key changed   ───► null
       ▼
 application decides whether
 to accept, retry, or abandon
```

`WATCH` is therefore a **conflict detector**, not an exclusive lock:

* Other clients can continue writing.
* An application must explicitly handle `EXEC === null`.
* Repeating an operation safely remains an application concern.
* `TransactionChain.exec()` does not automatically retry an aborted transaction.
* Redis transactions do not provide SQL-style rollback.

Redis allows multiple `WATCH` calls and multiple keys in one call. All watched keys remain part of the optimistic condition until `EXEC`, `UNWATCH`, connection closure, or another applicable Redis lifecycle boundary. Redis automatically clears watched keys when `EXEC` is called, whether the transaction commits or aborts. ([Redis][1])

---

# **2. Public API Overview**

| Method              | Kind                |             Redis I/O |        Waits for reply? | Local state after call | Returns                                |
| ------------------- | ------------------- | --------------------: | ----------------------: | ---------------------- | -------------------------------------- |
| `watch(...keys)`    | Public instance API | Initiated immediately |                      No | `'watching'`           | Transaction Proxy                      |
| `watchNow(...keys)` | Public instance API | Initiated immediately | Yes—all stored controls | `'watching'`           | Promise resolving to Transaction Proxy |
| `unwatch()`         | Public instance API | Initiated immediately |                      No | `'building'`           | Transaction Proxy                      |
| `unwatchNow()`      | Public instance API | Initiated immediately | Yes—all stored controls | `'building'`           | Promise resolving to Transaction Proxy |

All four methods are implemented on the class target but are normally reached through the constructor-returned Proxy. The non-awaited methods preserve fluent chainability. The awaited variants return Promises rather than returning the Proxy synchronously. 

---

# **3. Immediate Controls Versus Deferred Commands**

The distinction is fundamental:

```txt
tx.watch(key)             starts WATCH immediately
tx.unwatch()              starts UNWATCH immediately

tx.set(key, value)        appends SET to local pipeline
tx.incr(key)              appends INCR to local pipeline
tx.command(...)           appends command to local pipeline
tx.raw(...)               appends command to local pipeline
```

Example:

```js
const tx = redis.multi();

tx.watch('account:{42}');
tx.set('account:{42}', 'ready');
```

At this point:

* The `WATCH account:{42}` operation has already been initiated.
* `SET account:{42} ready` remains local.
* `MULTI` has not been sent.
* `EXEC` has not been sent.
* `watch()` has not waited for the Redis `WATCH` reply.
* The transaction’s local state is already `'watching'`.

> **State is not acknowledgement**
>
> `state() === 'watching'` means that `watch()` updated local state and initiated the control operation. It does not prove that Redis accepted `WATCH`. Use `await watchNow(...)` when subsequent application work must begin only after the control operation has settled.

---

# **4. Accepted WATCH Key Forms**

Both `watch()` and `watchNow()` accept keys in either variadic form or as one array argument:

```js
tx.watch('key:1', 'key:2');

await tx.watchNow([
  'key:1',
  'key:2',
]);
```

The key normalizer performs one level of array handling:

```txt
watch(key1, key2)       → [key1, key2]
watch([key1, key2])     → [key1, key2]
```

It then removes only `undefined` and `null`.

| Input                         | Local normalized list |
| ----------------------------- | --------------------- |
| `watch('a')`                  | `['a']`               |
| `watch('a', 'b')`             | `['a', 'b']`          |
| `watch(['a', 'b'])`           | `['a', 'b']`          |
| `watch('a', null, undefined)` | `['a']`               |
| `watch([])`                   | Empty; rejected       |
| `watch(null, undefined)`      | Empty; rejected       |

The method does not locally:

* Validate Redis key types.
* Convert keys to strings.
* Copy Buffer contents.
* Deduplicate repeated keys.
* Recursively flatten nested arrays.
* Validate that all keys belong to one Redis Cluster slot.

Watched keys are later included in the chain’s combined key list and therefore participate in `exec()`’s local same-slot validation when `validateClusterKeys` is enabled. The immediate `WATCH` call itself does not run `assertSameSlot()`. 

---

# **5. `watch(...keys)`**

## **5.1 Signature**

```js
watch(...keys)
```

## **5.2 Return value**

Returns the transaction Proxy synchronously:

```js
const returned = tx.watch('account:{42}');

console.log(returned === tx); // true
```

It does not return:

* The Redis `WATCH` reply.
* A Promise for the Redis reply.
* A boolean confirming that the watch is active.

## **5.3 Exact local sequence**

`watch()` performs these operations:

```txt
1. Reject use after execution or discard
2. Normalize the supplied keys
3. Reject an empty normalized key list
4. Append the keys to the local watched-key array
5. Set local state to "watching"
6. Resolve or retain the transaction route key
7. Initiate WATCH through the execution target
8. Attach a no-op rejection handler
9. Store the original control Promise
10. Return the Proxy
```

The command sent is:

```txt
WATCH <key-1> [key-2 ...]
```

The stored Promise is the original `_send()` Promise. Attaching a no-op `.catch()` prevents an otherwise-unobserved asynchronous rejection, but it does not convert the stored Promise into a fulfilled Promise. Later control barriers can still observe the rejection. 

## **5.4 State changes**

Before:

```txt
building
```

After a successful local call:

```txt
watching
```

Repeated calls append more locally watched keys and leave the state as `'watching'`.

```js
tx.watch('account:{42}:balance');
tx.watch('account:{42}:version');
```

This initiates two independent `WATCH` commands and retains two control Promises.

Redis itself supports repeated `WATCH` calls; their effects accumulate until the watched state is cleared. ([Redis][1])

## **5.5 Route-key selection**

The first `watch()` call normally establishes the chain’s persistent route key from the first normalized key:

```txt
existing route key
    │
    ├─ present ──► retain it
    │
    └─ absent ───► first WATCH key
```

Once `_routeKey` is set, subsequent `watch()` and `unwatch()` calls continue to prefer it.

This matters for:

* Redis Cluster node routing.
* Transaction-role lease acquisition.
* Reusing the same execution client for `WATCH`, `MULTI`, commands, and `EXEC`.

The route key is not cleared by `unwatch()`. A transaction chain should therefore be treated as belonging to one routing scope. Constructing a new chain is the predictable choice when moving to an unrelated Redis Cluster slot.

## **5.6 Redis request/reply separation**

| Layer                  | Behavior                                                                      |
| ---------------------- | ----------------------------------------------------------------------------- |
| RawNode Redis sends    | `WATCH <key> [key ...]` through the chain’s selected execution target         |
| Redis normally replies | ⚠️ **External Redis behavior:** a simple-string `OK` reply when accepted      |
| `watch()` exposes      | The transaction Proxy immediately, before the Redis reply settles             |
| `watchNow()` exposes   | A Promise resolving to the transaction Proxy after all stored controls settle |

Redis documents `WATCH key [key ...]` as marking keys for conditional transaction execution and normally returning `OK`. ([Redis][2])

---

# **6. `watchNow(...keys)`**

## **6.1 Signature**

```js
async watchNow(...keys)
```

## **6.2 Return value**

Returns a Promise resolving to the same transaction Proxy:

```js
const returned = await tx.watchNow('account:{42}');

console.log(returned === tx); // true
```

## **6.3 Behavior**

`watchNow()` is equivalent to:

```js
tx.watch(...keys);
await allStoredControlPromises;
return tx;
```

The wait covers **all control Promises stored by the transaction**, not only the Promise created by the newest `watch()` call.

```js
tx.watch('key:{42}:a');

await tx.watchNow('key:{42}:b');
```

The `watchNow()` call waits for both:

```txt
WATCH key:{42}:a
WATCH key:{42}:b
```

This makes `watchNow()` the appropriate API when the application needs to read current data only after Redis has acknowledged the optimistic watch.

## **6.4 Why awaiting matters**

This pattern is unsafe for a read-dependent update:

```js
tx.watch(key);

// WATCH may not have settled yet.
const current = await redis.sendCommand(['GET', key]);
```

Use:

```js
await tx.watchNow(key);

const current = await redis.sendCommand(['GET', key]);
```

The second form establishes an explicit sequencing barrier between the `WATCH` control operation and the application read.

`exec()` also waits for stored controls before it sends `MULTI`, but that later barrier does not retroactively guarantee that an earlier application read happened after `WATCH` was accepted.

---

# **7. `unwatch()`**

## **7.1 Signature**

```js
unwatch()
```

## **7.2 Return value**

Returns the transaction Proxy synchronously:

```js
const returned = tx.unwatch();

console.log(returned === tx); // true
```

The Redis reply is not returned.

## **7.3 Exact local sequence**

`unwatch()` performs these operations:

```txt
1. Reject use after execution or discard
2. Select a route key from:
     existing route key
     first locally watched key
     first explicit key hint
3. Clear the local watched-key array
4. Set local state to "building"
5. Initiate UNWATCH
6. Attach a no-op rejection handler
7. Store the original control Promise
8. Return the Proxy
```

The local watched-key list is cleared **before** the Redis reply settles. The state is likewise changed to `'building'` before acknowledgement. 

## **7.4 `UNWATCH` is always initiated**

`unwatch()` does not test whether the local watched-key list is empty before sending:

```js
const tx = redis.multi();

tx.unwatch();
```

This still initiates:

```txt
UNWATCH
```

Redis defines `UNWATCH` as clearing all keys previously watched by the current transaction context and normally returning `OK`. ([Redis][3])

## **7.5 Queued commands remain**

`unwatch()` affects the optimistic-watch state only. It does not clear `pipeline`.

```js
tx
  .set('account:{42}:status', 'ready')
  .unwatch();

console.log(tx.length); // 1
```

A later `exec()` can still execute the queued `SET`, but without the locally recorded watched-key condition.

> **Do not confuse `UNWATCH` with discard**
>
> `unwatch()` clears watched-key state. It does not abandon locally queued transaction commands. Use the transaction’s discard or queue-management APIs when the commands themselves must also be removed.

## **7.6 Local state can precede server state**

Immediately after:

```js
tx.unwatch();
```

the following are already true locally:

```txt
state()       → "building"
watched keys  → []
```

The Redis `UNWATCH` reply may still be pending or may eventually reject.

If the delegated `UNWATCH` operation rejects:

* The local watched-key list is not restored.
* The local state remains `'building'`.
* The failed Promise remains in the control ledger.
* A later control barrier can observe the rejection.
* `unwatch()` itself has already returned the Proxy.

---

# **8. `unwatchNow()`**

## **8.1 Signature**

```js
async unwatchNow()
```

## **8.2 Return value**

Returns a Promise resolving to the transaction Proxy:

```js
const returned = await tx.unwatchNow();

console.log(returned === tx); // true
```

It does not resolve to Redis’s normal `OK` reply.

## **8.3 Behavior**

`unwatchNow()`:

1. Calls `unwatch()`.
2. Initiates `UNWATCH`.
3. Waits for every currently stored control Promise.
4. Resolves to the Proxy when all those Promises fulfill.

That wait can include:

* Earlier `WATCH` operations.
* Earlier `UNWATCH` operations.
* The newly initiated `UNWATCH`.

```js
await tx.watchNow('account:{42}');

// Decided not to proceed.
await tx.unwatchNow();
```

After successful settlement:

* The local state is `'building'`.
* The local watched-key list is empty.
* The existing route key remains retained.
* The local command pipeline is unchanged.

---

# **9. The Internal Control-Promise Ledger**

`_controlPromises` is internal and unstable, but its behavior determines the public sequencing contract.

## **9.1 Promise retention**

Every `watch()` and `unwatch()` call appends one Promise:

```txt
_controlPromises
  ├─ WATCH promise 1
  ├─ WATCH promise 2
  ├─ UNWATCH promise 3
  └─ ...
```

Settled Promises are not removed automatically.

They remain until an operation such as `reset()` clears the internal array or the whole chain becomes unreachable.

## **9.2 Control barriers**

The internal control wait:

1. Shallow-copies the current Promise array.
2. Calls `Promise.all()` on that snapshot.
3. Returns all control replies when every Promise fulfills.
4. Rejects when any Promise rejects.

This means a previously rejected control Promise remains observable by every later barrier:

```txt
WATCH promise rejects
        │
        ├── watchNow() rejects
        ├── unwatchNow() rejects
        ├── non-empty exec() rejects before MULTI
        └── discard() rejects through its discard error path
```

Calling `unwatch()` does not remove a previously rejected `WATCH` Promise.

## **9.3 Snapshot behavior**

Each barrier waits only for the control Promises present when the internal snapshot is created.

A control call appended concurrently after the snapshot is not guaranteed to be included in that particular wait.

Therefore, do not call `watch()` or `unwatch()` concurrently with an already-started `exec()`.

## **9.4 Empty execution exception**

A non-empty or watched execution path waits for controls before sending `MULTI`.

However, `exec()` has an earlier fast path when both conditions are true:

```txt
pipeline.length === 0
watchedKeys.length === 0
```

That fast path returns `[]` without sending Redis commands and without entering the normal control barrier.

Consequently, this sequence does not make `exec()` an acknowledgement barrier for `UNWATCH`:

```js
const tx = redis.multi();

tx.unwatch();
const result = await tx.exec(); // Empty fast path can return [].
```

Use `await tx.unwatchNow()` when acknowledgement of the control operation matters.

---

# **10. State Model for WATCH and UNWATCH**

```txt
building
   │
   │ watch()
   ▼
watching
   │
   │ additional watch()
   ├──────────────► watching
   │
   │ unwatch()
   ▼
building
```

## **10.1 Local transition table**

| Operation      | Normal starting state    | Immediate local result | Redis acknowledgement required for state change? |
| -------------- | ------------------------ | ---------------------- | -----------------------------------------------: |
| `watch()`      | `building` or `watching` | `watching`             |                                               No |
| `watchNow()`   | `building` or `watching` | `watching`             |       Method resolves only after controls settle |
| `unwatch()`    | `watching` or `building` | `building`             |                                               No |
| `unwatchNow()` | `watching` or `building` | `building`             |       Method resolves only after controls settle |

## **10.2 Guard scope**

These four methods call the narrower executed/discarded guard, not the full mutation guard.

They reject when:

```txt
_executed  === true
_discarded === true
```

The current source does not explicitly block `watch()` or `unwatch()` merely because local state is:

```txt
executing
failed
```

That does **not** make concurrent or post-failure control mutation safe. It means the public control methods use a narrower guard than ordinary command-capture methods.

> **Concurrency rule**
>
> Treat `watch()`, `unwatch()`, and `exec()` as a serial lifecycle. Do not add control operations after execution has started, and do not share one transaction chain among competing asynchronous workflows.

---

# **11. Local State Versus Redis State**

The chain tracks its own local interpretation of watched keys, but Redis owns the actual server-side watch state.

| Situation                       | Local state                          | Redis state                                         |
| ------------------------------- | ------------------------------------ | --------------------------------------------------- |
| Immediately after `watch()`     | `watching`; keys appended            | WATCH may still be pending                          |
| After successful `watchNow()`   | `watching`; keys appended            | WATCH control Promise fulfilled                     |
| Immediately after `unwatch()`   | `building`; keys cleared             | UNWATCH may still be pending                        |
| After successful `unwatchNow()` | `building`; keys cleared             | All stored control Promises fulfilled               |
| Failed `WATCH`                  | Usually still `watching`             | WATCH was not confirmed                             |
| Failed `UNWATCH`                | Already `building`; local keys empty | Server-side watched state may be uncertain          |
| Successful `EXEC`               | Eventually `executed`                | ⚠️ Redis clears watched keys                        |
| `EXEC === null`                 | `executed`, aborted flag true        | ⚠️ Redis clears watched keys after the aborted EXEC |

Redis documents that `EXEC` clears all watched keys regardless of whether the transaction commits or aborts. It also documents that `UNWATCH` clears all previously watched keys. ([Redis][1])

---

# **12. Connection Affinity**

Redis watch state belongs to the Redis connection on which `WATCH` was issued. `TransactionChain` therefore routes its immediate controls and later transaction commands through a cached execution target.

```txt
watch()
   │
   ▼
resolve execution target
   │
   ├─ optional transaction-role lease
   └─ original client fallback
            │
            ▼
cache execution client
            │
            ├─ WATCH
            ├─ UNWATCH
            ├─ MULTI
            ├─ queued commands
            └─ EXEC
```

The internal send path uses:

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

when key-based routing is available. Otherwise it uses:

```js
target.sendCommand(args, {
  dedicated: false,
  role: 'transaction',
});
```

The first control operation can therefore trigger transaction-role lease acquisition before `exec()` begins. The selected execution client is cached for the chain. 

## **12.1 Isolation is conditional**

A dedicated lease is requested only when:

```txt
options.isolate !== false
client.acquireRole exists
client.options.roles.enabled !== false
```

Otherwise, the supplied client is used directly.

Fallback to the original client does not prove that the transaction has an exclusive connection lane. Other operations performed through that client may share its connection.

> **WATCH requires connection discipline**
>
> For predictable optimistic-lock behavior, keep the whole `WATCH` → application decision → `MULTI`/`EXEC` lifecycle inside one transaction chain and retain its cleanup boundary.

---

# **13. Redis Cluster Considerations**

Redis documents that `WATCH` behavior has additional considerations in clustered environments. ([Redis][2])

`TransactionChain` applies these local behaviors:

* The first watched key can become the route key.
* The route key is retained after `unwatch()`.
* Watched keys are included in later combined-key inspection.
* `exec()` can reject locally when discovered keys do not hash to the same slot.
* `watch()` itself does not run same-slot validation before initiating Redis I/O.

This ordering matters:

```txt
watch(keyA, keyB)
      │
      ├─ WATCH is initiated immediately
      │
      └─ local same-slot validation occurs later at exec()
```

A later local cross-slot failure does not prove that no earlier control operation reached Redis. Retain `dispose()` in a `finally` block so an abandoned watched chain receives its cleanup path.

Use one shared Redis Cluster hash tag when all transaction keys belong to one logical operation:

```js
const balanceKey = 'account:{42}:balance';
const versionKey = 'account:{42}:version';

await tx.watchNow(balanceKey, versionKey);
```

The hash-tag recommendation reflects normal Redis Cluster slot semantics; actual topology routing remains delegated to the supplied client.

---

# **14. Redis Request/Reply Separation**

## **14.1 WATCH**

| Layer                  | Behavior                                                                         |
| ---------------------- | -------------------------------------------------------------------------------- |
| RawNode Redis sends    | `WATCH <key-1> [key-2 ...]`                                                      |
| Redis normally replies | ⚠️ **External Redis behavior:** simple-string `OK` when accepted                 |
| `watch()` exposes      | Transaction Proxy before the reply settles                                       |
| `watchNow()` exposes   | Transaction Proxy after all stored control Promises fulfill                      |
| Failure exposure       | Delegated rejection is retained and later observed by an awaited control barrier |

## **14.2 UNWATCH**

| Layer                  | Behavior                                                               |
| ---------------------- | ---------------------------------------------------------------------- |
| RawNode Redis sends    | `UNWATCH`                                                              |
| Redis normally replies | ⚠️ **External Redis behavior:** simple-string `OK`                     |
| `unwatch()` exposes    | Transaction Proxy before the reply settles                             |
| `unwatchNow()` exposes | Transaction Proxy after all stored control Promises fulfill            |
| Local mutation timing  | Watched keys are cleared and state becomes `building` before the reply |

## **14.3 Later EXEC conflict**

| Layer                      | Behavior                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends        | `EXEC` after `MULTI` and queued transaction commands                                                                      |
| Redis normally replies     | ⚠️ **External Redis behavior:** result array when the watched condition remains valid, or null when a watched key changed |
| `TransactionChain` exposes | The final result array or `null`; `null` also sets the local aborted flag                                                 |

Redis’s official transaction documentation identifies the null `EXEC` result as the optimistic-lock conflict signal. ([Redis][1])

---

# **15. Error and Rejection Behavior**

## **15.1 Local control errors**

| Condition                     | Code                   | `watch()` / `unwatch()` behavior | Awaited variant  |
| ----------------------------- | ---------------------- | -------------------------------- | ---------------- |
| No usable WATCH keys          | `TX_WATCH_FAILED`      | Synchronous throw                | Rejected Promise |
| Transaction already executed  | `TX_ALREADY_EXECUTED`  | Synchronous throw                | Rejected Promise |
| Transaction already discarded | `TX_ALREADY_DISCARDED` | Synchronous throw                | Rejected Promise |

The exact empty-watch message is:

```txt
watch() requires at least one key.
```

## **15.2 Delegated WATCH failure**

A Redis, client, routing, connection, encoding, policy, or lease-acquisition failure can reject the stored `WATCH` Promise.

`watch()` itself:

* Has already returned the Proxy.
* Leaves local state as `'watching'`.
* Leaves the locally watched keys recorded.
* Does not set `_failed`.
* Does not set `_lastError`.
* Does not wrap the error as `TX_WATCH_FAILED`.

The rejection is observable through:

```js
await tx.watchNow(...);
await tx.unwatchNow();
await tx.exec();       // Non-empty or watched execution path
await tx.discard();
```

The exact delegated error class and code depend on the failing layer.

## **15.3 Delegated UNWATCH failure**

A rejected `UNWATCH` Promise leaves:

```txt
state          "building"
watched keys   []
control entry  rejected and retained
```

The implementation does not restore the local watched-key list when `UNWATCH` fails.

There is no target-created `TX_UNWATCH_FAILED` code.

## **15.4 Historical rejection behavior**

Because stored controls are retained, one rejected control can cause every later `Promise.all()` control barrier to reject until the ledger is cleared.

```txt
WATCH rejected
    │
    ├─ first watchNow() rejects
    ├─ later unwatchNow() rejects
    └─ later exec() can reject before MULTI
```

## **15.5 Control-phase failure during `exec()`**

`exec()` sets state to `'executing'` and emits its start event before awaiting controls. The control wait occurs before the main execution `try`/`catch`/`finally`.

If the control barrier rejects at that point:

* `MULTI` is not sent by that path.
* The rejection passes through without `TX_EXEC_FAILED` wrapping.
* State remains `'executing'`.
* `_failed` is not set.
* `_lastError` is not set.
* `transaction:exec:error` is not emitted by that path.
* The main execution `finally` does not release the lease.

This makes explicit cleanup essential:

```js
const tx = redis.multi();

try {
  await tx.watchNow(key);
  // Build and execute transaction.
} finally {
  await tx.dispose();
}
```

The target’s disposal path can attempt best-effort `UNWATCH` when locally watched keys remain and then release the transaction lease. 

---

# **16. No WATCH-Specific Transaction Events**

The target does not emit events named:

```txt
transaction:watch
transaction:watch:success
transaction:watch:error
transaction:unwatch
transaction:unwatch:error
```

A control operation may indirectly cause lease events because it can acquire or release a transaction-role resource, and the delegated client can have its own command events. Those are separate from a `TransactionChain` WATCH-specific event contract.

The chain’s transaction event list begins with queueing, execution, discard, and lease lifecycle events—not explicit WATCH/UNWATCH events.

---

# **17. Interaction with `exec()`**

For an execution path that proceeds to Redis transaction commands, ordering is:

```txt
stored WATCH / UNWATCH controls
              │
              ▼
        await Promise.all
              │
              ▼
            MULTI
              │
              ▼
      queued command 1 ... N
              │
              ▼
             EXEC
```

This guarantees that controls already present in the ledger snapshot settle before `MULTI` is sent.

It does not guarantee that:

* A `watch()` added concurrently after execution starts is included.
* An earlier application read occurred after `WATCH`.
* An empty fast-path execution waits for a preceding `unwatch()`.
* A failed control operation is wrapped as an execution failure.

Use `watchNow()` before a read-dependent decision and complete all control mutation before invoking `exec()`.

---

# **18. Interaction with `discard()`**

`discard()`:

1. Marks the chain discarded and clears the local command pipeline.
2. Waits for all stored control Promises.
3. Sends `UNWATCH` when locally watched keys remain.
4. Clears the local watched-key list.
5. Releases or destroys the lease.

If a stored control or the cleanup `UNWATCH` rejects, `discard()`:

* Marks the lease dirty.
* Wraps the failure as `TX_DISCARD_FAILED`.
* Attaches the original error as `cause`.
* Releases the lease through its error cleanup path. 

`discard()` does not send Redis `DISCARD` in the current implementation because ordinary transaction commands have not entered `MULTI` before `exec()`.

---

# **19. Interaction with `dispose()`**

`dispose()` performs best-effort cleanup.

When all of these are true:

```txt
transaction has not executed
transaction has not been discarded
local watched-key list is non-empty
```

it attempts:

```txt
UNWATCH
```

using the retained route key or first locally watched key.

It then releases the optional lease. A failed disposal-time `UNWATCH` is swallowed after marking the lease dirty. 

Important limitations:

* `dispose()` does not first wait for the historical control ledger.
* It relies on the current local watched-key list.
* If `unwatch()` already cleared that list, disposal does not issue another `UNWATCH`.
* `dispose()` does not change transaction state to `'discarded'`.
* A successful earlier `EXEC` normally makes an extra `UNWATCH` unnecessary because Redis clears watched keys during `EXEC`. ([Redis][1])

---

# **20. Interaction with `reset()` and `clone()`**

## **20.1 `reset()`**

`reset()` clears local:

```txt
watched keys
control Promises
state flags
route key
```

It does **not** itself:

* Await pending WATCH or UNWATCH operations.
* Send `UNWATCH`.
* Release an existing transaction-role lease.

Do not use `reset()` as a substitute for awaited cleanup of a live watched transaction. Dispose the current lifecycle before reusing or abandoning the chain.

## **20.2 `clone()`**

`clone()` copies the watched-key values and sets the clone’s local state to `'watching'` when that copied array is non-empty.

It does not:

* Replay `WATCH`.
* Copy the original control Promises.
* Copy the original active lease.
* Prove that any Redis connection associated with the clone is watching those keys.

A cloned `'watching'` state is therefore local metadata, not server acknowledgement.

---

# **21. Choosing the Correct Control API**

| Requirement                                                         | Use            | Reason                                                       |
| ------------------------------------------------------------------- | -------------- | ------------------------------------------------------------ |
| Queue commands and let `exec()` enforce WATCH-before-MULTI ordering | `watch()`      | Non-empty execution waits for stored controls before `MULTI` |
| Read a value only after WATCH was acknowledged                      | `watchNow()`   | Provides an explicit acknowledgement barrier                 |
| Start clearing watched keys without waiting                         | `unwatch()`    | Returns the Proxy immediately                                |
| Confirm all current controls have settled                           | `unwatchNow()` | Waits every stored control Promise                           |
| Abandon queued commands and watched state together                  | `discard()`    | Clears pipeline and handles watched cleanup                  |
| Clean up an abandoned or failed chain                               | `dispose()`    | Best-effort UNWATCH plus lease release                       |

For optimistic read-modify-write workflows, `watchNow()` is normally the correct starting point.

---

# **22. Example: Optimistic Counter Update**

This example requires a reachable Redis server. It uses repository-relative imports because package-entrypoint reachability is not part of the current documentation baseline.

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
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
  // Establish the optimistic condition before reading.
  await tx.watchNow(key);

  const rawValue = await redis.sendCommand(['GET', key]);
  const textValue = Buffer.isBuffer(rawValue)
    ? rawValue.toString('utf8')
    : rawValue;

  const current = textValue == null ? 0 : Number(textValue);
  const next = current + 1;

  tx.set(key, String(next));

  const results = await tx.exec();

  if (results === null) {
    console.log('Conflict detected; the transaction was not committed.');
  } else {
    console.log('Committed EXEC result:', results);
  }
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

## **22.1 Command sequence**

```txt
WATCH counter:{orders}
GET counter:{orders}
MULTI
SET counter:{orders} <next-value>
EXEC
```

The `GET` is sent through the client directly. It is not part of the queued transaction.

## **22.2 Return shape**

`exec()` returns:

```txt
array   transaction executed
null    watched-key conflict
```

The individual array elements and Buffer/string representation remain controlled by Redis and the delegated parser path.

## **22.3 Limitations**

* The operation is not automatically retried.
* The callback computation must be safe to repeat if the application retries.
* Another client can modify the key while this code runs.
* A null result is a normal optimistic conflict, not a thrown `TransactionChainError`.
* The application should not treat WATCH as a distributed mutex.

Redis describes this exact pattern as optimistic check-and-set behavior. ([Redis][1])

---

# **23. Example: Watch Several Same-Slot Keys**

```js
const tx = redis.multi();

const balanceKey = 'account:{42}:balance';
const versionKey = 'account:{42}:version';

try {
  await tx.watchNow([
    balanceKey,
    versionKey,
  ]);

  const [rawBalance, rawVersion] = await redis.pipeline([
    ['GET', balanceKey],
    ['GET', versionKey],
  ]);

  const balance = Number(
    Buffer.isBuffer(rawBalance)
      ? rawBalance.toString('utf8')
      : rawBalance ?? 0,
  );

  const version = Number(
    Buffer.isBuffer(rawVersion)
      ? rawVersion.toString('utf8')
      : rawVersion ?? 0,
  );

  tx
    .set(balanceKey, String(balance + 100))
    .set(versionKey, String(version + 1));

  const results = await tx.exec();

  if (results === null) {
    console.log('One of the watched keys changed.');
  } else {
    console.log(results);
  }
} finally {
  await tx.dispose();
}
```

Both keys use the `{42}` hash tag, so local Redis Cluster slot validation can treat them as one slot.

The pipeline used for the reads is not part of `MULTI`/`EXEC`; it simply obtains the values used to build the conditional transaction.

---

# **24. Example: Explicitly Abandon an Optimistic Update**

```js
const tx = redis.multi();
const key = 'account:{42}:status';

try {
  await tx.watchNow(key);

  const current = await redis.sendCommand(['GET', key]);

  const status = Buffer.isBuffer(current)
    ? current.toString('utf8')
    : current;

  if (status === 'closed') {
    await tx.unwatchNow();
    console.log('No transaction required.');
  } else {
    tx.set(key, 'closed');

    const results = await tx.exec();

    if (results === null) {
      console.log('Status changed concurrently.');
    }
  }
} finally {
  await tx.dispose();
}
```

`unwatchNow()` confirms that all stored controls settled, but it does not mark the transaction executed or discarded. The chain remains locally reusable in the `'building'` state, subject to the retained route and execution target.

For an entirely separate operation—especially one routed to a different Redis Cluster slot—a new transaction chain is the clearer lifecycle boundary.

---

# **25. Example: Non-Awaited WATCH Before Direct Execution**

When no application read depends on the WATCH acknowledgement, `watch()` can preserve fluent construction:

```js
const tx = redis.multi();

try {
  tx
    .watch('account:{42}:status')
    .set('account:{42}:status', 'ready');

  const results = await tx.exec();

  if (results === null) {
    console.log('The watched key changed before EXEC.');
  }
} finally {
  await tx.dispose();
}
```

The non-empty execution path waits for the stored `WATCH` control Promise before sending `MULTI`.

This pattern is not a substitute for `watchNow()` when application code must read or make a decision only after the watch is acknowledged.

---

# **26. Client-Level `withTransaction()` Integration**

The current `RawNodeRedis.withTransaction()` integration accepts a `watch` array in its options. For every attempt, it creates a new `TransactionChain` and calls:

```js
await tx.watchNow(...options.watch);
```

before invoking the application handler. 

Example:

```js
const result = await redis.withTransaction(
  {
    watch: ['account:{42}:version'],
    retries: 2,
  },
  async ({ redis, tx, attempt }) => {
    const rawVersion = await redis.sendCommand([
      'GET',
      'account:{42}:version',
    ]);

    const version = Number(
      Buffer.isBuffer(rawVersion)
        ? rawVersion.toString('utf8')
        : rawVersion ?? 0,
    );

    tx.set(
      'account:{42}:version',
      String(version + 1),
    );

    console.log('Attempt:', attempt);
  },
);
```

The client-level coordinator can repeat attempts when its final result remains `null`, but application idempotency and retry safety remain the caller’s responsibility.

---

# **27. Operational Caveats**

| Caveat                                             | Current behavior                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| `watch()` is not acknowledgement                   | State becomes `watching` before Redis replies                            |
| `unwatch()` is not acknowledgement                 | State becomes `building` and local keys are cleared before Redis replies |
| Control Promises persist                           | Settled and rejected entries remain until local reset                    |
| One rejected control affects later barriers        | Future `watchNow()`, `unwatchNow()`, `exec()`, or `discard()` can reject |
| No WATCH-specific event                            | The target defines no `transaction:watch:*` events                       |
| Local same-slot validation is later                | `watch()` can initiate I/O before `exec()` validates all keys            |
| Route key is sticky                                | `unwatch()` does not clear `_routeKey`                                   |
| Pipeline survives `unwatch()`                      | Queued commands can still execute                                        |
| Clone does not replay WATCH                        | A clone’s local `watching` state is not server state                     |
| Reset does not send UNWATCH                        | It only clears local bookkeeping                                         |
| Fallback isolation is not exclusive                | Using the original client does not reserve a dedicated connection        |
| Concurrent control mutation is unsafe              | Controls added after an execution snapshot may not be awaited            |
| Control failure can occur before execution cleanup | Retain `dispose()` in `finally`                                          |
| WATCH is not a mutex                               | Concurrent writers remain allowed                                        |
| Null EXEC is not an exception                      | It represents an optimistic conflict                                     |

---

# **28. WATCH/UNWATCH Invariants**

1. `WATCH` and `UNWATCH` are not appended to the ordinary local pipeline by their dedicated APIs.
2. `watch()` requires at least one non-null, non-undefined key.
3. `watch()` returns the Proxy before Redis acknowledgement.
4. `watchNow()` waits all currently stored controls.
5. `unwatch()` always initiates `UNWATCH`.
6. `unwatch()` clears local watched keys before acknowledgement.
7. `unwatch()` does not clear queued transaction commands.
8. `unwatchNow()` resolves to the Proxy, not Redis’s `OK` reply.
9. Control Promises are retained rather than removed after settlement.
10. A rejected historical control remains visible to later barriers.
11. An execution path that sends `MULTI` waits its existing control snapshot first.
12. The empty `exec()` fast path is not a general control barrier.
13. The first watched key can establish the persistent route key.
14. Immediate controls can acquire and retain a transaction-role lease.
15. Local state does not by itself prove Redis-side watched state.
16. `EXEC === null` is the normal optimistic-conflict signal.
17. Successful or aborted Redis `EXEC` clears watched keys externally.
18. Explicit cleanup remains necessary for abandoned and failed chains.

Reply: “Begin Chapter 5” to continue.

[1]: https://redis.io/docs/latest/develop/using-commands/transactions/ "Transactions | Docs"
[2]: https://redis.io/docs/latest/commands/watch/ "WATCH | Docs"
[3]: https://redis.io/docs/latest/commands/unwatch/ "UNWATCH | Docs"
