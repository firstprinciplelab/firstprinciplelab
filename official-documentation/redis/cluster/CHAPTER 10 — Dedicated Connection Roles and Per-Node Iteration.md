# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 10 — Dedicated Connection Roles and Per-Node Iteration**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/client.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/topology/ClusterTopology.js`, `src/redis/utils/crc16.js`, `src/redis/public/errors.js`, `package.json`
> Source status: Current source verified for this chapter. 
>
> Default role-pool, lease, registry-client, and cleanup behavior was verified against the current supporting source. 

# **1. Overview**

`RedisCluster` exposes three public APIs for operations that require more control than ordinary slot-routed commands:

```js
acquireRole(role, options = {})
withRole(role, handler, options = {})
forEachNode(handler, options = {})
```

They serve two different purposes:

* `acquireRole()` and `withRole()` select one cluster master and obtain a dedicated, pooled standalone client for connection-affine work.
* `forEachNode()` walks selected topology nodes and invokes an application handler with each node’s registry-owned standalone client.

These APIs deliberately expose per-node clients. Commands sent through those clients bypass the cluster coordinator’s normal per-command routing, `MOVED`/`ASK` recovery, transient retry loop, and route-history handling.

```txt
Ordinary cluster command
        │
        ▼
RedisCluster routing and retries
        │
        ▼
selected node client


Dedicated role or node iteration
        │
        ▼
selected standalone node client
        │
        ▼
application sends directly to that node
```

> **Critical routing boundary**
>
> A role lease or `forEachNode()` client is attached to one endpoint. After the client has been selected, RawNode Redis does not automatically route each command to another cluster node. The caller must ensure that commands are appropriate for the chosen node and slot.

---

# **2. What Problems Do These APIs Solve?**

## **✔ Challenge 1 — Some Redis operations require connection affinity**

Certain workflows need several commands to use one isolated connection rather than moving independently through the cluster router.

Examples include:

* Transaction control sequences.
* Blocking commands.
* Connection-state-changing commands.
* Dedicated topology probes.
* Temporary operational sessions that should not share the ordinary node client’s command stream.

`acquireRole()` selects the relevant master, then delegates to that node client’s role pool.

## **✔ Challenge 2 — Connection-affine resources must be released predictably**

A manually acquired resource must return to its pool or be destroyed.

`withRole()` provides structured ownership:

```txt
acquire lease
    │
    ▼
run handler
    │
    ├─ success ─────────────┐
    └─ error ─► mark dirty? │
                            ▼
                       release lease
```

## **✔ Challenge 3 — Operators sometimes need one action per cluster node**

Normal `sendCommand()` selects one node according to command keys and metadata. It does not broadcast a command to every master or replica.

`forEachNode()` provides an explicit topology walk for tasks such as:

* Collecting node-local diagnostics.
* Running one health command per master.
* Inspecting both masters and replicas.
* Performing controlled node-local maintenance.

## **✔ Challenge 4 — Topology nodes and connection roles are different concepts**

This chapter uses the word *role* in two separate contexts:

| Context                   | Role values                                      | Meaning                                   |
| ------------------------- | ------------------------------------------------ | ----------------------------------------- |
| Dedicated connection role | `transaction`, `blocking`, `monitor`, `topology` | Name of a per-node connection pool        |
| Topology node role        | `master`, `replica`                              | Node’s role in the Redis Cluster topology |

`forEachNode({ roles })` expects topology roles. It does not accept the dedicated connection-role names as node filters.

---

# **3. Public Surface Summary**

| Member                             | Classification       | Purpose                                                                            | Return                                                                 |
| ---------------------------------- | -------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `acquireRole(role, options)`       | Public instance API  | Selects one master and acquires a dedicated connection lease from that node client | Promise resolving to a delegated lease                                 |
| `withRole(role, handler, options)` | Public instance API  | Acquires a lease, runs a handler, and releases the lease                           | Promise resolving to the handler result                                |
| `forEachNode(handler, options)`    | Public instance API  | Runs a handler sequentially for selected topology nodes                            | Promise resolving to an ordered result array                           |
| Role lease                         | Public-by-return API | Represents temporary ownership of one pooled standalone client                     | Object with `client`, `markDirty()`, `release()`, and lifecycle fields |

With the default `ClusterNodeRegistry` client factory, `acquireRole()` returns the current `ConnectionLease` implementation from `ConnectionPool`.

A custom `clientFactory` can replace the per-node client and therefore can change the delegated lease implementation. `RedisCluster.withRole()` assumes that the returned object exposes:

```txt
client
markDirty()
release()
```

---

# **4. Mental Model**

## **4.1 Dedicated role acquisition**

```txt
cluster.acquireRole(role, options)
               │
               ├─► validate role string
               ├─► connect cluster when required
               ├─► routeKey ?? routeBy
               ├─► calculate slot when key supplied
               └─► select slot master or round-robin master
                              │
                              ▼
                    ClusterNodeRegistry.get(node)
                              │
                              ▼
                standalone client for that endpoint
                              │
                              ▼
                 client.acquireRole(role, options)
                              │
                              ▼
                     per-role ConnectionPool
                              │
                    ┌─────────┴─────────┐
                    │                   │
               reuse idle         create duplicate
                resource           standalone client
                    │                   │
                    └─────────┬─────────┘
                              ▼
                       ConnectionLease
```

## **4.2 Per-node iteration**

```txt
cluster.forEachNode(handler, options)
               │
               ├─► connect cluster when required
               ├─► snapshot topology node values
               └─► filter by options.roles
                              │
                              ▼
                       first selected node
                              │
                   registry.get(node)
                              │
                   await handler(client, node)
                              │
                              ▼
                       next selected node
                              │
                              ▼
                  return ordered result array
```

The iteration is sequential. It does not call every handler concurrently.

---

# **5. Supported Dedicated Connection Roles**

The cluster coordinator accepts exactly four role strings:

```txt
transaction
blocking
monitor
topology
```

| Role          | Default pool maximum | Automatic Redis command | Intended isolation characteristic                   |
| ------------- | -------------------: | ----------------------- | --------------------------------------------------- |
| `transaction` |                  `8` | None                    | Connection-affine transaction work                  |
| `blocking`    |                 `16` | None                    | Work that can occupy a connection while waiting     |
| `monitor`     |                  `2` | None                    | Separate operational connection pool                |
| `topology`    |                  `2` | None                    | Separate connection pool for topology-oriented work |

> **Role names do not execute commands**
>
> Acquiring `monitor` does not send `MONITOR`. Acquiring `topology` does not send `CLUSTER SHARDS` or `CLUSTER SLOTS`. Acquiring `transaction` does not send `MULTI`.
>
> The role identifies the selected node client’s pool and its default capacity. The application or higher-level manager sends the actual Redis commands.

The initial startup path also asks `ClusterNodeRegistry` for a client tagged with registry role `topology`. That seed-client tag is distinct from calling the public:

```js
cluster.acquireRole('topology');
```

The public method creates or uses a dedicated role pool on a selected master.

---

# **6. `acquireRole()`**

## **6.1 Signature**

```js
async acquireRole(
  role,
  options = {},
): Promise<ConnectionLease>
```

## **6.2 Contract**

| Characteristic                                 | Behavior                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| Role validation                                | Accepts only `transaction`, `blocking`, `monitor`, or `topology` |
| Readiness                                      | Calls `connect()` when strict cluster readiness is false         |
| Routing key                                    | Uses `options.routeKey ?? options.routeBy`                       |
| Node policy                                    | Always selects a master                                          |
| No routing key                                 | Round-robin selection among known masters                        |
| Routing key supplied                           | Selects the master for that key’s slot                           |
| Node-client acquisition                        | Delegates to `ClusterNodeRegistry.get()`                         |
| Role acquisition                               | Delegates to the selected standalone client’s `acquireRole()`    |
| Return                                         | Delegated lease                                                  |
| Automatic release                              | No                                                               |
| Automatic Redis application command            | No                                                               |
| Cluster redirection handling after acquisition | No                                                               |
| Stability                                      | Public instance API                                              |

Because the method is declared `async`, validation and routing failures are exposed as rejected Promises.

```js
await cluster.acquireRole('unsupported');
// Rejects with REDIS_POOL_ROLE_INVALID.
```

## **6.3 Role validation**

An unsupported role produces:

```txt
Unsupported Redis Cluster connection role: <role>
```

with code:

```txt
REDIS_POOL_ROLE_INVALID
```

The error class is `RawNodeRedisError`.

Role matching is exact and case-sensitive. For example:

```txt
transaction   accepted
Transaction   rejected
BLOCKING      rejected
general       rejected
```

## **6.4 Readiness behavior**

Before selecting a node:

```js
if (!this.isReady()) {
  await this.connect();
}
```

A successful call therefore normally requires:

* Successful startup-node connection.
* Accepted cluster topology.
* At least one known master.

The method does not acquire a role from a startup seed before topology readiness.

## **6.5 Routing-key precedence**

The route key is resolved as:

```js
const routeKey =
  options.routeKey ??
  options.routeBy;
```

Therefore:

1. A non-nullish `routeKey` wins.
2. `routeBy` is used when `routeKey` is `null` or `undefined`.
3. No key produces slotless master selection.

> **Precedence distinction**
>
> `acquireRole()` gives `routeKey` precedence over `routeBy`.
>
> Ordinary `sendCommand()` uses the opposite naming order:
>
> ```js
> options.routeBy ?? options.routeKey
> ```

## **6.6 Master-only selection**

The selected node is obtained through:

```js
this._selectNode(
  slot,
  { readOnly: false },
  { readPolicy: 'master' },
);
```

Consequently:

* `options.readPolicy` does not affect role placement.
* A replica is never selected by this method.
* A supplied route key selects that slot’s master.
* A missing route key selects one known master through round-robin.
* `nearest-replica`, `replica`, and other read policies are irrelevant here.

## **6.7 Route key controls only acquisition**

The route key selects the node whose role pool supplies the lease.

It does not configure later per-command cluster routing.

```txt
routeKey
   │
   ▼
choose one slot master
   │
   ▼
lease standalone client for that endpoint
   │
   ▼
all handler commands go directly to that client
```

Commands issued through:

```js
lease.client.sendCommand(...)
```

do not return to `RedisCluster.sendCommand()` for slot calculation.

> **Operational safety**
>
> The route key must correspond to the commands that will use the leased client. Sending commands for unrelated slots can produce Redis cluster errors or direct a command to the wrong node.

---

# **7. `acquireRole()` Options**

| Option                              | Type                       | Consumed by                      | Meaning                                                           |
| ----------------------------------- | -------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| `routeKey`                          | Redis-key-compatible value | `RedisCluster`                   | Preferred routing key for master selection                        |
| `routeBy`                           | Redis-key-compatible value | `RedisCluster`                   | Routing-key fallback when `routeKey` is nullish                   |
| `timeoutMs`                         | Number                     | `ConnectionPool.acquire()`       | Maximum queued-waiter time for this acquisition                   |
| `signal`                            | `AbortSignal`              | `ConnectionPool.acquire()`       | Aborts a queued pool acquisition                                  |
| `pool`                              | Object                     | Selected standalone client       | Configures the per-role pool when it is first created             |
| `destroyOnError`                    | Any truthy value           | `withRole()` only                | Marks the lease dirty when its handler rejects                    |
| `readPolicy`                        | Any                        | Not used for role selection      | Role acquisition is explicitly master-only                        |
| `acquireTimeoutMs`                  | Any                        | Not mapped by this public method | Does not replace the pool’s `timeoutMs` acquisition option        |
| Command options such as `dedicated` | Any                        | Not used during acquisition      | Must be supplied separately to commands sent by the leased client |

## **7.1 Acquisition timeout is not command timeout**

This distinction is important:

```js
await cluster.withRole(
  'blocking',
  async (client) => {
    return client.sendCommand(
      ['BLPOP', key, '5'],
      {
        // Command timeout:
        timeoutMs: 6_000,
        dedicated: false,
      },
    );
  },
  {
    routeKey: key,

    // Role-pool wait timeout:
    timeoutMs: 2_000,
  },
);
```

The outer `timeoutMs` controls pool waiting under saturation.

It does not automatically become the timeout for commands sent inside the handler.

## **7.2 Pool wait timeout is not a complete acquisition deadline**

The current pool applies the per-call `timeoutMs` when acquisition must wait because the pool is at capacity.

It does not wrap:

* Reuse of an immediately available idle resource.
* Creation of a new role resource while the pool is below capacity.
* Connection establishment for a newly created duplicate.

New duplicate connection timeout is controlled separately through the role pool’s `connectTimeoutMs` or the node client’s configured `connectTimeout`.

## **7.3 Signal scope**

The current pool:

* Rejects immediately when `signal.aborted` is already true.
* Uses the signal to cancel a queued waiter.
* Does not pass that signal into duplicate-client creation.
* Does not automatically pass it to commands later sent through the lease.

Supply the signal again to commands when command cancellation is required.

---

# **8. Per-Node Role Pools**

With the default node-client implementation, each registry-owned standalone client maintains its own role-pool map.

```txt
Cluster master A client
  ├─ transaction pool
  ├─ blocking pool
  ├─ monitor pool
  └─ topology pool

Cluster master B client
  ├─ transaction pool
  ├─ blocking pool
  ├─ monitor pool
  └─ topology pool
```

A role pool is therefore scoped by:

```txt
selected endpoint + role name
```

It is not one global cluster-wide pool.

## **8.1 Pool creation is lazy**

The selected standalone client creates a pool the first time that role is requested for that endpoint.

Later acquisitions of the same role on the same node reuse the cached pool.

## **8.2 Pool-option precedence**

The effective pool configuration is built from:

```txt
role-specific built-in defaults
            │
            ▼
selected node client's options.roles[role]
            │
            ▼
first call's options.pool overrides
```

The pool is then cached.

> **First-creation rule**
>
> A later call with different `options.pool` values does not rebuild an already cached pool for the same endpoint and role.

The first call can therefore establish the ongoing pool capacity for that node-role pair.

## **8.3 Default role-pool options**

| Pool option             |  Default |
| ----------------------- | -------: |
| `min`                   |      `0` |
| `max` for `blocking`    |     `16` |
| `max` for `transaction` |      `8` |
| `max` for `monitor`     |      `2` |
| `max` for `topology`    |      `2` |
| `acquireTimeoutMs`      |  `5_000` |
| `idleTimeoutMs`         | `30_000` |
| `maxWaiters`            |  `2_048` |

The supporting pool also accepts delegated options such as:

```txt
connectTimeoutMs
validator
destroyer
```

The node client supplies its own internal resource factory and role name, so a `factory` or `name` supplied inside `options.pool` is overridden.

## **8.4 Duplicate role resources**

When no idle resource is reusable and the pool is below capacity, the selected node client creates a duplicate standalone client.

The duplicate:

* Inherits the selected node client’s connection configuration.
* Disables constructor auto-connect.
* Uses lazy connection configuration.
* Disables its publisher connection.
* Disables automatic nested role use.
* Is connected explicitly through `connectAsync()`.
* Is named with the role suffix when the source node client has a name.

```txt
selected node client
      │
      ▼
duplicate connection configuration
      │
      ├─ autoConnect: false
      ├─ lazyConnect: true
      ├─ publisher.enabled: false
      └─ roles.enabled: false
      │
      ▼
connectAsync()
      │
      ▼
pooled role resource
```

The role duplicate remains pool-owned after release. It is not closed after every successful handler.

---

# **9. Pool Acquisition Lifecycle**

```txt
acquire()
   │
   ├─ pool closed? ─► REDIS_POOL_CLOSED
   ├─ signal already aborted? ─► REDIS_POOL_ABORTED
   │
   ▼
idle resources available?
   │
   ├─ yes
   │    ├─ valid ─► lease
   │    └─ invalid ─► destroy and continue
   │
   ▼
pool size below maximum?
   │
   ├─ yes ─► create duplicate ─► lease
   │
   ▼
waiter limit reached?
   │
   ├─ yes ─► REDIS_POOL_WAITERS_EXCEEDED
   │
   ▼
queue acquisition waiter
   │
   ├─ released resource arrives ─► lease
   ├─ timeout ─► REDIS_POOL_ACQUIRE_TIMEOUT
   └─ abort ─► REDIS_POOL_ABORTED
```

## **9.1 Reuse order**

The current pool:

* Removes idle resources from the end of its idle array.
* Delivers a released resource to the oldest queued waiter.
* Otherwise stores the released resource as idle.

## **9.2 Resource validation**

The default validator considers a role resource valid when:

```js
resource.isReady?.() === true ||
resource.ready === true
```

An invalid idle resource is destroyed rather than leased.

## **9.3 Idle cleanup**

When `idleTimeoutMs > 0`, the pool creates an interval that:

* Removes idle resources older than the configured limit.
* Preserves at least `min` resources.
* Rewarms the pool when needed.

The sweep interval is unreferenced and does not, by itself, keep the Node.js process alive.

## **9.4 Pool warming**

When `min > 0`, warming is scheduled through `queueMicrotask()`.

The built-in role default is `min: 0`, so no eager role resource is created unless pool options explicitly raise it.

---

# **10. Public-by-Return API — `ConnectionLease`**

With the default node client, the lease has this source-visible shape:

| Member                    | Kind             | Purpose                                                  |
| ------------------------- | ---------------- | -------------------------------------------------------- |
| `id`                      | Number property  | Process-local lease identifier                           |
| `pool`                    | Object property  | Owning `ConnectionPool`                                  |
| `resource`                | Object property  | Leased standalone client                                 |
| `client`                  | Getter           | Alias for `resource`                                     |
| `role`                    | String property  | Pool/lease role name                                     |
| `acquiredAt`              | Number property  | Acquisition timestamp                                    |
| `releasedAt`              | Number property  | Release timestamp; starts at `0`                         |
| `released`                | Boolean property | Whether release has begun                                |
| `dirty`                   | Boolean property | Whether release should destroy the resource              |
| `markDirty()`             | Method           | Marks the resource for destruction and returns the lease |
| `release(options)`        | Async method     | Returns or destroys the resource                         |
| `[Symbol.asyncDispose]()` | Async method     | Delegates to `release()`                                 |

## **10.1 `client` and `resource`**

These refer to the same object:

```js
lease.client === lease.resource;
```

Prefer `lease.client` for normal role use.

`pool` and `resource` expose infrastructure objects and should not be mutated directly.

## **10.2 `markDirty()`**

```js
lease.markDirty();
```

sets:

```txt
dirty = true
```

and returns the same lease.

When the lease is released, a dirty resource is destroyed instead of returned to the idle pool.

Use dirty marking when the application knows that the connection should not be reused after a failed or incomplete connection-affine operation.

## **10.3 `release()`**

```js
await lease.release();
```

Release is idempotent at the lease level:

```js
await lease.release();
await lease.release(); // No second pool release.
```

The first call:

1. Sets `released = true`.
2. Records `releasedAt`.
3. Asks the pool to release the resource.
4. Destroys it when the lease is dirty or `release({ destroy: true })` is used.
5. Otherwise serves a waiter or returns it to the idle list.

## **10.4 Explicit destruction on release**

```js
await lease.release({
  destroy: true,
});
```

destroys the resource even when `markDirty()` was not called.

## **10.5 Do not retain a released client**

After release, the resource can be:

* Leased to another caller.
* Stored idle.
* Destroyed by an idle sweep.
* Destroyed by pool or cluster shutdown.

Do not keep using:

```js
lease.client
```

after release.

---

# **11. Manual Lease Ownership Pattern**

Use `acquireRole()` when the caller needs explicit control over dirty marking or release timing.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

const key = 'account:{42}:status';
let lease;

try {
  await cluster.connect();

  lease = await cluster.acquireRole(
    'transaction',
    {
      routeKey: key,
      timeoutMs: 2_000,

      pool: {
        max: 4,
        idleTimeoutMs: 15_000,
      },
    },
  );

  try {
    await lease.client.sendCommand(
      ['MULTI'],
      {
        dedicated: false,
        timeoutMs: 2_000,
      },
    );

    await lease.client.sendCommand(
      ['SET', key, 'active'],
      {
        dedicated: false,
        timeoutMs: 2_000,
      },
    );

    const result = await lease.client.sendCommand(
      ['EXEC'],
      {
        dedicated: false,
        timeoutMs: 2_000,
      },
    );

    console.log('EXEC result:', result);
  } catch (error) {
    // Do not return a potentially stateful or ambiguous connection
    // to the idle pool.
    lease.markDirty();
    throw error;
  }
} finally {
  await lease?.release();

  await cluster.close({
    drain: true,
  });
}
```

## **11.1 Behavior**

* `routeKey` selects the master for `account:{42}:status`.
* The role pool supplies one duplicate standalone client connected to that master.
* `MULTI`, `SET`, and `EXEC` are sent directly through that client.
* The cluster coordinator does not reroute those commands.
* A failed sequence marks the resource dirty before release.

⚠️ `MULTI`, `EXEC`, queued replies, and transaction semantics are external Redis behavior. `TransactionChain` remains the higher-level source-provided transaction API.

---

# **12. `withRole()`**

## **12.1 Signature**

```js
async withRole(
  role,
  handler,
  options = {},
): Promise<unknown>
```

## **12.2 Contract**

| Characteristic          | Behavior                                              |
| ----------------------- | ----------------------------------------------------- |
| Acquisition             | Calls `acquireRole(role, options)`                    |
| Handler arguments       | `(lease.client, lease)`                               |
| Async handler           | Awaited                                               |
| Successful result       | Returned unchanged                                    |
| Handler rejection       | Re-thrown                                             |
| Dirty-on-error          | Applied when `options.destroyOnError` is truthy       |
| Release                 | Awaited in `finally`                                  |
| Handler type validation | No explicit pre-acquisition validation in this method |
| Stability               | Public instance API                                   |

## **12.3 Execution order**

```txt
withRole(role, handler, options)
             │
             ▼
      await acquireRole()
             │
             ▼
 handler(lease.client, lease)
             │
       ┌─────┴─────┐
       │           │
    resolves     rejects
       │           │
       │     destroyOnError truthy?
       │           │
       │           └─► lease.markDirty()
       │
       └──────┬────┘
              ▼
     await lease.release()
              │
              ▼
 return result or reject
```

## **12.4 Automatic dirty marking**

The target checks:

```js
if (options.destroyOnError) {
  lease.markDirty();
}
```

Any truthy value enables dirty marking.

This is broader than an exact `=== true` check.

## **12.5 Release is always attempted**

Once acquisition succeeds, `lease.release()` runs from `finally` after:

* Handler success.
* Handler rejection.
* A native `TypeError` caused by a non-callable handler.

If lease release itself rejects, that release rejection propagates from `finally` and can replace the handler’s prior result or error.

## **12.6 Do not escape the leased client**

This is unsafe:

```js
let retained;

await cluster.withRole(
  'blocking',
  async (client) => {
    retained = client;
  },
);

// The resource has already been released.
await retained.sendCommand(['PING']);
```

The client can already belong to another lease or have been destroyed.

Keep all connection-affine work inside the handler.

---

# **13. `withRole()` Blocking-Command Example**

## **Prerequisites**

* A reachable Redis Cluster.
* The queue key’s slot master reachable from the application.
* Redis command permissions for the chosen blocking command.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

const queueKey = 'queue:{jobs}:ready';

try {
  await cluster.connect();

  const result = await cluster.withRole(
    'blocking',
    async (client) => {
      return client.sendCommand(
        ['BLPOP', queueKey, '5'],
        {
          // The role resource is already dedicated.
          dedicated: false,

          // Separate command timeout.
          timeoutMs: 6_000,
        },
      );
    },
    {
      routeKey: queueKey,

      // Pool waiter timeout, not command timeout.
      timeoutMs: 2_000,

      destroyOnError: true,

      pool: {
        max: 8,
        maxWaiters: 256,
        idleTimeoutMs: 15_000,
        connectTimeoutMs: 5_000,
      },
    },
  );

  console.log('BLPOP result:', result);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **13.1 Redis request and reply separation**

| Layer                  | Behavior                                                            |
| ---------------------- | ------------------------------------------------------------------- |
| `RedisCluster` selects | The master for `queue:{jobs}:ready`                                 |
| Role pool does         | Acquires or creates one duplicate standalone client for that master |
| RawNode Redis sends    | `BLPOP queue:{jobs}:ready 5` through the leased client              |
| Redis normally replies | ⚠️ External Redis behavior: a popped item, timeout result, or error |
| `withRole()` exposes   | The handler’s result after awaited lease release                    |

A Redis command error is not processed through the cluster’s `MOVED`/`ASK` retry loop because the command is sent directly through the leased standalone client.

---

# **14. `withRole()` Does Not Add Command Routing**

Inside a role handler:

```js
await client.sendCommand(args);
```

uses the selected standalone node client.

The following cluster-level features are not applied to that command by `RedisCluster`:

* Command key extraction.
* Per-command slot selection.
* Replica read-policy selection.
* `MOVED` slot patching.
* `ASKING` handling.
* Transient retry coordination.
* Cluster route history.
* Redirect-limit handling.

This is intentional: a dedicated role exists to preserve one-node, one-connection behavior.

Applications needing ordinary independently routed commands should use:

```js
cluster.sendCommand(...)
cluster.sendCommandToKey(...)
```

outside the role handler.

---

# **15. `forEachNode()`**

## **15.1 Signature**

```js
async forEachNode(
  handler,
  options = {},
): Promise<unknown[]>
```

## **15.2 Contract**

| Characteristic                    | Behavior                                                  |
| --------------------------------- | --------------------------------------------------------- |
| Readiness                         | Calls `connect()` when strict readiness is false          |
| Default topology roles            | `['master']`                                              |
| Supported meaningful filters      | `master`, `replica`                                       |
| Node source                       | Current `ClusterTopology.nodes` Map                       |
| Node ordering                     | Current topology Map iteration order                      |
| Concurrency                       | Sequential                                                |
| Handler arguments                 | `(client, node)`                                          |
| Handler return                    | Awaited and appended to result array                      |
| Failure behavior                  | Stops on the first rejected handler or client acquisition |
| Client cleanup after each handler | No                                                        |
| Stability                         | Public instance API                                       |

The exact implementation is:

```txt
snapshot topology node values
        │
        ▼
filter by roles.includes(node.role)
        │
        ▼
for each selected node:
    await registry.get(node)
    await handler(client, node)
        │
        ▼
return collected results
```

## **15.3 Default role filter**

When `options.roles` is absent or falsey:

```js
['master']
```

is used.

```js
await cluster.forEachNode(handler);
```

therefore visits masters only.

## **15.4 Master and replica filters**

```js
await cluster.forEachNode(
  handler,
  {
    roles: ['master', 'replica'],
  },
);
```

visits all current topology nodes with either exact role.

An empty array selects no nodes and returns:

```js
[]
```

## **15.5 Connection-role names do not apply**

This does not select anything in a normal parsed topology:

```js
await cluster.forEachNode(
  handler,
  {
    roles: ['transaction'],
  },
);
```

`transaction` is a dedicated connection role, not a topology node role.

## **15.6 No option validation**

`forEachNode()` assumes that `options.roles` exposes:

```js
includes(...)
```

Use an array.

A truthy invalid value can produce a native `TypeError`.

---

# **16. Topology Nodes Selected by `forEachNode()`**

The supporting topology implementation stores node records containing fields such as:

```txt
id
endpoint
announced
role
masterId
health
```

`forEachNode()` passes the current topology-node object directly to the handler.

```js
async (client, node) => {
  console.log(node.id);
  console.log(node.role);
  console.log(node.endpoint);
}
```

The node object is not cloned by `forEachNode()`.

Treat it as read-only application input.

## **16.1 Topology nodes, not registry clients**

The method starts from:

```js
this.topology.nodes.values()
```

Consequently:

* A topology node without an existing client is still included.
* `registry.get(node)` can create and connect its client.
* A stale registry client absent from the current topology is not included.
* Startup seeds absent from the topology are not included merely because they were configured.

## **16.2 No health filter**

The role filter checks only:

```js
roles.includes(node.role)
```

It does not exclude:

```js
node.health === 'fail'
```

This differs from replica read-policy selection, which excludes replicas whose exact topology health is `'fail'`.

A failed-health topology node can therefore still be selected for direct iteration, and its registry acquisition or handler command can reject.

---

# **17. Sequential Iteration**

`forEachNode()` uses:

```js
for (const node of nodes) {
  results.push(
    await handler(
      await this.registry.get(node),
      node,
    ),
  );
}
```

Only one node is processed at a time.

```txt
node 1 acquire
    │
node 1 handler completes
    │
node 2 acquire
    │
node 2 handler completes
    │
node 3 acquire
    │
node 3 handler completes
```

## **17.1 Consequences**

* Handler execution order follows the selected topology node order.
* The result array follows that same order.
* The total duration includes each node’s acquisition and handler duration serially.
* A failure stops later nodes from being processed.
* Successful effects on earlier nodes are not rolled back.

## **17.2 No concurrency option**

The public cluster method does not read:

```txt
options.concurrency
```

Supplying it has no effect.

This differs from the internal registry’s own `forEach()`, which iterates already-created registry clients with configurable concurrency.

---

# **18. `forEachNode()` Versus Registry Iteration**

| Dimension                       | `cluster.forEachNode()`       | `cluster.registry.forEach()`                       |
| ------------------------------- | ----------------------------- | -------------------------------------------------- |
| Classification                  | Public cluster API            | Infrastructure-coupled registry method             |
| Source collection               | Current topology nodes        | Existing registry client entries                   |
| Creates missing clients         | Yes, through `registry.get()` | No                                                 |
| Default selection               | Masters only                  | Every existing registry client                     |
| Role filter                     | `options.roles`               | None                                               |
| Execution                       | Sequential                    | Concurrent workers                                 |
| Default concurrency             | `1` effectively               | `8`                                                |
| Handler arguments               | `(client, node)`              | `(client, metadata, endpointId)`                   |
| Recommended application surface | Yes                           | No; use only with explicit infrastructure coupling |

> **Do not substitute registry iteration**
>
> `cluster.nodes` and `cluster.registry` are visible, but direct registry use couples application code to internal client ownership. `forEachNode()` is the supported cluster-level node walk.

---

# **19. Node-Client Acquisition During Iteration**

For every selected topology node, `forEachNode()` calls:

```js
this.registry.get(node);
```

The current default registry:

1. Maps and normalizes the endpoint.
2. Reuses an existing non-closed endpoint client when available.
3. Otherwise constructs a standalone client.
4. Disables its constructor auto-connect.
5. Disables its publisher connection.
6. Explicitly awaits `connectAsync()`.
7. Retains the connected client in the registry.

## **19.1 Master node**

A master topology node produces a normal standalone node client.

## **19.2 Replica node**

A replica topology node produces a client configured with:

```txt
readOnly: true
```

The current standalone connection includes `READONLY` in bootstrap when that option is true.

| Layer                         | Behavior                                             |
| ----------------------------- | ---------------------------------------------------- |
| RawNode Redis bootstrap sends | `READONLY` for a newly created replica client        |
| Redis normally replies        | ⚠️ External Redis behavior: acknowledgement or error |
| Registry exposes              | The connected client after successful bootstrap      |
| `forEachNode()` exposes       | The handler result after using that client           |

A replica bootstrap failure is wrapped by the registry as:

```txt
REDIS_CLUSTER_NODE_CONNECT_FAILED
```

## **19.3 Client retention**

The client is not closed after its handler completes.

It remains registry-owned for:

* Later routed commands.
* Later node iteration.
* Role acquisition.
* Cluster shutdown.

Applications should not independently close a client received from `forEachNode()`, because the registry still owns it.

---

# **20. Per-Master Diagnostic Example**

## **Prerequisites**

* A connected Redis Cluster.
* Permission to run the selected diagnostic command on every master.

```js
import { createCluster } from 'rawnode-redis/cluster';
import { Buffer } from 'node:buffer';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error('Redis Cluster error:', error);
});

try {
  await cluster.connect();

  const reports = await cluster.forEachNode(
    async (client, node) => {
      const reply = await client.sendCommand(
        ['INFO', 'REPLICATION'],
        {
          dedicated: false,
          timeoutMs: 2_000,
        },
      );

      return {
        id: node.id,
        role: node.role,
        endpoint: node.endpoint,
        info: Buffer.isBuffer(reply)
          ? reply.toString('utf8')
          : reply,
      };
    },
    {
      roles: ['master'],
    },
  );

  console.log(reports);
} finally {
  await cluster.close({
    drain: true,
  });
}
```

## **20.1 Behavior**

* The current topology master list is captured.
* Each master client is acquired sequentially.
* `INFO REPLICATION` is sent directly to each selected node.
* The handler returns one object per master.
* The result array follows topology iteration order.
* Node clients remain registry-owned.

## **20.2 Request and reply separation**

| Layer                   | Behavior                                                                    |
| ----------------------- | --------------------------------------------------------------------------- |
| `RedisCluster` does     | Selects current master node records and acquires their clients sequentially |
| RawNode Redis sends     | `INFO REPLICATION` directly to each selected node                           |
| Redis normally replies  | ⚠️ External Redis behavior: server information or an error                  |
| `forEachNode()` exposes | Ordered array of handler-produced report objects                            |

The direct command is not rerouted if the node responds with a cluster redirection.

---

# **21. Inspect Masters and Replicas**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  const nodes = await cluster.forEachNode(
    async (client, node) => {
      const ping = await client.sendCommand(
        ['PING'],
        {
          dedicated: false,
          timeoutMs: 2_000,
        },
      );

      return {
        id: node.id,
        role: node.role,
        masterId: node.masterId,
        endpoint: node.endpoint,
        topologyHealth: node.health,
        ping,
      };
    },
    {
      roles: ['master', 'replica'],
    },
  );

  console.log(nodes);
} finally {
  await cluster.close({
    drain: false,
  });
}
```

The returned `ping` value is passed through from the standalone node client.

Replica freshness and server-role behavior are ⚠️ external Redis behavior.

---

# **22. Continue Iteration After Individual Node Failures**

The built-in method stops when a handler rejects.

To collect node-local failures while allowing later nodes to run, catch inside the handler:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  const results = await cluster.forEachNode(
    async (client, node) => {
      try {
        const reply = await client.sendCommand(
          ['PING'],
          {
            dedicated: false,
            timeoutMs: 2_000,
          },
        );

        return {
          ok: true,
          node: node.id,
          role: node.role,
          reply,
        };
      } catch (error) {
        return {
          ok: false,
          node: node.id,
          role: node.role,
          error: {
            name: error.name,
            code: error.code,
            message: error.message,
          },
        };
      }
    },
    {
      roles: ['master', 'replica'],
    },
  );

  console.log(results);
} finally {
  await cluster.close({
    drain: false,
  });
}
```

Client-acquisition failures occur before the handler is entered and are therefore not caught by this inner handler block.

The public method has no built-in `allSettled` mode.

---

# **23. Failure Semantics**

## **23.1 `acquireRole()`**

The Promise can reject before a lease exists because of:

* Invalid connection-role string.
* Cluster connection failure.
* Invalid or oversized route key.
* Missing topology.
* Missing master.
* Unmapped slot.
* Registry closure.
* Node-client connection failure.
* Role-pool closure.
* Pool waiter exhaustion.
* Acquisition timeout.
* Acquisition abort.
* Role-resource creation failure.

When acquisition fails, the caller has no lease to release.

## **23.2 `withRole()`**

The Promise can reject because of:

* Any acquisition failure.
* A synchronous handler exception.
* A rejected handler Promise.
* Lease-release failure.

Once acquisition succeeds, release is attempted from `finally`.

## **23.3 `forEachNode()`**

The Promise can reject because of:

* Cluster connection failure.
* Invalid `roles` option shape.
* Registry closure.
* Node-client connection failure.
* Handler exception or rejection.

A failure stops the sequential loop.

Earlier handler effects are retained.

---

# **24. Error Inventory**

| Error / Code                                                                              | Origin                         | Trigger                                                              | Delivery                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------- |
| `Unsupported Redis Cluster connection role: <role>` / `REDIS_POOL_ROLE_INVALID`           | `RedisCluster`                 | Role is not one of the four accepted strings                         | Rejected Promise                                    |
| `Redis Cluster topology is not loaded.` / `REDIS_CLUSTER_TOPOLOGY_MISSING`                | Cluster selector               | Node selection occurs without topology                               | Rejected Promise                                    |
| `Redis Cluster has no known master nodes.` / `REDIS_CLUSTER_MASTER_MISSING`               | Cluster selector               | Slotless role selection has no masters                               | Rejected Promise                                    |
| `No Redis Cluster node is mapped for slot <slot>.` / `REDIS_CLUSTER_SLOT_UNMAPPED`        | Cluster selector               | Route-key slot has no topology route                                 | Rejected Promise                                    |
| `REDIS_SLOT_KEY_TOO_LARGE`                                                                | Slot calculator                | Route key exceeds the slot calculator’s size limit                   | Rejected Promise                                    |
| `REDIS_SLOT_INVALID_KEY`                                                                  | Slot calculator                | Route key cannot be converted to bytes                               | Rejected Promise                                    |
| `Redis Cluster node registry is closed.` / `REDIS_CLUSTER_REGISTRY_CLOSED`                | Registry                       | Selected node client is requested after registry closure             | Rejected Promise                                    |
| `Failed to connect to Redis Cluster node <id>: ...` / `REDIS_CLUSTER_NODE_CONNECT_FAILED` | Registry                       | Node client cannot become ready                                      | Rejected Promise                                    |
| `Redis <role> pool is closed.` / `REDIS_POOL_CLOSED`                                      | Connection pool                | Acquisition occurs after pool closure                                | Rejected Promise                                    |
| `Redis <role> pool acquisition was aborted.` / `REDIS_POOL_ABORTED`                       | Connection pool                | Signal is already aborted or aborts a queued waiter                  | Rejected Promise                                    |
| `Redis <role> pool waiter limit exceeded.` / `REDIS_POOL_WAITERS_EXCEEDED`                | Connection pool                | Queue reaches `maxWaiters`                                           | Rejected Promise                                    |
| `Redis <role> pool acquisition timed out after <ms>ms.` / `REDIS_POOL_ACQUIRE_TIMEOUT`    | Connection pool                | Queued acquisition exceeds its wait timeout                          | Rejected Promise                                    |
| `Failed to create Redis <role> pool resource: ...` / `REDIS_POOL_CREATE_FAILED`           | Connection pool                | Duplicate-client creation or connection fails                        | Rejected Promise                                    |
| Native `TypeError`                                                                        | Runtime                        | `withRole()` handler is not callable                                 | Rejected Promise after acquisition                  |
| Native `TypeError`                                                                        | Runtime                        | `forEachNode()` receives a truthy `roles` value without `includes()` | Rejected Promise                                    |
| Handler error                                                                             | Application                    | Role or node handler throws/rejects                                  | Passed through, subject to release behavior         |
| Redis server error                                                                        | Redis / standalone node client | Direct leased or per-node command fails                              | Rejected handler command; exact message is external |

---

# **25. Events and Observability**

The target does not emit dedicated events for:

```txt
role:acquired
role:released
role:dirty
node:iteration:start
node:iteration:complete
```

## **25.1 Node lifecycle events**

Node clients acquired by `forEachNode()` or role routing can still participate in the cluster’s forwarded registry events:

```txt
node:error
node:disconnect
node:reconnecting
```

The registry’s `node:ready` event is not forwarded by this cluster module.

## **25.2 Pool errors**

The default standalone node client can emit its own:

```txt
pool:error
```

event.

The cluster registry does not forward that event as a cluster-level event. Acquisition failures remain visible through the rejected `acquireRole()` or `withRole()` Promise.

## **25.3 Cluster metrics**

The cluster’s internal metrics object does not contain dedicated counters for:

```txt
role acquisitions
role releases
dirty leases
forEachNode calls
per-node handler failures
```

Role-pool state is maintained by each standalone node client. Delegated node health and snapshots can include that client’s pool state, but there is no dedicated cluster-wide role-pool aggregate in this target.

---

# **26. Resource Ownership and Cleanup**

## **26.1 Registry node clients**

Clients provided to:

```js
forEachNode(handler)
```

are registry-owned.

They remain in:

```js
cluster.registry.clients
```

until removed or until the registry closes.

Do not independently close them during ordinary iteration.

## **26.2 Role resources**

A role resource is owned by its selected node client’s `ConnectionPool`.

A clean release:

* Serves an existing waiter, or
* Returns the duplicate client to the idle pool.

A dirty release:

* Destroys the duplicate client.

## **26.3 Cluster shutdown path**

```txt
cluster.close(options)
        │
        ▼
registry.close(options)
        │
        ▼
close every registry-owned node client
        │
        ▼
node client closes all role pools
        │
        ▼
destroy idle and active role resources
```

The current registry waits with `Promise.allSettled()` while closing node clients. Each default node client closes its role pools before closing its main connection. 

## **26.4 Active leases during shutdown**

Pool shutdown destroys both idle and active resources.

A lease retained by application code can therefore reference a resource that cluster shutdown has already closed.

Application code should:

1. Finish or cancel role handlers.
2. Release manually owned leases.
3. Then await `cluster.close()`.

## **26.5 `disconnect()` and `destroy()`**

At the cluster layer:

```js
disconnect()
destroy()
```

start shutdown without returning or awaiting the `close()` Promise.

Do not use them when role-pool cleanup completion must be known before process exit.

---

# **27. Concurrency Characteristics**

## **27.1 Role acquisition**

Role pools permit concurrent leases up to the configured per-node, per-role maximum.

With defaults:

```txt
one selected node:
  blocking     up to 16 active resources
  transaction  up to 8 active resources
  monitor      up to 2 active resources
  topology     up to 2 active resources
```

A cluster with several masters can have a separate pool at each selected endpoint.

## **27.2 Role-pool waiting**

Once a pool reaches its maximum:

* Acquisitions queue.
* The oldest waiter is served first.
* The waiter list is bounded by `maxWaiters`.
* Timeout and abort apply to queued waiters.

## **27.3 `forEachNode()`**

Per-node handlers are strictly sequential.

There is no parallel fan-out in this public method.

For `N` selected nodes with handler durations:

```txt
T1, T2, ..., TN
```

the total duration is approximately the sum of node acquisition and handler durations rather than the maximum of them.

## **27.4 Topology changes during iteration**

`forEachNode()` creates an array from the topology node Map before the loop starts.

A topology replacement during execution does not add newly discovered nodes to that in-progress loop or remove node records already captured by it.

A later call uses the newer topology.

---

# **28. Performance Characteristics**

## **28.1 Role selection**

With a route key, acquisition performs:

* Key byte conversion and CRC16 slot calculation.
* Constant-index slot-route lookup in the current topology array.
* One topology-node Map lookup.
* One registry endpoint lookup.
* One node-client role-pool Map lookup.

The dominant cost for a newly created role resource is its standalone connection and bootstrap.

## **28.2 Pool reuse**

A reusable idle resource avoids creating and connecting another duplicate client.

Idle resources consume open-client and connection capacity until:

* Reused.
* Expired by the idle sweep.
* Marked invalid.
* Marked dirty on release.
* Closed with the pool.

## **28.3 Pool timers**

Each role pool with positive `idleTimeoutMs` creates one unreferenced sweep interval.

Large numbers of endpoints and role names can therefore produce multiple independent pools and sweep timers.

## **28.4 Sequential node iteration**

`forEachNode()` reduces concurrent load by processing one node at a time, but it can take longer than a parallel diagnostic fan-out.

The target offers no concurrency-tuning option for this method.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **29. Security and Operational Safety**

## **29.1 Direct node commands bypass cluster safeguards**

Commands sent through a role lease or `forEachNode()` client bypass the cluster coordinator’s:

* Key extraction.
* Slot consistency checks.
* Route-key validation against the actual command.
* Redirection retries.
* Replica-selection policy.
* Transient retry-safety gate.

Treat direct node clients as an advanced operational interface.

## **29.2 Route-key correctness**

The cluster calculates the slot from the supplied route key but does not inspect future commands issued through the lease.

An inconsistent route key can place the lease on the wrong master for the later command.

## **29.3 Connection-state mutation**

A handler can send commands that modify connection-local state.

The pool does not infer whether a successful handler left the resource reusable.

Use:

```js
lease.markDirty()
```

or:

```js
lease.release({
  destroy: true,
});
```

when the application knows that the resource should not return to the idle pool.

## **29.4 Handler references**

Do not expose role clients or leases outside the ownership scope that acquired them.

Do not expose registry-owned clients from `forEachNode()` as independently owned clients.

## **29.5 Node-wide commands**

`forEachNode()` can apply commands to every selected node.

A mutating handler can partially succeed before a later node fails. There is no cluster-wide transaction or rollback across handlers.

## **29.6 Authentication and command permissions**

Role duplicates inherit the selected node client’s connection configuration.

Actual Redis authentication, authorization, and command permission behavior belongs to the standalone connection and Redis server.

Commands such as administrative or monitoring operations can require server permissions. That behavior is external to this coordinator.

---

# **30. Confirmed Limitations**

| Limitation                                      | Current behavior                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Four dedicated role names only                  | Other strings reject with `REDIS_POOL_ROLE_INVALID`                           |
| Roles are labels, not commands                  | Acquisition does not send `MULTI`, `MONITOR`, or a topology command           |
| Master-only role placement                      | Read policy and replicas are ignored                                          |
| No route-key/command validation                 | Future leased commands are not checked against the acquisition key            |
| Role commands bypass cluster routing            | No automatic slot selection after lease acquisition                           |
| No MOVED/ASK recovery inside handlers           | Direct standalone commands expose their own failures                          |
| No cluster transient retry loop inside handlers | Retry coordination belongs to ordinary cluster commands                       |
| Role pools are per endpoint                     | The cluster has no single global transaction or blocking pool                 |
| First pool configuration is retained            | Later `options.pool` changes do not rebuild an existing node-role pool        |
| `timeoutMs` is not a total acquisition deadline | It governs queued pool waiting                                                |
| Signal does not cancel new resource creation    | It handles pre-abort and queued waiters                                       |
| Acquisition timeout is not command timeout      | Commands require their own timeout options                                    |
| `acquireTimeoutMs` is not mapped                | Use top-level `timeoutMs` or `pool.acquireTimeoutMs`                          |
| Manual leases require explicit release          | No automatic cleanup from `acquireRole()`                                     |
| Dirty marking is application-directed           | The pool does not infer every unsafe connection state                         |
| `withRole()` lacks explicit handler validation  | A non-callable value fails after acquisition                                  |
| Release failure propagates                      | A `finally` release rejection can replace the handler settlement              |
| Do not retain handler client                    | It can be reused or destroyed immediately after release                       |
| `forEachNode()` defaults to masters             | Replicas require an explicit topology-role filter                             |
| Topology roles differ from pool roles           | `transaction` is not a valid node-role filter                                 |
| `options.roles` is not validated                | Supply an array exposing `includes()`                                         |
| Node iteration is sequential                    | No concurrency option is implemented                                          |
| Iteration stops on first failure                | No built-in `allSettled` mode                                                 |
| No node-health filter                           | Failed-health topology nodes can be included                                  |
| No automatic client cleanup per node            | Registry clients remain open until registry cleanup                           |
| Topology snapshot is fixed per call             | Mid-loop topology changes do not alter the current node list                  |
| No dedicated role or iteration events           | Promise settlement is the main operation signal                               |
| No dedicated cluster role metrics               | Pool state belongs to delegated node clients                                  |
| Custom client factories can change semantics    | Default lease and pool behavior depends on the default `RawNodeRedis` factory |
| Cluster `disconnect()` is fire-and-forget       | It does not establish that role resources have finished closing               |

---

# **31. Chapter Summary**

Dedicated roles provide connection-affine access to one selected master:

```txt
role + optional route key
          │
          ▼
select slot master or round-robin master
          │
          ▼
acquire selected node client
          │
          ▼
acquire per-node, per-role pooled duplicate
          │
          ▼
use ConnectionLease
          │
          ├─ clean release ─► waiter or idle pool
          └─ dirty release ─► destroy resource
```

The defining role rules are:

* Only `transaction`, `blocking`, `monitor`, and `topology` are accepted.
* Role acquisition always selects a master.
* `routeKey` has precedence over `routeBy`.
* Without a route key, one known master is selected by round-robin.
* Role acquisition does not execute a Redis application command.
* A leased client is standalone and does not perform cluster routing for later commands.
* `acquireRole()` requires manual release.
* `withRole()` always attempts release and can mark the lease dirty after handler failure.
* Pool resources are scoped by endpoint and role.
* Default pool maxima are `16` for blocking, `8` for transaction, and `2` for monitor or topology.
* Pool configuration is established when that node-role pool is first created.

Per-node iteration follows a separate model:

```txt
current topology nodes
        │
        ▼
filter master / replica roles
        │
        ▼
sequential registry acquisition
        │
        ▼
await handler(client, node)
        │
        ▼
ordered results
```

The defining iteration rules are:

* Masters are selected by default.
* `options.roles` refers to topology roles, not dedicated connection roles.
* Topology nodes are visited sequentially.
* Missing node clients are created on demand.
* Replica clients are configured for read-only bootstrap.
* No health filter, concurrency option, or all-settled mode is implemented.
* Direct per-node commands bypass cluster redirection and retry coordination.
* Registry clients and role pools remain owned by the cluster’s node-client infrastructure.
* Awaited `cluster.close()` is the coordinated cleanup boundary.

Reply: “Begin Chapter 11” to continue.
