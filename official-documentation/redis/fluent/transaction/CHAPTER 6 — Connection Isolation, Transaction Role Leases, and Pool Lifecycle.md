# **RawNode Redis — `TransactionChain` Documentation**

## **CHAPTER 6 — Connection Isolation, Transaction Role Leases, and Pool Lifecycle**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/fluent/transaction.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/config/options.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/skins/cluster/index.js`, `src/redis/utils/crc16.js`
> Source status: Current source verified for this chapter. 

`TransactionChain` can request an isolated **transaction-role lease** so its immediate controls and transaction commands use one cached execution client. The lease is acquired lazily, retained for the transaction lifecycle, and released or marked for destruction during execution, discard, or disposal.

The target does not construct sockets or connection pools itself. It calls an optional `client.acquireRole()` integration point, accepts the returned lease, and delegates resource creation, validation, waiting, reuse, destruction, and pool shutdown to the supplied client and pool implementation.

---

# **1. Responsibility Boundary**

| Responsibility                                                                           | Owner                                              |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Decide whether to request isolation                                                      | `TransactionChain`                                 |
| Choose the role name                                                                     | `TransactionChain` always requests `'transaction'` |
| Supply acquisition timeout and route key                                                 | `TransactionChain`                                 |
| Cache the lease and execution client                                                     | `TransactionChain`                                 |
| Route `WATCH`, `UNWATCH`, `MULTI`, queued commands, and `EXEC` through the cached target | `TransactionChain`                                 |
| Mark a transaction lease dirty after relevant failures                                   | `TransactionChain`                                 |
| Release or request destruction of the lease                                              | `TransactionChain`                                 |
| Create a pool                                                                            | Supplied client                                    |
| Create or connect a pooled resource                                                      | Supplied client and pool                           |
| Validate idle resources                                                                  | Pool                                               |
| Queue pool waiters                                                                       | Pool                                               |
| Close sockets or pooled clients                                                          | Pool resource destroyer                            |
| Select a Redis Cluster node                                                              | Cluster client                                     |
| Implement Redis transaction semantics                                                    | Redis server                                       |

`TransactionChain` imports neither `ConnectionPool` nor `ConnectionLease`. Its lease support is capability-based: it tests the supplied client and then uses the object returned by `acquireRole()`.

---

# **2. Exact Isolation Decision**

The chain requests role isolation only when all three conditions are satisfied:

```txt
transaction option isolate is true
client.acquireRole is a function
client.options.roles.enabled is not exactly false
```

The effective decision is equivalent to:

```js
const shouldIsolate =
  tx.options.isolate &&
  typeof tx.client?.acquireRole === 'function' &&
  tx.client.options?.roles?.enabled !== false;
```

| Condition                                                                  | Result                            |
| -------------------------------------------------------------------------- | --------------------------------- |
| `isolate: false`                                                           | Uses the original supplied client |
| Client has no `acquireRole()`                                              | Uses the original supplied client |
| `client.options.roles.enabled === false`                                   | Uses the original supplied client |
| `isolate: true`, `acquireRole()` exists, roles are not explicitly disabled | Requests a transaction-role lease |
| `client.options.roles` is absent                                           | Does not disable isolation        |
| `client.options.roles.enabled` is `undefined`                              | Does not disable isolation        |

> **`isolate: true` is a request, not a guarantee**
>
> The transaction option defaults to `true`, but a lease is not used when the client lacks the required capability or explicitly disables roles.

## **2.1 Options involved**

| Transaction option    |                 Normalized default | Role in isolation                                                  |
| --------------------- | ---------------------------------: | ------------------------------------------------------------------ |
| `isolate`             |      `true` unless exactly `false` | Enables or disables the lease request                              |
| `acquireTimeoutMs`    | `5_000` unless finite and positive | Passed to `acquireRole()` as `timeoutMs`                           |
| `destroyLeaseOnError` |      `true` unless exactly `false` | Controls destructive release after `exec()` or `discard()` failure |

`TransactionChain` does not normalize or create the client’s `roles` configuration. That configuration belongs to the supplied client.

---

# **3. Isolation Is Lazy**

Constructing a transaction does not acquire a lease:

```js
const tx = redis.multi({
  isolate: true,
});
```

At construction time:

```txt
lease             null
lease Promise     null
execution client  null
socket creation   none by TransactionChain
pool acquisition  none
```

Capturing ordinary commands also remains local:

```js
tx
  .set('account:{42}:status', 'ready')
  .incr('account:{42}:version');
```

No lease is requested until a command reaches the internal send path.

## **3.1 Operations that can trigger acquisition**

| Operation                        |      Can acquire the lease? | Reason                                                         |
| -------------------------------- | --------------------------: | -------------------------------------------------------------- |
| Constructor                      |                          No | Local initialization only                                      |
| Dynamic or typed command capture |                          No | Appends to `pipeline`                                          |
| `key()` / `keys()`               |                          No | Adds local hints                                               |
| `preview()` / `commands()`       |                          No | Local inspection                                               |
| `watch()` / `watchNow()`         |                         Yes | `WATCH` is sent immediately                                    |
| `unwatch()` / `unwatchNow()`     |                         Yes | `UNWATCH` is sent immediately, even with no local watched keys |
| Non-empty `exec()`               |                         Yes | The first transaction-phase send needs an execution target     |
| Watched-only `exec()`            |                         Yes | Sends `MULTI` and `EXEC`                                       |
| Empty fast-path `exec()`         |          No new acquisition | Returns `[]` before the send path                              |
| `discard()` with watched keys    | Yes, if no lease exists yet | Sends `UNWATCH`                                                |
| `dispose()` with watched keys    | Yes, if no lease exists yet | Attempts best-effort `UNWATCH`                                 |

A lease acquired by `watch()` can therefore remain active throughout the application’s read-and-compute phase before `exec()`.

---

# **4. Lease Lifecycle Mental Model**

```txt
Transaction constructed
        │
        ▼
     no lease
        │
        │ first immediate control or transaction send
        ▼
  acquisition pending
   (_leasePromise)
        │
        ├── acquisition failure ──► rejection
        │
        ▼
   lease accepted
  (_lease + cached
 execution client)
        │
        ├── WATCH
        ├── UNWATCH
        ├── MULTI
        ├── queued commands
        └── EXEC
        │
        ▼
 lifecycle boundary
        │
        ├── clean release ───────► pool waiter or idle pool
        ├── dirty release ───────► resource destruction requested
        └── release failure ─────► lease error event; not rethrown
```

The conceptual states above are internal lease phases. They are not additional values returned by `tx.state()`.

---

# **5. Exact Acquisition Request**

When isolation is active, the chain calls:

```js
client.acquireRole('transaction', {
  timeoutMs: tx.options.acquireTimeoutMs,
  routeKey,
});
```

| Argument    | Value                                                           |
| ----------- | --------------------------------------------------------------- |
| Role        | Always `'transaction'`                                          |
| `timeoutMs` | Normalized `acquireTimeoutMs`                                   |
| `routeKey`  | The route key selected for the immediate control or transaction |

The target does not pass:

```txt
exec() AbortSignal
transaction timeoutMs
pool size
idle timeout
max waiters
destroy-on-error policy
```

Pool configuration must therefore come from the client configuration, not from the transaction’s constructor options.

## **5.1 Shared acquisition Promise**

The first isolated send creates and stores one acquisition Promise:

```txt
_send(MULTI) ─────┐
_send(command 1) ─┼──► same _leasePromise
_send(command 2) ─┤
_send(EXEC) ──────┘
```

While acquisition is pending, all sends from that chain await the same Promise. The target does not request one lease per command.

After acquisition completes, the resolved execution client is cached. Subsequent sends return that cached target without reacquiring a lease.

## **5.2 Accepted lease resource**

The execution client is resolved in this order:

```js
lease.client || lease.resource
```

At least one must be truthy.

The current `ConnectionLease` exposes both:

```js
lease.client === lease.resource
```

The target stores:

```txt
_lease             returned lease
_executionClient   lease.client or lease.resource
_leasePromise      acquisition Promise
```

These fields are internal and unstable.

---

# **6. Effective Lease Contract**

`TransactionChain` does not import a formal lease interface, but its executable behavior requires this effective shape:

```js
{
  id,                 // Used for events; may be undefined
  role,               // Used for events; defaults to "transaction"
  client,             // Preferred execution resource
  resource,           // Fallback execution resource
  markDirty?(),       // Called when destruction is requested
  release(options),   // Expected during cleanup
}
```

| Lease member              |    Required by target behavior | Use                                                       |
| ------------------------- | -----------------------------: | --------------------------------------------------------- |
| `client` or `resource`    |                   At least one | Becomes the execution target                              |
| `release()`               |           Effectively required | Releases or destroys the resource                         |
| `markDirty()`             |                       Optional | Called before destructive release when available          |
| `id`                      |                       Optional | Included in lease events                                  |
| `role`                    |                       Optional | Included in acquisition event                             |
| `[Symbol.asyncDispose]()` | Not used by `TransactionChain` | Available on the current `ConnectionLease` implementation |

> **Limited validity check**
>
> The target checks only whether `lease.client || lease.resource` is truthy. It does not verify at acquisition time that the selected object implements `sendCommand()` or `sendCommandToKey()`.

---

# **7. Acquisition Errors**

## **7.1 Invalid lease**

If neither `lease.client` nor `lease.resource` exists, the target creates:

```txt
Transaction connection pool returned an invalid lease.
```

with code:

```txt
TX_LEASE_INVALID
```

That error is thrown inside the acquisition Promise chain and then caught by the chain’s acquisition wrapper. The externally observed transaction error is therefore normally:

```txt
TX_LEASE_ACQUIRE_FAILED
```

with the `TX_LEASE_INVALID` error retained as `cause`.

Conceptual shape:

```js
{
  name: 'TransactionChainError',
  code: 'TX_LEASE_ACQUIRE_FAILED',
  message: 'Transaction connection pool returned an invalid lease.',
  cause: {
    code: 'TX_LEASE_INVALID',
  },
}
```

## **7.2 General acquisition failure**

A rejected `acquireRole()` Promise is wrapped as:

```txt
TX_LEASE_ACQUIRE_FAILED
```

The message is taken from the underlying error when available, and the underlying error is retained in `cause`.

```txt
pool error
   │
   ▼
TX_LEASE_ACQUIRE_FAILED
   └── cause: pool error
```

## **7.3 State depends on acquisition timing**

| Acquisition occurs during       | Failure exposure                                                               |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `watchNow()`                    | The control Promise rejects; local state normally remains `'watching'`         |
| Non-awaited `watch()`           | `watch()` has already returned; a later control barrier observes the rejection |
| Main `exec()` transaction phase | Main execution catch sets state to `'failed'` and marks the lease dirty        |
| `discard()` cleanup `UNWATCH`   | Wrapped as `TX_DISCARD_FAILED`                                                 |
| `dispose()` cleanup `UNWATCH`   | Swallowed by `dispose()` after marking the lease dirty                         |

Acquisition failure during the stored-control barrier is outside the main `exec()` catch and lease-release `finally`, as documented in Chapters 4 and 5.

---

# **8. Cached Execution Target and Command Affinity**

After a valid lease is acquired, every send from the chain uses the cached execution client.

The send path is:

```js
if (
  routeKey !== undefined &&
  typeof target.sendCommandToKey === 'function'
) {
  return target.sendCommandToKey(routeKey, args, {
    dedicated: false,
    role: 'transaction',
  });
}

return target.sendCommand(args, {
  dedicated: false,
  role: 'transaction',
});
```

## **8.1 Command routing table**

| Target capability                                    | Delegated call                              |
| ---------------------------------------------------- | ------------------------------------------- |
| Route key exists and target has `sendCommandToKey()` | `sendCommandToKey(routeKey, args, options)` |
| No route key, or no `sendCommandToKey()`             | `sendCommand(args, options)`                |

The delegated options are always:

```js
{
  dedicated: false,
  role: 'transaction',
}
```

## **8.2 Meaning of `dedicated: false`**

`TransactionChain` has already selected its execution target. It therefore asks the target not to acquire another dedicated role resource for each transaction command.

With the current `RawNodeRedis.sendCommand()` implementation, `dedicated: false` suppresses the client’s automatic blocking-role acquisition branch. This keeps a command classified as blocking from being moved away from the transaction’s selected execution client. 

## **8.3 What affinity is established**

When a valid current `ConnectionLease` is used:

* One pool resource is active for the lease.
* The pool does not offer that resource to another waiter while it remains active.
* The chain caches the resource.
* Immediate controls and transaction commands use that cached resource.
* The resource can be returned to the pool and reused by a later transaction.

When isolation falls back to the original client:

* The same client object is used.
* No transaction-specific pool lease is held.
* `TransactionChain` does not prove that other application commands cannot interleave on that client’s connection.

---

# **9. What Isolation Does—and Does Not—Mean**

| Isolation provides in the current role-pool integration               | Isolation does not provide                            |
| --------------------------------------------------------------------- | ----------------------------------------------------- |
| An active pool resource reserved for one lease                        | A Redis server-side lock                              |
| A cached client for transaction controls and commands                 | SQL-style rollback                                    |
| Separation from the original client’s main command resource           | Exactly-once execution                                |
| Reuse of one leased resource across all chain sends                   | A new TCP connection for every transaction            |
| Pool-managed return or destruction                                    | Permanent ownership of the resource                   |
| Master-node selection in current Cluster integration                  | Protection from every topology or connection failure  |
| Reduced risk of unrelated command interleaving on the leased resource | Permission to use keys from different Cluster slots   |
| A cleanup boundary through release or destroy                         | Automatic cancellation of already admitted Redis work |

> **Pool isolation is not Redis locking**
>
> Other Redis clients can continue reading and writing the same keys. `WATCH` remains optimistic conflict detection, and Redis controls whether `EXEC` commits or returns `null`.

---

# **10. Current `RawNodeRedis` Role-Pool Integration**

The current standalone client creates role pools lazily through its internal role-pool map.

For the transaction role, the client’s base pool configuration is:

```js
{
  min: 0,
  max: 8,
  acquireTimeoutMs: 5_000,
  idleTimeoutMs: 30_000,
}
```

`ConnectionPool` supplies the default:

```js
maxWaiters: 2_048
```

Client-level `roles.transaction` configuration is merged over those defaults. An internal per-acquisition `pool` override can then override the pool construction values, but `TransactionChain` itself does not pass such an override.

## **10.1 Lazy pool creation**

```txt
RawNodeRedis constructed
       │
       └── no transaction pool yet
               │
               ▼
first acquireRole("transaction")
               │
               ▼
create and cache transaction ConnectionPool
```

The pool is retained in the client’s role-pool map and can serve multiple transactions over time.

## **10.2 Resource factory**

When a new transaction resource is needed, the current client:

1. Calls `duplicate()`.
2. Disables nested role pools on the duplicate.
3. Disables the publisher connection.
4. Uses `autoConnect: false`.
5. Uses `lazyConnect: true`.
6. Connects the duplicate with `connectAsync()`.
7. Returns the connected duplicate as the pool resource.

The duplicate’s name is derived from the original client name when one is configured:

```txt
<original-name>:transaction
```

The current pool resource is therefore a connected `RawNodeRedis` client, not a raw socket object. That client owns its own main Redis connection. 

## **10.3 Pool reuse**

After a clean transaction release, the duplicate can be:

* Handed directly to an existing waiter.
* Placed in the idle list.
* Reused by a future transaction.
* Destroyed later by the idle sweeper.
* Destroyed immediately if validation fails or the pool is closed.

A role lease is dedicated while active, but the underlying connection resource is reusable across sequential transactions.

---

# **11. Profile Integration**

The target does not select a RawNode Redis profile. The client configuration determines whether its role capability is enabled.

The current option normalizer selects `compat` when no profile is specified.  

| Client configuration                 |                      `roles.enabled` | Default `TransactionChain` result            |
| ------------------------------------ | -----------------------------------: | -------------------------------------------- |
| Default `RawNodeRedis` configuration | `false` through the `compat` profile | Falls back to the original client            |
| `profile: 'compat'`                  |                              `false` | Falls back to the original client            |
| `profile: 'enterprise'`              |                               `true` | Requests a transaction-role lease            |
| Explicit `roles: { enabled: true }`  |                               `true` | Requests a lease when `acquireRole()` exists |
| Explicit `roles: { enabled: false }` |                              `false` | Falls back                                   |
| Transaction option `isolate: false`  |                           Irrelevant | Falls back even when roles are enabled       |

## **11.1 Enterprise transaction-pool defaults**

The current `enterprise` profile configures:

```js
roles: {
  enabled: true,
  transaction: {
    min: 0,
    max: 8,
    acquireTimeoutMs: 5_000,
    idleTimeoutMs: 30_000,
    maxWaiters: 2_048,
  },
}
```



Because `min` is `0`:

* No transaction connection is prewarmed by that pool configuration.
* The first isolated transaction can incur resource creation and connection setup.
* Idle resources can later be swept back down to zero.

## **11.2 Transaction and client timeouts are distinct**

These settings do not have identical scopes:

| Setting                              | Scope                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `tx.options.acquireTimeoutMs`        | Passed as `timeoutMs` to role acquisition                                                   |
| `roles.transaction.acquireTimeoutMs` | Pool default for a queued waiter when no per-acquisition timeout is supplied                |
| `roles.transaction.connectTimeoutMs` | Used by the current pool factory when connecting a newly created duplicate, when configured |
| Client `connectTimeout`              | Fallback connect timeout for newly created duplicate resources                              |
| `tx.exec({ timeoutMs })`             | Local race over the transaction’s reply collection                                          |
| Client command timeout               | Per-command behavior in the delegated client                                                |

---

# **12. Current `ConnectionPool` Acquisition Lifecycle**

The current pool follows this acquisition order: 

```txt
acquire()
   │
   ├─ pool closed? ─────────────► REDIS_POOL_CLOSED
   ├─ signal already aborted? ──► REDIS_POOL_ABORTED
   │
   ├─ idle resource available?
   │      ├─ valid ─────────────► lease it
   │      └─ invalid ───────────► destroy it, continue
   │
   ├─ pool size below max?
   │      └─ create resource ───► lease it
   │
   ├─ waiter limit reached?
   │      └─ REDIS_POOL_WAITERS_EXCEEDED
   │
   └─ enqueue FIFO waiter
          ├─ released resource ─► lease it
          ├─ timeout ───────────► REDIS_POOL_ACQUIRE_TIMEOUT
          ├─ abort ─────────────► REDIS_POOL_ABORTED
          └─ pool close ────────► REDIS_POOL_CLOSED
```

## **12.1 Idle-resource validation**

The default validator accepts a resource when either is true:

```js
resource.isReady?.() === true
resource.ready === true
```

Invalid idle resources are destroyed before acquisition continues.

## **12.2 Capacity accounting**

Pool `size` includes:

```txt
idle resources
active resources
resources currently being created
```

A resource is added to the active set when a `ConnectionLease` is created.

## **12.3 Waiter behavior**

Waiters are:

* Added to the end of the waiter array.
* Removed from the front.
* Served in FIFO order.
* Bounded by `maxWaiters`.
* Optionally governed by a waiter timeout.
* Optionally governed by an `AbortSignal`.

## **12.4 Acquisition-timeout scope**

> **Current pool timeout scope**
>
> `TransactionChain.acquireTimeoutMs` is passed to the pool as `options.timeoutMs`. In the current `ConnectionPool.acquire()` implementation, that timeout is installed only after the pool has reached capacity and the request becomes a waiter.
>
> It does not wrap the direct `_create()` path used while `size < max`. New-resource connection time is instead governed by the pool factory’s client connection timeout.

## **12.5 AbortSignal scope**

`TransactionChain` does not pass `exec({ signal })` to `acquireRole()`.

The acquisition request contains only:

```js
{
  timeoutMs,
  routeKey,
}
```

Therefore, the current pool does not receive the transaction’s signal for this acquisition. A transaction-level abort can reject the local execution race without proving that an underlying in-progress role acquisition was canceled.

---

# **13. Current `ConnectionLease` Lifecycle**

The current `ConnectionLease` exposes: 

| Member                    | Initial value or behavior              | Purpose                          |
| ------------------------- | -------------------------------------- | -------------------------------- |
| `id`                      | Incrementing numeric ID                | Lease correlation                |
| `pool`                    | Originating `ConnectionPool`           | Release destination              |
| `resource`                | Pooled resource                        | Underlying client                |
| `client`                  | Getter returning `resource`            | Client-oriented alias            |
| `role`                    | Supplied role or pool name             | Role metadata                    |
| `acquiredAt`              | `Date.now()`                           | Acquisition timestamp            |
| `releasedAt`              | `0`, then release timestamp            | Release metadata                 |
| `released`                | `false`, then `true`                   | Idempotence flag                 |
| `dirty`                   | `false`                                | Forces destruction on release    |
| `markDirty()`             | Sets `dirty = true`, returns the lease | Marks resource unsafe for reuse  |
| `release(options)`        | Async                                  | Returns or destroys the resource |
| `[Symbol.asyncDispose]()` | Async                                  | Calls `release()`                |

## **13.1 Release idempotence**

The current lease performs:

```js
if (this.released) return;
```

The first release:

1. Sets `released = true`.
2. Records `releasedAt`.
3. Calls the pool’s `release()`.

Subsequent calls return without contacting the pool again.

## **13.2 Dirty release**

The lease requests pool destruction when either is true:

```txt
release({ destroy: true })
lease.dirty === true
```

Equivalent current behavior:

```js
pool.release(resource, {
  destroy: options.destroy === true || lease.dirty,
});
```

## **13.3 Release-failure implication**

The lease sets `released = true` before awaiting `pool.release()`.

If pool release rejects:

* The lease remains marked released.
* Calling `lease.release()` again does not retry.
* `TransactionChain` has already cleared its own lease references.
* The target reports the failure only through its optional lease-error event path.

---

# **14. Current Pool Release Lifecycle**

When a pool resource is released:

```txt
active resource
      │
      ▼
remove from active set
      │
      ├─ pool closed? ───────────────► destroy
      ├─ destroy requested? ─────────► destroy
      ├─ validator fails? ───────────► destroy
      │
      ├─ waiter exists? ─────────────► hand resource directly to waiter
      │
      └─ no waiter ──────────────────► store as idle
```

After destroying a released resource, the pool attempts to serve waiters by creating replacement resources while capacity allows.

## **14.1 Idle sweeping**

When `idleTimeoutMs > 0`, the pool creates an unreferenced interval with a period of:

```js
Math.min(idleTimeoutMs, 10_000)
```

The sweep:

* Finds idle resources older than the cutoff.
* Preserves enough resources to satisfy `min`.
* Destroys excess expired resources.
* Warms the pool back to `min` if needed.

## **14.2 Pool shutdown**

Closing the pool:

1. Marks it closed.
2. Clears its sweep timer.
3. Rejects every waiter with `REDIS_POOL_CLOSED`.
4. Collects idle and active resources.
5. Clears pool tracking collections.
6. Destroys the collected resources with bounded close concurrency.

The transaction chain does not close the pool. The owning client controls pool shutdown.

---

# **15. Cluster Transaction-Role Acquisition**

The current `RedisCluster.acquireRole()` routes a transaction lease to a master selected from the transaction’s route key. 

```txt
TransactionChain
      │
      │ acquireRole("transaction", { routeKey })
      ▼
RedisCluster
      │
      ├─ ensure topology is ready
      ├─ calculate slot from routeKey
      ├─ select master for that slot
      ├─ get the master node's RawNodeRedis client
      └─ call nodeClient.acquireRole("transaction", options)
             │
             ▼
       node transaction pool
             │
             ▼
      ConnectionLease
```

## **15.1 Master selection**

Cluster role acquisition explicitly selects with:

```txt
readOnly: false
readPolicy: master
```

A transaction-role lease is therefore requested from a master node, not from a read replica.

## **15.2 When no route key exists**

If `routeKey` is `undefined`, the current Cluster selector receives an undefined slot and chooses among known masters through its round-robin branch.

For deterministic key-affine transaction placement, the chain should have a route key derived from a watched key, explicit hint, or discovered command key.

## **15.3 After acquisition**

The returned lease resource is a node-level client resource. `TransactionChain` then sends its controls and transaction sequence directly through that cached resource.

The target does not itself:

* Refresh Cluster topology.
* Process `MOVED`.
* Process `ASK`.
* Migrate an active transaction to another node.
* Reacquire on failover.

Those behaviors belong to adjacent Cluster and client layers, and a transaction already tied to one Redis connection cannot be assumed to survive a topology change.

---

# **16. Fallback Mode**

When isolation is disabled or unavailable, `_getExecutionClient()` returns:

```js
this.client
```

No lease is created, cached, or released.

## **16.1 Fallback consequences**

| Behavior                                         | Fallback result                       |
| ------------------------------------------------ | ------------------------------------- |
| Transaction role pool used                       | No                                    |
| Extra pooled client required                     | No                                    |
| Lease events emitted                             | No                                    |
| Lease acquisition latency                        | None                                  |
| Transaction-specific active resource reservation | Not established                       |
| Commands still receive `role: 'transaction'`     | Yes                                   |
| Commands still receive `dedicated: false`        | Yes                                   |
| Cluster route-key send path can still be used    | Yes, when supplied client supports it |
| Protection from unrelated command interleaving   | Not established by `TransactionChain` |

Fallback mode can still execute Redis transactions, but it does not establish a transaction-exclusive pool resource.

---

# **17. Lease Retention Across Transaction Operations**

Once acquired, the lease remains attached until a method explicitly invokes the release path.

| Operation after acquisition             |                                    Releases the lease? |
| --------------------------------------- | -----------------------------------------------------: |
| Add commands                            |                                                     No |
| `watch()` / `watchNow()`                |                                                     No |
| `unwatch()` / `unwatchNow()`            |                                                     No |
| `key()` / `keys()`                      |                                                     No |
| `clear()`                               |                                                     No |
| `preview()`                             |                                                     No |
| `reset()`                               |                                                     No |
| Successful non-empty `exec()`           |                                                    Yes |
| `EXEC === null` abort                   |                                                    Yes |
| Main transaction-phase `exec()` failure |                                                    Yes |
| Successful `discard()`                  |                                                    Yes |
| `discard()` failure                     |                                                    Yes |
| `dispose()`                             |                                                    Yes |
| `[Symbol.asyncDispose]()`               |                                                    Yes |
| `clone()`                               | Does not copy the lease; does not release the original |

## **17.1 `unwatch()` does not release**

`unwatch()` clears the local watched-key list and sends `UNWATCH`, but it retains the transaction execution client and lease.

This permits subsequent commands on the same transaction chain to continue using the same leased resource.

## **17.2 `reset()` does not release or clear lease fields**

`reset()` clears transaction commands, watched keys, key hints, control Promises, state flags, route key, results, errors, and the local dirty flag.

It does not clear:

```txt
_lease
_leasePromise
_executionClient
```

A lease acquired before `reset()` therefore remains attached and can be reused by later sends.

> **`reset()` is not resource cleanup**
>
> Use `dispose()` or `discard()` when the lease must be returned. Resetting a watched transaction also does not itself send `UNWATCH`.

## **17.3 `clone()` does not copy the lease**

A clone receives:

* The same original client reference.
* Copied command arrays.
* Copied watched-key values.
* Copied key hints.

It does not receive:

* The original lease.
* The original execution client.
* The original lease Promise.
* Server-side `WATCH` state.

The clone must acquire its own role resource if it later sends commands.

---

# **18. Automatic Release Matrix**

| Path                                                      | Automatic release? | Destruction request                       |
| --------------------------------------------------------- | -----------------: | ----------------------------------------- |
| Normal non-empty `exec()`                                 |  Yes, in `finally` | `false`                                   |
| `EXEC === null`                                           |  Yes, in `finally` | `false`                                   |
| Error caught in main execution phase                      |  Yes, in `finally` | `destroyLeaseOnError` when lease is dirty |
| Successful `discard()`                                    |  Yes, in `finally` | `false`                                   |
| `discard()` catch path                                    |  Yes, in `finally` | `destroyLeaseOnError` when lease is dirty |
| `dispose()`                                               |                Yes | Current `_leaseDirty` value               |
| Async disposal                                            |                Yes | Same as `dispose()`                       |
| Client/state preflight rejection before execution         |                 No | None                                      |
| Same-slot preflight rejection                             |                 No | None                                      |
| Stored control Promise rejection before main `exec()` try |                 No | None                                      |
| Empty `exec()` fast path                                  |                 No | None                                      |
| `reset()`                                                 |                 No | None                                      |
| `unwatchNow()`                                            |                 No | None                                      |

## **18.1 Empty-fast-path retention caveat**

An ordinary empty transaction has no lease to release. A lease can nevertheless already exist because an earlier control operation acquired it.

For example:

```js
await tx.watchNow(key);
await tx.unwatchNow();

const result = await tx.exec();
// Empty fast path can return [] without releasing the existing lease.
```

The lease remains until `discard()` or `dispose()` reaches the release path.

## **18.2 Preflight failure caveat**

A lease can be acquired by `WATCH` before `exec()` performs:

* Initial signal-aborted validation.
* Empty-path selection.
* Same-slot validation.

Those early `exec()` failures do not enter the main execution `finally`. Application-level `finally { await tx.dispose(); }` remains necessary.

---

# **19. Dirty-Lease Handling**

The transaction’s internal `_leaseDirty` flag is set by these target paths:

| Trigger                                              |                 `_leaseDirty` |
| ---------------------------------------------------- | ----------------------------: |
| Error caught in main `exec()` phase                  |                        `true` |
| Error caught by `discard()`                          |                        `true` |
| Disposal-time `UNWATCH` failure                      |                        `true` |
| Successful `EXEC`                                    |   Unchanged, normally `false` |
| `EXEC === null`                                      |   Unchanged, normally `false` |
| Error object inside a fulfilled `EXEC` result array  |                     Unchanged |
| Stored-control rejection before main execution catch | Not set by that `exec()` path |
| Cross-slot preflight failure                         |                       Not set |
| `reset()`                                            |              Reset to `false` |

## **19.1 `destroyLeaseOnError`**

For `exec()` and `discard()`:

```js
destroy =
  tx._leaseDirty &&
  tx.options.destroyLeaseOnError;
```

With the default `destroyLeaseOnError: true`, a caught failure requests resource destruction.

With:

```js
destroyLeaseOnError: false
```

the transaction releases the resource without explicitly marking it dirty. The current pool can then:

* Destroy it if validation fails or the pool is closed.
* Hand it to a waiter if validation succeeds.
* Return it to idle storage if validation succeeds and no waiter exists.

## **19.2 Disposal differs**

`dispose()` calls the release path with:

```js
destroy: tx._leaseDirty
```

It does not apply `destroyLeaseOnError`.

A dirty lease still held when `dispose()` runs is therefore requested for destruction even when the transaction option was set to `false`.

## **19.3 Destruction request versus confirmed destruction**

The transaction’s `transaction:lease:released` payload contains:

```js
destroyed: options.destroy === true
```

That field records the transaction’s requested release mode. It is not a confirmed pool outcome.

The current pool can independently destroy a resource when:

* The pool is closed.
* Its validator rejects the resource.

That can occur even when the event’s `destroyed` field is `false`.

---

# **20. Release Implementation**

The target’s release path performs this order:

```txt
capture current lease
clear _lease
clear _leasePromise
clear _executionClient
       │
       ├─ no lease ──► return
       │
       ▼
optionally call lease.markDirty()
       │
       ▼
await lease.release({ destroy })
       │
       ├─ success ──► transaction:lease:released
       └─ failure ──► transaction:lease:error
```

Internal references are cleared before `lease.release()` settles.

Consequences include:

* Later sends can no longer retrieve the old cached execution client.
* A release error does not leave the lease attached for a retry.
* Repeated `dispose()` calls do not retry that failed release through the target.
* Release latency is awaited by `exec()`, `discard()`, and `dispose()`.
* Release failures do not change the transaction result or error already being returned.

---

# **21. Release Failures**

`_releaseLease()` catches errors from `lease.release()`.

It does not:

* Rethrow the release error.
* Replace an `exec()` result.
* Replace an execution failure.
* Change state to `'failed'`.
* Store the release error in `lastError()`.
* Reattach the lease.

It conditionally invokes:

```txt
transaction:lease:error
```

with the release error code.

> **Silent without observability**
>
> If the transaction event path is not enabled, a lease-release failure is swallowed at the `TransactionChain` layer without a visible transaction rejection.

Client- or pool-level observability may still expose separate failures, but that belongs to the supporting client implementation.

---

# **22. Lease Events**

The target defines three lease lifecycle events:

| Event                        | Event-specific fields  | When invoked                                |
| ---------------------------- | ---------------------- | ------------------------------------------- |
| `transaction:lease:acquired` | `leaseId`, `role`      | After a truthy execution client is resolved |
| `transaction:lease:released` | `leaseId`, `destroyed` | After `lease.release()` fulfills            |
| `transaction:lease:error`    | `leaseId`, `errorCode` | When `lease.release()` rejects              |

Each also receives the base payload:

```txt
id
transactionId
commandCount
watchedKeysCount
keySlots
```

## **22.1 Event activation**

Lease events are not invoked unless at least one transaction event path is enabled:

```txt
observable
observer
events
```

Merely attaching a client listener does not enable `_emit()`.

This works:

```js
const tx = redis.multi({
  observable: true,
});

redis.on('transaction:lease:acquired', (payload) => {
  console.log(payload.leaseId);
});
```

This does not enable transaction events by itself:

```js
const tx = redis.multi();

redis.on('transaction:lease:acquired', () => {
  // The listener alone does not enable tx._emit().
});
```

Observer, client-listener, and dispatcher exceptions are isolated and do not fail lease acquisition or release.

---

# **23. Current Pool Error Mapping**

These current pool errors can appear as the `cause` of `TX_LEASE_ACQUIRE_FAILED`: 

| Pool code                     | Pool trigger                                                      | Transaction exposure                                                                              |
| ----------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `REDIS_POOL_CLOSED`           | Acquisition attempted after pool closure, or pool closes a waiter | Normally wrapped as `TX_LEASE_ACQUIRE_FAILED`                                                     |
| `REDIS_POOL_WAITERS_EXCEEDED` | Waiter count reaches `maxWaiters`                                 | Normally wrapped as `TX_LEASE_ACQUIRE_FAILED`                                                     |
| `REDIS_POOL_ACQUIRE_TIMEOUT`  | A queued waiter exceeds its acquisition timeout                   | Normally wrapped as `TX_LEASE_ACQUIRE_FAILED`                                                     |
| `REDIS_POOL_ABORTED`          | Pool acquisition receives an aborted signal                       | Normally wrapped when such a signal is supplied; `TransactionChain` does not currently supply one |
| `REDIS_POOL_CREATE_FAILED`    | Resource factory rejects                                          | Normally wrapped as `TX_LEASE_ACQUIRE_FAILED`                                                     |

Example inspection:

```js
try {
  await tx.exec();
} catch (error) {
  if (error.code === 'TX_LEASE_ACQUIRE_FAILED') {
    console.error('Pool cause:', error.cause?.code);
  }
}
```

---

# **24. Resource Capacity and Long-Lived Transactions**

A lease remains active from the first isolated send until release.

For a WATCH-based transaction:

```txt
acquire lease
    │
    ▼
WATCH acknowledged
    │
    ▼
application read and computation
    │
    ▼
MULTI / commands / EXEC
    │
    ▼
release lease
```

The application work between `watchNow()` and `exec()` occupies one active transaction-pool resource.

With the current enterprise default:

```txt
maximum active transaction resources: 8
```

The next concurrent acquisitions become pool waiters once the pool reaches capacity.

Operational implications:

| Behavior                               | Effect                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Long computation after `watchNow()`    | Holds one pool resource longer                                           |
| Chain abandoned without cleanup        | Can retain an active lease                                               |
| `unwatchNow()` without discard/dispose | Clears Redis watch state but retains the lease                           |
| Pool at maximum                        | Later transactions wait                                                  |
| Waiter timeout                         | Transaction receives `TX_LEASE_ACQUIRE_FAILED` with a pool timeout cause |
| Clean release with waiter present      | Resource is handed directly to the oldest waiter                         |
| Clean release without waiter           | Resource becomes idle                                                    |
| Idle timeout expires                   | Resource can be destroyed down to pool `min`                             |
| Main client closes                     | Its role pools close and destroy tracked resources                       |

No benchmark result is established by this module. Measure pool acquisition latency, active-lease duration, transaction concurrency, Redis round trips, allocations, and event-loop delay in the deployment environment.

---

# **25. Example: Isolated Transaction with Lease Events**

This example requires a reachable Redis server.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,

  roles: {
    transaction: {
      min: 0,
      max: 4,
      acquireTimeoutMs: 2_000,
      idleTimeoutMs: 30_000,
      maxWaiters: 256,
    },
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

redis.on('transaction:lease:acquired', ({
  transactionId,
  leaseId,
  role,
}) => {
  console.log('Lease acquired:', {
    transactionId,
    leaseId,
    role,
  });
});

redis.on('transaction:lease:released', ({
  transactionId,
  leaseId,
  destroyed,
}) => {
  console.log('Lease released:', {
    transactionId,
    leaseId,
    destroyed,
  });
});

redis.on('transaction:lease:error', ({
  transactionId,
  leaseId,
  errorCode,
}) => {
  console.error('Lease release failed:', {
    transactionId,
    leaseId,
    errorCode,
  });
});

await redis.connectAsync();

const tx = redis.multi({
  isolate: true,
  acquireTimeoutMs: 2_000,
  observable: true,
});

try {
  tx
    .set('account:{42}:status', 'ready')
    .incr('account:{42}:version');

  const results = await tx.exec();

  if (results === null) {
    console.log('Transaction aborted.');
  } else {
    console.log('EXEC results:', results);
  }
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

## **25.1 Lifecycle**

```txt
redis.multi()
    │
    └─ no pool acquisition yet

tx.set() / tx.incr()
    │
    └─ local queue only

tx.exec()
    │
    ├─ first transaction send requests transaction lease
    ├─ pool can create and connect a duplicate client
    ├─ MULTI / SET / INCR / EXEC use the lease client
    └─ execution finally releases the lease
```

## **25.2 Return shape**

Normal mode returns:

```txt
array   final EXEC results
null    optimistic WATCH abort
```

This example does not use `WATCH`, so a `null` result would not normally be expected from the transaction’s own optimistic-lock flow.

## **25.3 Limitations**

* The first isolated transaction can incur pool-resource connection cost.
* `acquireTimeoutMs` does not bound direct resource creation in the current pool.
* The `destroyed` event field reports the requested release mode.
* `dispose()` remains safe after `exec()`; the execution path has normally already released the lease.

---

# **26. Example: Explicitly Disable Isolation**

This example uses the enterprise client profile but instructs the transaction to use the original client.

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

const tx = redis.multi({
  isolate: false,
});

try {
  tx
    .set('cache:{42}:state', 'warm')
    .expire('cache:{42}:state', 300);

  const results = await tx.exec();

  console.log(results);
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

## **26.1 Behavior**

* No transaction-role lease is requested.
* No transaction role pool is needed for this chain.
* The original `redis` client is the execution target.
* Commands still receive `dedicated: false` and `role: 'transaction'`.
* `MULTI`, queued commands, and `EXEC` are still sent.
* The target does not establish an exclusive transaction resource in this mode.

---

# **27. Example: WATCH Holds the Lease Until Cleanup**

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
const tx = redis.multi({
  isolate: true,
});

try {
  // The transaction-role lease can be acquired here,
  // before exec() is called.
  await tx.watchNow(key);

  const rawCurrent = await redis.sendCommand([
    'GET',
    key,
  ]);

  const currentText = Buffer.isBuffer(rawCurrent)
    ? rawCurrent.toString('utf8')
    : rawCurrent;

  const current = currentText == null
    ? 0
    : Number(currentText);

  tx.set(key, String(current + 1));

  const results = await tx.exec();

  if (results === null) {
    console.log('Concurrent modification detected.');
  } else {
    console.log('Committed:', results);
  }
} finally {
  await tx.dispose();
  await redis.close({ drain: true });
}
```

## **27.1 Resource behavior**

The transaction-role resource can remain active during:

```txt
WATCH acknowledgement
GET through the original client
application conversion and calculation
transaction construction
EXEC
```

The direct `GET` in this example is not sent through the leased transaction client. The server-side `WATCH`, `MULTI`, transaction command, and `EXEC` use the transaction chain’s cached execution target.

---

# **28. Example: Observe Pool-Waiter Timeout**

This example deliberately configures a transaction pool with one resource, then holds that resource with a watched transaction.

```js
import { RawNodeRedis } from './src/redis/client.js';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,

  roles: {
    transaction: {
      min: 0,
      max: 1,
      acquireTimeoutMs: 1_000,
      idleTimeoutMs: 30_000,
      maxWaiters: 8,
    },
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

await redis.connectAsync();

const first = redis.multi({
  isolate: true,
});

const second = redis.multi({
  isolate: true,
  acquireTimeoutMs: 100,
});

try {
  // Holds the only transaction-role resource.
  await first.watchNow('lock-test:{42}');

  second.set('lock-test:{42}', 'second');

  try {
    await second.exec();
  } catch (error) {
    console.log({
      transactionCode: error.code,
      poolCode: error.cause?.code,
    });

    // Expected under continued pool saturation:
    // {
    //   transactionCode: 'TX_LEASE_ACQUIRE_FAILED',
    //   poolCode: 'REDIS_POOL_ACQUIRE_TIMEOUT'
    // }
  }
} finally {
  await Promise.allSettled([
    first.dispose(),
    second.dispose(),
  ]);

  await redis.close({ drain: true });
}
```

## **28.1 Why the timeout applies here**

The first transaction keeps the only resource active. The second acquisition therefore enters the pool’s waiter path, where its `100` millisecond acquisition timeout is installed.

This example does not establish that every acquisition completes or fails within `acquireTimeoutMs`; direct resource creation follows a different timeout boundary.

---

# **29. Operational Caveats**

| Caveat                                                       | Current behavior                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `isolate` defaults to true                                   | A lease still depends on client capability and role configuration         |
| Default `RawNodeRedis` profile is `compat`                   | Roles are disabled unless configuration enables them                      |
| Pool creation is lazy                                        | First isolated transaction can pay creation and connection cost           |
| Transaction pool resource is reusable                        | A lease does not imply one permanently dedicated socket                   |
| `WATCH` can acquire early                                    | Application computation can hold a pool slot                              |
| `unwatch()` retains the lease                                | It clears watched state, not resource ownership                           |
| `reset()` retains lease fields                               | It is not a cleanup operation                                             |
| Empty `exec()` does not release                              | Relevant when a prior control already acquired a lease                    |
| Preflight errors do not release                              | Explicit disposal remains necessary                                       |
| Stored-control rejection can bypass execution cleanup        | Explicit disposal remains necessary                                       |
| `acquireTimeoutMs` is passed to acquisition                  | Current pool applies it to waiter timeout, not direct creation            |
| `exec()` signal is not forwarded to pool acquisition         | Underlying acquisition cancellation is not established                    |
| Truthy lease client is the only validity check               | Send capability is validated only when used                               |
| `TX_LEASE_INVALID` is normally wrapped                       | Caller ordinarily receives `TX_LEASE_ACQUIRE_FAILED`                      |
| Main execution failure marks the lease dirty                 | Default behavior requests destruction                                     |
| `destroyLeaseOnError: false` permits non-destructive release | Pool validation can still destroy the resource                            |
| Release errors are swallowed                                 | Optional `transaction:lease:error` is the target-level signal             |
| `destroyed` event field is a request flag                    | It is not confirmation of the pool’s final action                         |
| Cluster acquisition pins to a selected master resource       | Active transaction migration or failover is not implemented by the target |
| Fallback mode has no transaction-specific lease              | Exclusive command-lane behavior is not established                        |
| Client shutdown owns pool closure                            | `TransactionChain` only releases its individual lease                     |

---

# **30. Isolation and Lease Invariants**

1. Construction does not acquire a lease.
2. Local command capture does not acquire a lease.
3. `isolate: true` alone does not guarantee isolation.
4. Roles explicitly disabled on the client prevent target-level acquisition.
5. The requested role name is always `'transaction'`.
6. The acquisition request contains `timeoutMs` and `routeKey`.
7. One chain stores at most one active lease reference.
8. Concurrent sends from one chain share one acquisition Promise.
9. A valid lease must expose a truthy `client` or `resource`.
10. The target prefers `lease.client`.
11. The selected execution client is cached for the chain.
12. Immediate controls can acquire the lease before `exec()`.
13. All target sends request `dedicated: false`.
14. All target sends identify the role as `'transaction'`.
15. Clean execution and optimistic abort both release normally.
16. Main execution failure marks the lease dirty.
17. `destroyLeaseOnError` gates destructive release from `exec()` and `discard()`.
18. `dispose()` requests destruction whenever its local dirty flag is true.
19. `reset()` does not release or clear an existing lease.
20. `clone()` does not copy an existing lease.
21. Empty execution does not enter the lease-release `finally`.
22. Control-barrier rejection does not enter the lease-release `finally`.
23. Release clears the target’s lease references before awaiting the lease.
24. Release failures do not reject the transaction operation.
25. Current clean pool release prefers an existing waiter over idle storage.
26. Dirty, invalid, or closed-pool resources are destroyed by the current pool.
27. Current enterprise transaction resources are not prewarmed because `min` is `0`.
28. Current Cluster role acquisition selects a master from the route key’s slot.
29. The transaction target does not own sockets, pool timers, or pool shutdown.
30. Application code should retain an awaited disposal boundary for every chain that may acquire a lease.

Reply: “Begin Chapter 7” to continue.
