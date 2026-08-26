# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 12 — Duplicate Clients, Dedicated Roles, Connection Pools, Namespaces, Codecs, and Tracking Cache**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/features/codecs/index.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/utils/keyspec.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/core/connection.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/commands/metadata.js`, `src/redis/public/errors.js`, `src/redis/skins/ioredis/adapter.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Integration Overview**

`RawNodeRedis` can create independent duplicate clients, lazily allocate connection-role pools, return exclusive connection leases, prefix Redis keys through namespace wrappers, encode and decode application values through codec wrappers, and maintain a bounded local cache driven by Redis client-tracking invalidation pushes.

These features solve different ownership problems:

```txt
duplicate()
    └─► independent full client lifecycle

acquireRole() / withRole()
    └─► pooled, connected duplicate client

namespace()
    └─► command-key rewriting over an existing client

withCodec()
    └─► value transformation over an existing client or wrapper

trackingCache()
    └─► bounded local cache over the main command connection
```

Only duplicates and role-pool resources create new `RawNodeRedis` instances. Namespace and codec wrappers own no socket. The tracking cache uses the existing main connection and does not create an additional Redis connection.

---

# **2. What Problem Does This Layer Solve?**

## **2.1 Challenge 1 — Connection-scoped workloads need isolation**

Blocking commands, transactions, monitoring, and other stateful workloads can interfere with unrelated traffic when they share one Redis connection.

A blocking command can delay later replies. Transaction commands must retain connection affinity. Connection-scoped commands can leave a socket in a state that should not be returned to general command use.

Role pools address this by creating separately connected duplicate clients and lending them through `ConnectionLease` objects.

## **2.2 Challenge 2 — Dedicated clients should not recursively create more role pools**

A client borrowed from the blocking pool should not route another blocking command into a second blocking pool.

`duplicate()` forces these features off on the new client:

```txt
roles.enabled = false
publisher.enabled = false
```

Role-pool clients therefore execute directly through their own main connection.

## **2.3 Challenge 3 — Pool capacity and waiting require bounded state**

A connection pool needs to control:

* Maximum connection count.
* Idle connection reuse.
* Concurrent borrowers.
* Waiting-borrower count.
* Acquisition timeouts.
* Aborted acquisition.
* Idle-resource retirement.
* Invalid-resource destruction.
* Parent-client shutdown.

`ConnectionPool` provides those controls and returns an explicit lease whose release determines whether the client is reused or destroyed.

## **2.4 Challenge 4 — Applications need deterministic key partitioning**

Multi-tenant and modular applications frequently need every Redis key to carry a consistent prefix.

`RedisNamespaceClient` rewrites command arguments identified as Redis keys. It can also insert a Redis hash tag into generated keys so related keys share the same visible hash-tag component.

## **2.5 Challenge 5 — Redis values need application-level conversion**

The base client returns parser-shaped values, with bulk replies normally represented as Buffers.

`RedisCodecClient` adds application-level value encoding and decoding without changing the underlying client’s transport. Built-in codecs cover:

* Strings.
* Buffers.
* JSON with tagged BigInt, Buffer, Date, Map, and Set values.
* Numbers.

## **2.6 Challenge 6 — Repeated reads should not always reach Redis**

`ClientTrackingCache` provides:

* Bounded entries and estimated bytes.
* Optional local TTL.
* Access-order cache refresh on `get()`.
* Coalescing of concurrent loaders.
* A Redis-aware `getRedis()` path.
* Invalidation from `tracking:invalidate` events.
* Snapshot metrics.

It does not intercept ordinary `get()` calls automatically. Applications opt into caching by using the cache object.

## **2.7 How the current client addresses these concerns**

| Concern                     | Current mechanism                                             |
| --------------------------- | ------------------------------------------------------------- |
| Independent Redis lifecycle | `duplicate()`                                                 |
| Exclusive role client       | `acquireRole()`                                               |
| Automatic lease cleanup     | `withRole()`                                                  |
| Blocking-command isolation  | Automatic `blocking` role dispatch when roles are enabled     |
| Transaction affinity        | `TransactionChain` can acquire the `transaction` role         |
| Key prefixing               | `RedisNamespaceClient`                                        |
| Key-spec enforcement        | `getCommandKeyIndexes()`                                      |
| Value serialization         | `RedisCodecClient` and `codecs`                               |
| Local read coalescing       | `ClientTrackingCache.remember()`                              |
| Tracked Redis reads         | `ClientTrackingCache.getRedis()`                              |
| Server invalidation         | RESP3 `tracking:invalidate` push integration                  |
| Parent-owned cleanup        | Role pools and tracking cache are closed by the parent client |

---

# **3. Public Surface and Classification**

| Surface                            | Classification                                 | Return                                 | Purpose                                                                  |
| ---------------------------------- | ---------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ |
| `duplicate(overrides)`             | Public instance API                            | New `RawNodeRedis`-compatible instance | Create an independent client from stored normalized options              |
| `acquireRole(role, options)`       | Public instance API                            | `Promise<ConnectionLease>`             | Acquire one connected role client                                        |
| `withRole(role, handler, options)` | Public instance API                            | Promise for handler result             | Acquire, use, and release a role client                                  |
| `blockingClient(options)`          | Public instance API                            | `Promise<ConnectionLease>`             | Acquire from the `blocking` pool                                         |
| `transactionClient(options)`       | Public instance API                            | `Promise<ConnectionLease>`             | Acquire from the `transaction` pool                                      |
| `monitorClient(options)`           | Public instance API                            | `Promise<ConnectionLease>`             | Acquire from the `monitor` pool                                          |
| `publisherClient(options)`         | Public instance API                            | Duplicate client                       | Intended publisher-oriented duplicate; current mismatch documented below |
| `subscriberClient(options)`        | Public instance API                            | Duplicate client                       | Create a caller-owned client intended for subscription use               |
| `namespace(prefix, options)`       | Public instance API                            | `RedisNamespaceClient`                 | Prefix command keys                                                      |
| `withCodec(codec)`                 | Public instance API                            | `RedisCodecClient`                     | Encode and decode values                                                 |
| `trackingCache(options)`           | Public instance API                            | `ClientTrackingCache`                  | Return or lazily create the client-owned cache                           |
| `ConnectionPool`                   | Package-public export                          | Pool instance                          | General connection-resource pool                                         |
| `ConnectionLease`                  | Package-public export and public-by-return API | Lease                                  | Own one active pool resource                                             |
| `RedisNamespaceClient`             | Package-public export and public-by-return API | Wrapper                                | Key-prefixed client surface                                              |
| `RedisCodecClient`                 | Package-public export and public-by-return API | Wrapper                                | Value-coded client surface                                               |
| `codecs`                           | Package-public export                          | Codec registry/factory                 | Built-in codecs                                                          |
| `ClientTrackingCache`              | Package-public export and public-by-return API | Cache                                  | Local tracked-value cache                                                |
| `_poolFor()`                       | 🔒 Internal machinery                          | `ConnectionPool`                       | Create or retrieve a role pool                                           |
| `_rolePools`                       | 🔒 Internal machinery                          | `Map`                                  | Parent-owned role-pool registry                                          |
| `_trackingCache`                   | 🔒 Internal machinery                          | Cache or `null`                        | Parent-owned cache reference                                             |

The package root re-exports `ConnectionPool`, `ConnectionLease`, `RedisNamespaceClient`, `RedisCodecClient`, `codecs`, and `ClientTrackingCache`.

---

# **4. Mental Model**

```txt
                           RawNodeRedis
                                │
          ┌─────────────────────┼─────────────────────┐
          │                     │                     │
          ▼                     ▼                     ▼
     duplicate()          role-pool map         wrapper/cache APIs
          │                     │                     │
          ▼                     ▼          ┌──────────┼───────────┐
 independent client      ConnectionPool     │          │           │
 full constructor              │             ▼          ▼           ▼
 main connection               ▼         namespace   codec      tracking cache
 own pending queue       connected duplicate  │          │           │
 own managers                  │              │          │           │
 own cleanup                   ▼              └────┬─────┘           │
                        ConnectionLease             │                 │
                              │                     ▼                 ▼
                              ▼              existing client      main connection
                     lease.client/resource    command path       + invalidation push
```

The wrappers are composable:

```txt
RawNodeRedis
    │
    ▼
namespace("tenant", { hashTag: "42" })
    │
    ▼
RedisNamespaceClient
    │
    ▼
withCodec(codecs.json())
    │
    ▼
RedisCodecClient
    │
    ▼
encoded value + prefixed command key
    │
    ▼
RawNodeRedis.sendCommand()
```

---

# **5. `duplicate()`**

## **5.1 Signature**

```js
duplicate(overrides = {}): RawNodeRedis
```

The concrete result is constructed through:

```js
new this.constructor(options)
```

A standalone `IoRedisAdapter` therefore produces another adapter instance because the adapter inherits `RawNodeRedis` without replacing the constructor.

## **5.2 Return and lifecycle**

`duplicate()` is synchronous.

It returns a new client instance. It does not return a Promise and does not wait for readiness.

By default, the duplicate is configured as:

```txt
autoConnect = false
lazyConnect = true
roles.enabled = false
publisher.enabled = false
```

Call `connect()` or `connectAsync()` before using its main command connection.

To make a duplicate auto-connect during construction, both conditions must be overridden:

```js
const duplicate = redis.duplicate({
  autoConnect: true,
  lazyConnect: false,
});
```

Setting only `autoConnect: true` leaves the duplicate’s computed `lazyConnect` default at `true`, so automatic connection remains suppressed.

## **5.3 Option precedence**

The method builds the duplicate options in this order:

```txt
stored normalized parent options
        │
        ▼
top-level overrides
        │
        ▼
forced role configuration
        │
        ▼
forced publisher configuration
        │
        ▼
duplicate auto/lazy defaults
        │
        ▼
name override or inherited name
```

| Option group              | Current duplicate behavior                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Ordinary top-level fields | `overrides` replaces the parent’s stored value                                                                   |
| `roles`                   | Parent role settings are copied, then `enabled` is forced to `false`; `overrides.roles` is not retained          |
| `publisher`               | Parent publisher settings are copied, then `enabled` is forced to `false`; `overrides.publisher` is not retained |
| `autoConnect`             | Uses `overrides.autoConnect`, otherwise `false`                                                                  |
| `lazyConnect`             | Uses `overrides.lazyConnect`, otherwise `true`                                                                   |
| `name`                    | Uses a truthy `overrides.name`, otherwise the parent’s stored name                                               |
| Constructor class         | Uses `this.constructor`                                                                                          |

An empty string, `null`, or `undefined` cannot clear an inherited client name through this method because name selection uses:

```js
overrides.name || this.options.name
```

## **5.4 What is inherited**

The new constructor receives the parent’s stored normalized options, subject to overrides and the forced role/publisher settings.

This can include:

* Endpoint configuration.
* TLS and credential fields.
* Database.
* Protocol.
* Profile.
* Reconnect policy.
* Command timeout policy.
* Observability settings.
* Tracking settings.
* Script, Stream, Function, and primitive configuration.
* Pub/Sub configuration.
* JSON stringify configuration.

> **Sensitive configuration**
>
> The duplicate receives credential-bearing options when the parent has them. Do not log duplicate construction options without redaction.

## **5.5 What is not copied**

`duplicate()` creates a new runtime graph. It does not copy the parent’s:

| Parent runtime state                | Copied? |
| ----------------------------------- | ------: |
| Event listeners                     |      No |
| Main connection/socket              |      No |
| Pending command tickets             |      No |
| Offline or write queues             |      No |
| Metrics history                     |      No |
| Role pools                          |      No |
| Publisher connection                |      No |
| Pub/Sub handles or subscriptions    |      No |
| Tracking-cache entries              |      No |
| JSON worker pool                    |      No |
| Custom ScriptManager definitions    |      No |
| Registered Redis Function libraries |      No |
| Active Stream consumer controllers  |      No |
| Transaction or key-chain objects    |      No |

The duplicate constructs fresh managers. `RedisPrimitives` therefore registers its built-in scripts again, but custom definitions stored in the parent’s managers are not cloned.

## **5.6 Stored options versus live connection state**

The method copies:

```js
this.options
```

It does not read the main connection’s current mutable endpoint state.

A lower-level endpoint change applied only to `client.connection.options` is not automatically reflected in a later base-client duplicate.

## **5.7 Example — Independent duplicate**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  name: 'orders',
});

redis.on('error', (error) => {
  console.error('Parent Redis error:', error);
});

const duplicate = redis.duplicate({
  name: 'orders:maintenance',
});

duplicate.on('error', (error) => {
  console.error('Duplicate Redis error:', error);
});

try {
  await Promise.all([
    redis.connectAsync({
      timeoutMs: 5_000,
    }),
    duplicate.connectAsync({
      timeoutMs: 5_000,
    }),
  ]);

  const [parentReply, duplicateReply] = await Promise.all([
    redis.sendCommand(['PING']),
    duplicate.sendCommand(['PING']),
  ]);

  console.log({
    parentReply,
    duplicateReply,
    separateConnections:
      redis.connection !== duplicate.connection,
  });
} finally {
  await Promise.allSettled([
    duplicate.close({
      drain: true,
      timeoutMs: 5_000,
    }),
    redis.close({
      drain: true,
      timeoutMs: 5_000,
    }),
  ]);
}
```

### **Behavior**

* Each client owns a separate main connection.
* Each client owns a separate pending-reply queue.
* Closing one does not close the other.
* The duplicate must be cleaned up explicitly because it is not registered in the parent’s role-pool map.

---

# **6. Role-Pool Architecture**

Role pools are created lazily.

Constructing `RawNodeRedis` creates only:

```js
this._rolePools = new Map();
```

A `ConnectionPool` appears when a role is first requested.

```txt
acquireRole(role)
       │
       ▼
_poolFor(role)
       │
       ├─ existing pool ─► reuse it
       │
       └─ no pool
             │
             ▼
        new ConnectionPool
             │
             ▼
          factory()
             │
             ├─► duplicate()
             ├─► manual/lazy client
             ├─► publisher disabled
             ├─► nested roles disabled
             └─► connectAsync()
                       │
                       ▼
                connected resource
                       │
                       ▼
                ConnectionLease
```

## **6.1 Roles are local pool names**

A role is converted through:

```js
String(role || 'general')
```

There is no role-name allowlist.

Source-defined convenience roles are:

```txt
blocking
transaction
monitor
```

Configuration also defines an enterprise `topology` role. Arbitrary role names use the generic fallback settings unless overridden under:

```js
options.roles[role]
```

A role name does not send a Redis command and does not independently change the server-side connection mode.

## **6.2 `roles.enabled` controls automatic use, not explicit acquisition**

The client checks:

```js
options.roles.enabled === true
```

before automatically routing a blocking `sendCommand()` call to the blocking pool.

`TransactionChain` similarly declines automatic transaction isolation when roles are disabled.

Direct calls remain available regardless:

```js
await redis.acquireRole('blocking');
await redis.withRole('custom', handler);
```

Therefore:

```txt
roles.enabled = false
```

means automatic role routing is disabled. It does not make `acquireRole()` unavailable.

## **6.3 Computed role defaults**

The client’s internal fallback is:

| Role           | `min` | `max` | Acquisition timeout | Idle timeout | Default waiter limit |
| -------------- | ----: | ----: | ------------------: | -----------: | -------------------: |
| `blocking`     |   `0` |  `16` |            `5000ms` |    `30000ms` |               `2048` |
| `transaction`  |   `0` |   `8` |            `5000ms` |    `30000ms` |               `2048` |
| Any other role |   `0` |   `2` |            `5000ms` |    `30000ms` |               `2048` |

The enterprise profile supplies more specific settings:

| Enterprise role | `min` | `max` | Acquisition timeout | Idle timeout | Maximum waiters |
| --------------- | ----: | ----: | ------------------: | -----------: | --------------: |
| `transaction`   |   `0` |   `8` |            `5000ms` |    `30000ms` |          `2048` |
| `blocking`      |   `0` |  `16` |            `5000ms` |    `30000ms` |          `4096` |
| `monitor`       |   `0` |   `1` |            `5000ms` |    `30000ms` |            `32` |
| `topology`      |   `0` |   `2` |            `5000ms` |    `30000ms` |           `128` |

Precedence for the first creation of a role pool is:

```txt
client fallback
      │
      ▼
options.roles[role]
      │
      ▼
options.pool supplied by the first acquireRole()/withRole() call
```

## **6.4 First creation wins**

Once `_rolePools` contains a role, later pool overrides for that role are ignored.

```js
const first = await redis.acquireRole('blocking', {
  pool: {
    max: 4,
  },
});

await first.release();

const second = await redis.acquireRole('blocking', {
  pool: {
    max: 20,
  },
});
```

The existing pool remains configured with the first effective maximum.

## **6.5 Role-pool resource names**

When the parent has a client name, role duplicates receive:

```txt
<parent-name>:<role>
```

For example:

```txt
orders:blocking
orders:transaction
```

No name is synthesized when the parent has no name.

## **6.6 Socket count**

Each pool resource is a connected duplicate with its own main connection.

For a role with:

```txt
max = 16
```

that role can own up to 16 connected duplicate clients.

Several roles can coexist:

```txt
1 parent main connection
+ up to 16 blocking clients
+ up to 8 transaction clients
+ up to 1 enterprise monitor client
+ custom-role clients
```

Optional publisher, Pub/Sub, and topology-owned connections can add to the total.

---

# **7. Role-Pool Options**

## **7.1 Acquisition options**

| Option           | Consumed by                     | Meaning                                                          |
| ---------------- | ------------------------------- | ---------------------------------------------------------------- |
| `timeoutMs`      | `ConnectionPool.acquire()`      | Maximum time spent waiting after the pool is already at capacity |
| `signal`         | `ConnectionPool.acquire()`      | Aborts waiter-queue acquisition                                  |
| `pool`           | `RawNodeRedis._poolFor()`       | Pool configuration used only on first creation                   |
| `destroyOnError` | `ConnectionPool.withResource()` | Mark the lease dirty when the handler rejects                    |
| Other fields     | Base pool                       | Ignored unless the pool implementation explicitly reads them     |

> **Timeout boundary**
>
> `timeoutMs` does not bound creation of a new resource while pool capacity remains. New-resource connection is controlled separately by `pool.connectTimeoutMs` or the parent’s `connectTimeout`.

## **7.2 Pool configuration**

| `options.pool` field |                    Default | Meaning                                              |
| -------------------- | -------------------------: | ---------------------------------------------------- |
| `min`                |                        `0` | Minimum retained resources after warm/sweep activity |
| `max`                |             Role-dependent | Maximum idle, active, and creating resources         |
| `acquireTimeoutMs`   |                   `5000ms` | Default waiter timeout                               |
| `idleTimeoutMs`      |                  `30000ms` | Idle-retirement age; zero disables sweeping          |
| `maxWaiters`         | `2048` or profile override | Maximum queued borrowers                             |
| `connectTimeoutMs`   |    Parent `connectTimeout` | Timeout supplied to role-client `connectAsync()`     |
| `validator`          |   Resource readiness check | Determines whether a client can be reused            |
| `destroyer`          |  Close/disconnect resource | Controls resource destruction                        |

The role-pool client always supplies its own:

```txt
name
factory
```

A `pool.name` or `pool.factory` override cannot replace the client-owned values because they are assigned after the override object is spread.

## **7.3 Acquisition timeout does not cancel client creation**

When the pool has room, `acquire()` awaits the resource factory directly.

During that path:

* `options.timeoutMs` is not used.
* `options.signal` is checked before creation but is not passed into `connectAsync()`.
* An abort occurring during resource creation does not cancel that creation.

The resource connection has its own connect timeout.

## **7.4 Failed factory cleanup boundary**

The role factory creates a duplicate and then awaits `duplicate.connectAsync()`.

If that wait rejects, current factory code does not explicitly close or disconnect the newly created duplicate before propagating `REDIS_POOL_CREATE_FAILED`.

Because a rejected `connectAsync()` wait does not necessarily cancel reconnect activity, a failed role-client creation can leave an untracked client continuing its lower-level lifecycle.

---

# **8. `ConnectionLease`**

`acquireRole()` returns a `ConnectionLease`.

## **8.1 Public-by-return shape**

| Member                    | Kind             | Meaning                                          |
| ------------------------- | ---------------- | ------------------------------------------------ |
| `id`                      | Number           | Process-local lease ID                           |
| `pool`                    | `ConnectionPool` | Owning pool                                      |
| `resource`                | Resource         | Borrowed connected duplicate                     |
| `client`                  | Getter           | Alias of `resource`                              |
| `role`                    | String           | Pool role/name                                   |
| `acquiredAt`              | Timestamp        | Lease creation time                              |
| `releasedAt`              | Timestamp        | Release time, initially `0`                      |
| `released`                | Boolean          | Whether release has been initiated               |
| `dirty`                   | Boolean          | Whether release should destroy the resource      |
| `markDirty()`             | Method           | Mark resource for destruction; returns the lease |
| `release(options)`        | Async method     | Return or destroy the resource                   |
| `[Symbol.asyncDispose]()` | Async method     | Delegate to `release()`                          |

## **8.2 Release behavior**

```js
await lease.release();
```

A clean, valid, ready client is:

* Handed directly to the oldest waiter, or
* Added to the idle resource stack.

A resource is destroyed when:

* The pool has closed.
* `release({ destroy: true })` is used.
* `lease.markDirty()` was called.
* The pool validator rejects the resource.

Release is locally idempotent:

```js
await lease.release();
await lease.release(); // returns without another pool release
```

The lease marks itself released before awaiting the pool operation. A release failure cannot be retried with the same lease object.

## **8.3 Explicit resource management**

`ConnectionLease` implements `Symbol.asyncDispose`.

Use of `await using` syntax depends on the deployed Node.js runtime’s explicit-resource-management syntax support. A `try/finally` release remains portable across the package’s declared Node.js range.

---

# **9. `acquireRole()`**

## **9.1 Signature**

```js
acquireRole(
  role,
  options = {},
): Promise<ConnectionLease>
```

The returned lease contains a ready duplicate client when acquisition succeeds.

## **9.2 Resource reuse order**

The pool:

1. Pops idle resources from the end of its idle array.
2. Validates each resource.
3. Reuses the first valid resource.
4. Destroys invalid idle resources.
5. Creates a resource when below `max`.
6. Queues the borrower when at capacity.
7. Rejects when the waiter limit has been reached.

Idle reuse is therefore last-in, first-out.

## **9.3 Errors**

All pool-acquisition failures are Promise rejections because `acquire()` is async.

```js
try {
  const lease = await redis.acquireRole('blocking');
} catch (error) {
  console.error(error.code);
}
```

## **9.4 Example — Manual role lease**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

let lease;

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  lease = await redis.transactionClient({
    timeoutMs: 5_000,
  });

  const pong = await lease.client.sendCommand(['PING'], {
    dedicated: false,
    role: 'transaction',
  });

  console.log({
    role: lease.role,
    pong,
  });
} finally {
  await lease?.release().catch(() => {});

  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* `transactionClient()` returns a lease, not the client directly.
* Acquiring the lease does not send `MULTI`.
* The leased client has its own connection and pending queue.
* The caller owns lease release.

---

# **10. `withRole()`**

## **10.1 Signature**

```js
withRole(
  role,
  handler,
  options = {},
): Promise<unknown>
```

The handler receives:

```js
handler(client, lease)
```

`withRole()`:

1. Creates or retrieves the role pool.
2. Acquires a lease.
3. Awaits the handler.
4. Optionally marks the lease dirty after a handler error.
5. Releases the lease in `finally`.
6. Returns the handler result.

## **10.2 Handler validation**

A non-function handler throws synchronously:

```txt
TypeError: withRole(role, handler) expects a function.
```

## **10.3 `destroyOnError`**

```js
{
  destroyOnError: true,
}
```

causes a handler rejection to mark the lease dirty before release.

This is useful when an error may have left the resource in an unsuitable state, including:

* An ambiguous timeout.
* A partially completed connection-scoped operation.
* A command that changes connection mode.
* Application-detected protocol state that should not be reused.

## **10.4 Example — Isolated blocking command**

> **Prerequisite**
>
> Redis blocking-list behavior is ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['DEL', 'jobs:{worker-1}']);

  const result = await redis.withRole(
    'blocking',
    async (client) => client.sendCommand(
      ['BLPOP', 'jobs:{worker-1}', '1'],
      {
        dedicated: false,
        role: 'blocking',
        timeoutMs: 2_000,
      },
    ),
    {
      timeoutMs: 5_000,
      destroyOnError: true,
    },
  );

  console.log(result);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Timeout distinction**

The two timeout values control different stages:

```txt
withRole options.timeoutMs
    └─► wait for an available pool resource

sendCommand options.timeoutMs
    └─► command ticket after a role client is acquired
```

---

# **11. Role Convenience Methods**

| Method                       | Return                     | What it does                                  | What it does not do                                               |
| ---------------------------- | -------------------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| `blockingClient(options)`    | `Promise<ConnectionLease>` | Acquire the `blocking` role                   | Does not send a blocking command                                  |
| `transactionClient(options)` | `Promise<ConnectionLease>` | Acquire the `transaction` role                | Does not send `MULTI`                                             |
| `monitorClient(options)`     | `Promise<ConnectionLease>` | Acquire the `monitor` role                    | Does not send `MONITOR` or implement monitor-stream dispatch      |
| `publisherClient(options)`   | Duplicate client           | Calls `duplicate()` with a publisher override | Current duplicate precedence prevents publisher enablement        |
| `subscriberClient(options)`  | Duplicate client           | Returns a duplicate with publisher disabled   | Does not open a subscriber socket until a subscription is created |

## **11.1 Blocking-role automation**

The normal command path automatically uses the blocking role only when:

```txt
command metadata says blocking
roles.enabled is true
options.dedicated is not false
options.role is not "blocking"
```

The automatic path uses:

```js
withRole('blocking', ...)
```

without `destroyOnError: true`.

A timed-out blocking command can therefore return a still-ready role client to the idle pool even when the role client retains an outstanding tombstone or Redis remains blocked on that command. Explicit `withRole()` callers can select `destroyOnError: true`.

## **11.2 Transaction-role automation**

`TransactionChain` uses the transaction role when:

* Transaction isolation is enabled.
* The client exposes `acquireRole()`.
* `client.options.roles.enabled` is not false.

On transaction execution failure, the transaction chain can mark the lease dirty and destroy it under its default error policy.

## **11.3 Monitor-role boundary**

`monitorClient()` only acquires a role resource.

The current client does not provide:

* A monitor-line controller.
* A separate monitor message event.
* Special demultiplexing of an ongoing `MONITOR` stream.
* Automatic destruction after entering monitor mode.

A caller that sends a connection-scoped command should destroy or dirty the lease rather than returning the altered connection for reuse.

```js
const lease = await redis.monitorClient();

try {
  // Connection-scoped work...
} finally {
  await lease.release({
    destroy: true,
  });
}
```

## **11.4 `publisherClient()` integration mismatch**

> **Code/Integration Mismatch**
>
> `publisherClient()` calls:
>
> ```js
> this.duplicate({
>   ...options,
>   publisher: {
>     enabled: true,
>     useForPublish: true,
>   },
> });
> ```
>
> However, `duplicate()` assigns its own publisher object after applying overrides and forces:
>
> ```txt
> publisher.enabled = false
> ```
>
> The returned duplicate therefore has no dedicated publisher connection under the current source.

Consequences:

* `publish()` uses its normal main connection.
* `publishFast()` throws `REDIS_PUBLISHER_NOT_READY`.
* `snapshot().publisher.enabled` is false.
* The returned duplicate is still caller-owned and must be closed.

Create a separately configured client through the public constructor or factory when a dedicated publisher connection is required.

## **11.5 `subscriberClient()` behavior**

`subscriberClient()` returns a regular manual/lazy duplicate whose publisher is disabled.

Its Pub/Sub manager remains available. Calling:

```js
subscriber.subscribe(...)
```

creates the required subscriber connection lazily.

The method does not set a special client role or pre-connect a subscriber socket.

---

# **12. Connection-Pool Lifecycle**

## **12.1 Pool state**

A pool owns:

```txt
idle resource array
active resource Set
waiter array
creating counter
optional idle-sweep timer
statistics
closed flag
```

Its reported size is:

```txt
idle + active + creating
```

## **12.2 Minimum warming**

When `min > 0`, the pool schedules `_warm()` in a microtask.

Warming begins only after the role pool itself has been created. Configuring a positive minimum does not create role connections during the parent `RawNodeRedis` constructor.

A background warm failure emits the pool’s `error` event. The client forwards that event as:

```txt
pool:error
```

## **12.3 Idle sweeping**

When `idleTimeoutMs > 0`, the pool starts an interval whose period is:

```txt
min(idleTimeoutMs, 10000ms)
```

The interval is unreferenced.

A sweep:

1. Identifies idle resources older than the cutoff.
2. Preserves enough resources to satisfy `min`.
3. Destroys excess expired resources.
4. Warms the pool back to `min` if necessary.

## **12.4 Waiter handoff**

When a resource is released and a waiter exists, the resource is leased directly to the oldest waiter instead of entering the idle array.

Waiter order is FIFO.

## **12.5 Validation**

The client’s default pool validator considers a resource valid when:

```js
resource.isReady?.() === true ||
resource.ready === true
```

It does not inspect:

* Pending command count.
* Timeout tombstones.
* Transaction state.
* Monitor mode.
* Selected database changes.
* Other connection-scoped mutations.

Applications that leave a connection in altered state must mark the lease dirty or destroy it explicitly.

## **12.6 Pool close**

`ConnectionPool.close()`:

1. Marks the pool closed.
2. Stops the sweep timer.
3. Rejects every waiter with `REDIS_POOL_CLOSED`.
4. Removes all idle and active resources.
5. Destroys resources with bounded cleanup concurrency.
6. Leaves the pool permanently closed.

Active resources are destroyed even when a handler still holds their lease.

A later lease release finds that the resource is no longer active and performs no pool reinsertion.

## **12.7 Parent-client cleanup**

During graceful `RawNodeRedis.close()`:

```txt
Pub/Sub cleanup
      │
      ▼
close every role pool with Promise.allSettled()
      │
      ▼
clear _rolePools
      │
      ▼
close tracking cache
```

During hard `disconnect()`:

```txt
start pool.close() without awaiting
      │
      ▼
clear _rolePools immediately
```

## **12.8 Ignored `force` integration option**

> **Code/Integration Mismatch**
>
> The parent calls:
>
> ```js
> pool.close({ force: true })
> ```
>
> on hard cleanup and supplies a computed `force` value during graceful cleanup.
>
> The current `ConnectionPool.close()` implementation does not read `options.force`. It always invokes the pool’s configured destroyer.

The hard parent path remains non-awaited even though pool resource cleanup can continue asynchronously.

---

# **13. Pool Events**

## **13.1 Client-forwarded event**

| Event        | Payload           | When it fires             | Listener behavior                            | Notes                                                |
| ------------ | ----------------- | ------------------------- | -------------------------------------------- | ---------------------------------------------------- |
| `pool:error` | `{ role, error }` | A role pool emits `error` | `_emitSafe()` suppresses listener exceptions | Current pool emits this for background warm failures |

A resource-creation failure awaited by `acquireRole()` rejects that acquisition with `REDIS_POOL_CREATE_FAILED`; it is not necessarily emitted as `pool:error`.

## **13.2 Direct pool events**

A package-public `ConnectionPool` emits:

| Event     | Payload  | When it fires                        |
| --------- | -------- | ------------------------------------ |
| `create`  | Resource | Factory creates a resource           |
| `destroy` | Resource | Destroyer completes or rejects       |
| `error`   | Error    | Background warming reports a failure |

The parent client does not forward `create` or `destroy`.

A lease exposes its pool through `lease.pool`, but direct pool mutation should be undertaken only with full ownership awareness.

---

# **14. Pool Error Inventory**

| Error / Code                                             | Trigger                                              | Delivery                                |
| -------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------- |
| `REDIS_POOL_CLOSED`                                      | Acquire after close, or pool closes existing waiters | Rejected Promise                        |
| `REDIS_POOL_ABORTED`                                     | Signal is pre-aborted or aborts a waiting borrower   | Rejected Promise                        |
| `REDIS_POOL_WAITERS_EXCEEDED`                            | Waiter count reaches `maxWaiters`                    | Rejected Promise                        |
| `REDIS_POOL_ACQUIRE_TIMEOUT`                             | A queued borrower exceeds its waiter timeout         | Rejected Promise                        |
| `REDIS_POOL_CREATE_FAILED`                               | Duplicate creation or connection fails               | Rejected Promise with original cause    |
| `TypeError: withRole(role, handler) expects a function.` | `withRole()` receives a non-function                 | Synchronous throw                       |
| Custom validator error                                   | Validator throws                                     | Passed through from the pool operation  |
| Custom destroyer error                                   | Resource destruction rejects                         | Can reject release or direct pool close |

Pool acquisition errors are not Redis server replies. They describe local resource ownership.

---

# **15. `namespace()` and `RedisNamespaceClient`**

## **15.1 Signature**

```js
namespace(
  prefix,
  options = {},
): RedisNamespaceClient
```

The wrapper holds the existing client and rewrites command arguments identified as Redis keys.

It creates no socket, queue, timer, or worker.

## **15.2 Namespace options**

| Option        | Type                    |     Default | Meaning                                                 |
| ------------- | ----------------------- | ----------: | ------------------------------------------------------- |
| `separator`   | String-compatible       |         `:` | Separator between tag, prefix, child namespace, and key |
| `hashTag`     | `true`, value, or falsy |    Disabled | Insert `{hashTag}` before the prefix                    |
| `strict`      | Boolean                 |     `false` | Reject commands with no embedded key specification      |
| `maxKeyBytes` | Number                  |      `1024` | Maximum UTF-8 bytes of a generated key                  |
| `tenant`      | Any value               | `undefined` | Diagnostic metadata included in key-length errors       |

The stored prefix is:

```js
String(prefix || '').replace(/:+$/, '')
```

Only trailing colons are removed. A custom separator is not used for that trimming operation.

## **15.3 Generated key shape**

Without a hash tag:

```txt
<prefix><separator><raw-key>
```

With a hash tag:

```txt
{<hash-tag>}<separator><prefix><separator><raw-key>
```

Examples:

| Construction                                | `key('profile')` result         |
| ------------------------------------------- | ------------------------------- |
| `namespace('tenant')`                       | `tenant:profile`                |
| `namespace('tenant', { separator: '/' })`   | `tenant/profile`                |
| `namespace('tenant', { hashTag: '42' })`    | `{42}:tenant:profile`           |
| `namespace('tenant:42', { hashTag: true })` | `{tenant:42}:tenant:42:profile` |

When `hashTag: true` is used, the current prefix becomes the tag and also remains in the ordinary prefix position.

⚠️ **External Redis behavior:** Redis Cluster determines slot placement from the hash-tag portion of a key.

## **15.4 Key input conversion**

```js
namespace.key(value)
```

converts:

| Input       | Conversion      |
| ----------- | --------------- |
| Buffer      | UTF-8 string    |
| Other value | `String(value)` |

The namespace wrapper is not byte-preserving for arbitrary binary keys. Invalid UTF-8 Buffer contents are decoded using Node.js UTF-8 replacement behavior before prefixing.

## **15.5 Maximum key length**

The wrapper checks the UTF-8 byte length of the final generated key.

A key exceeding `maxKeyBytes` throws:

```txt
Code: REDIS_KEY_TOO_LONG
Message: Redis namespaced key exceeds <maxKeyBytes> bytes.
```

The error includes:

```js
{
  bytes,
  maxKeyBytes,
  prefix,
  tenant,
}
```

## **15.6 Command rewriting**

`sendCommand()`:

1. Requires a non-empty command array.
2. Makes a shallow array copy.
3. Uses `getCommandKeyIndexes()` to identify key positions.
4. Replaces those entries with namespaced strings.
5. Delegates to the underlying client.

The original command array is not intentionally modified.

## **15.7 Known versus unknown commands**

The key-spec module contains a static command table and command-specific extraction logic.

Source-defined examples include:

| Command shape                        | Rewritten positions          |
| ------------------------------------ | ---------------------------- |
| `GET key` / `SET key value`          | First key argument           |
| `DEL key1 key2` / `EXISTS key1 key2` | All identified key arguments |
| `MSET key1 value1 key2 value2`       | Alternating key positions    |
| `EVAL script numkeys key... arg...`  | Declared key count           |
| `FCALL name numkeys key... arg...`   | Declared key count           |
| `RENAME source destination`          | Both keys                    |
| Keyless commands known to the table  | No argument rewritten        |

For an unknown command:

```txt
strict = false
    └─► treat args[1] as the key, when present

strict = true
    └─► reject with REDIS_KEYSPEC_UNKNOWN
```

> **Static key-spec boundary**
>
> The key-spec table is not discovered from the Redis server. Complex, newer, module-provided, or incorrectly classified command grammars can be rewritten inaccurately. Use `strict: true` when silent first-argument fallback is unacceptable.

## **15.8 Public namespace methods**

| Member                       | Return                 | Behavior                                           |
| ---------------------------- | ---------------------- | -------------------------------------------------- |
| `key(value)`                 | String                 | Generate one namespaced key                        |
| `sendCommand(args, options)` | Promise                | Rewrite known keys, then delegate                  |
| `set(key, value, ...args)`   | Promise                | Namespaced `SET`                                   |
| `get(key)`                   | Promise                | Namespaced `GET`                                   |
| `del(...keys)`               | Promise                | Namespaced `DEL`; flattens key arrays one level    |
| `exists(...keys)`            | Promise                | Namespaced `EXISTS`; flattens key arrays one level |
| `expire(key, seconds)`       | Promise                | Namespaced `EXPIRE`                                |
| `hset(key, ...args)`         | Promise                | Namespaced `HSET`                                  |
| `hget(key, field)`           | Promise                | Namespaced `HGET`                                  |
| `chain(key, options)`        | `KeyMutationChain`     | Create a chain for the generated key               |
| `namespace(child, options)`  | `RedisNamespaceClient` | Create a child namespace                           |
| `withCodec(codec)`           | `RedisCodecClient`     | Add value coding over this namespace               |

The wrapper does not expose every `RawNodeRedis` method. Use `sendCommand()` for commands not represented by its convenience methods.

## **15.9 Child namespaces**

```js
const tenant = redis.namespace('tenant', {
  hashTag: '42',
});

const preferences = tenant.namespace('preferences');
```

`preferences.key('theme')` becomes:

```txt
{42}:tenant:preferences:theme
```

Child namespaces inherit the parent’s:

* Separator.
* Strictness.
* Hash tag.
* Maximum key bytes.
* Tenant metadata.

Explicit child options override the inherited settings.

## **15.10 Namespace example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const tenant = redis.namespace('tenant', {
  hashTag: '42',
  strict: true,
  maxKeyBytes: 512,
  tenant: '42',
});

try {
  await redis.connectAsync();

  await tenant.set('profile', 'active');

  const reply = await tenant.get('profile');

  console.log({
    generatedKey: tenant.key('profile'),
    value: Buffer.isBuffer(reply)
      ? reply.toString('utf8')
      : reply,
  });
} finally {
  await redis.close({
    drain: true,
  });
}
```

### **What RawNode Redis sends**

```txt
SET {42}:tenant:profile active
GET {42}:tenant:profile
```

### **Return shape**

The namespace does not decode values. The `GET` result remains the parser-provided value, normally a Buffer or `null`.

---

# **16. Namespace Errors**

| Error / Code                                          | Origin                       | Trigger                                                          | Delivery                                                                       |
| ----------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `REDIS_KEY_TOO_LONG`                                  | `RedisNamespaceClient.key()` | Final UTF-8 key exceeds `maxKeyBytes`                            | Synchronous throw from `key()`; rejected Promise through async wrapper methods |
| `REDIS_KEYSPEC_UNKNOWN`                               | Key-spec helper              | Strict mode encounters an unknown command                        | Rejected `sendCommand()` Promise                                               |
| `TypeError: Redis command must be a non-empty array.` | Namespace command rewriting  | Empty or non-array command                                       | Rejected `sendCommand()` Promise                                               |
| Underlying client error                               | `RawNodeRedis`               | Policy, encoding, admission, timeout, disconnect, or Redis error | Passed through                                                                 |

`RedisNamespaceClient.sendCommand()` is async, so a synchronous prefixing failure becomes a rejected Promise.

---

# **17. `withCodec()` and `RedisCodecClient`**

## **17.1 Signature**

```js
withCodec(
  codec = codecs.json(),
): RedisCodecClient
```

A codec must provide:

```js
{
  encode(value),
  decode(value),
}
```

Both methods can return immediate values or Promises. The wrapper awaits their results where required.

## **17.2 Constructor validation**

An invalid codec throws synchronously:

```txt
TypeError: Redis codec requires encode() and decode().
```

## **17.3 Public codec-client methods**

| Member                       | Return                    | Encoding/decoding behavior                                         |
| ---------------------------- | ------------------------- | ------------------------------------------------------------------ |
| `raw()`                      | Underlying client/wrapper | No Redis operation                                                 |
| `set(key, value, ...args)`   | Redis command Promise     | Encodes `value`; returns raw Redis `SET` reply                     |
| `get(key)`                   | Promise for decoded value | Decodes `GET` reply                                                |
| `mget(...keys)`              | Promise for decoded array | Flattens keys one level and decodes every top-level result         |
| `hset(key, field, value)`    | Redis command Promise     | Encodes the supplied value                                         |
| `hset(key, object)`          | Redis command Promise     | Encodes each `Object.entries()` value                              |
| `hget(key, field)`           | Promise for decoded value | Decodes `HGET` reply                                               |
| `sendCommand(args, options)` | Promise                   | Decodes scalar or each top-level array item unless `decode: false` |

## **17.4 Command-semantic boundary**

`RedisCodecClient.sendCommand()` does not inspect the command name.

By default, it attempts to decode:

* A scalar reply, or
* Every top-level item of an array reply.

With the JSON codec:

```js
await typed.sendCommand(['SET', 'key', '"value"']);
```

can reject while decoding Redis’s ordinary `OK` reply because `OK` is not valid JSON.

Use:

```js
await typed.sendCommand(
  ['SET', 'key', '"value"'],
  {
    decode: false,
  },
);
```

for commands whose result should remain raw.

The dedicated `set()` and `hset()` methods already return raw Redis replies.

## **17.5 Nested result boundary**

Array decoding is one level deep.

The wrapper does not recursively decode:

* Nested arrays.
* Maps.
* Sets.
* Stream result structures.
* Transaction result structures.

Use a command-specific transformation when nested values require decoding.

## **17.6 `hset()` object-form boundary**

The object-form branch is selected for any truthy non-buffer object.

It then calls:

```js
Object.entries(field)
```

Plain objects are the reliable intended form.

A `Map` has no ordinary enumerable string entries and can produce an `HSET` command with no field/value pairs. Arrays are treated as objects with index keys.

---

# **18. Built-In Codecs**

## **18.1 `codecs.string`**

| Operation                    | Behavior        |
| ---------------------------- | --------------- |
| Encode `null` or `undefined` | Empty string    |
| Encode other values          | `String(value)` |
| Decode `null`                | `null`          |
| Decode Buffer                | UTF-8 string    |
| Decode other values          | `String(value)` |

## **18.2 `codecs.buffer`**

| Operation            | Behavior                             |
| -------------------- | ------------------------------------ |
| Encode Buffer        | Same Buffer                          |
| Encode `Uint8Array`  | Buffer view over the same byte range |
| Encode `ArrayBuffer` | Buffer over the ArrayBuffer          |
| Encode other values  | Buffer containing `String(value)`    |
| Decode `null`        | `null`                               |
| Decode Buffer        | Same Buffer                          |
| Decode other values  | Buffer containing `String(value)`    |

Binary values can remain backed by caller-owned memory. Keep them immutable until the Redis write has completed.

## **18.3 `codecs.number`**

| Operation           | Behavior                    |
| ------------------- | --------------------------- |
| Encode              | `String(Number(value))`     |
| Decode `null`       | `null`                      |
| Decode Buffer       | UTF-8 text, then `Number()` |
| Decode other values | `Number(value)`             |

The number codec does not reject `NaN` or infinite conversion results itself.

Because encoding produces a string, the lower RESP encoder does not apply its finite-number check to the original value.

## **18.4 `codecs.json(options)`**

The JSON codec uses tagged representations for selected JavaScript values.

| Value                               | Default encoded representation                                   |
| ----------------------------------- | ---------------------------------------------------------------- |
| BigInt                              | `{ "__rn": "bigint", "value": "<decimal>" }`                     |
| Buffer                              | `{ "__rn": "buffer", "value": "<base64>" }`                      |
| Date                                | `{ "__rn": "date", "value": "<ISO string>" }`                    |
| Map                                 | `{ "__rn": "map", "value": [[key, value], ...] }`                |
| Set                                 | `{ "__rn": "set", "value": [value, ...] }`                       |
| Top-level undefined/function/symbol | Literal text `undefined` when native stringify returns undefined |

Decode reverses those tags.

The BigInt option:

```js
codecs.json({
  bigint: 'number',
});
```

converts BigInt through `Number()`, which can lose precision.

## **18.5 Tagged-object collision**

A caller-supplied JSON object containing a recognized `__rn` value can be converted by the decoder.

For example, decoded data shaped as:

```json
{
  "__rn": "date",
  "value": "2026-07-22T00:00:00.000Z"
}
```

becomes a `Date`.

Do not treat untrusted tagged JSON as inert application data without validating it.

## **18.6 JSON errors**

The JSON codec uses synchronous `JSON.stringify()` and `JSON.parse()`.

It can reject wrapper calls because of:

* Circular structures.
* A throwing `toJSON()` method.
* Invalid JSON stored in Redis.
* Invalid tagged values.
* Date conversion failure.

No JSON worker pool is used by `RedisCodecClient`.

---

# **19. Composing Namespace and Codec Wrappers**

The namespace wrapper’s `withCodec()` method constructs:

```js
new RedisCodecClient(namespace, codec)
```

The resulting flow is:

```txt
typed.set("profile", value)
          │
          ├─► codec.encode(value)
          │
          ├─► namespace.sendCommand()
          │       └─► prefix key argument
          │
          └─► parent RawNodeRedis.sendCommand()
```

## **19.1 Example — Namespaced JSON values**

```js
import {
  RawNodeRedis,
  codecs,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const profiles = redis
  .namespace('tenant', {
    hashTag: '42',
    strict: true,
  })
  .withCodec(codecs.json());

const value = {
  id: 42n,
  createdAt: new Date('2026-07-22T12:00:00.000Z'),
  payload: Buffer.from('rawnode'),
  roles: new Set(['admin']),
  attributes: new Map([
    ['region', 'us-east'],
  ]),
};

try {
  await redis.connectAsync();

  const setReply = await profiles.set(
    'profile',
    value,
  );

  const restored = await profiles.get('profile');

  console.log({
    setReply,
    id: restored.id,
    date: restored.createdAt.toISOString(),
    payload: restored.payload.toString('utf8'),
    roles: [...restored.roles],
    region: restored.attributes.get('region'),
  });
} finally {
  await redis.close({
    drain: true,
  });
}
```

### **What RawNode Redis sends**

```txt
SET {42}:tenant:profile <JSON codec text>
GET {42}:tenant:profile
```

### **What RawNode Redis exposes**

* `setReply`: raw Redis reply.
* `restored`: decoded JavaScript value.
* `profiles.raw()`: the underlying `RedisNamespaceClient`, not the original `RawNodeRedis` directly.

---

# **20. Codec Wrapper Limitations**

## **20.1 No automatic key transformation**

`RedisCodecClient` transforms values, not keys.

Use a namespace beneath the codec wrapper when key prefixing is required.

## **20.2 No pipeline wrapper**

The current codec client does not expose a typed pipeline builder.

Raw pipelines return raw parser results. Decode those results explicitly or issue supported codec methods individually.

## **20.3 No resource ownership**

A codec wrapper owns no connection and has no `close()` method.

Close the underlying `RawNodeRedis` client.

## **20.4 Values are not cloned**

An encoder can return a caller-owned Buffer or another mutable object.

The wrapper does not protect against mutation before the command writes.

---

# **21. `trackingCache()`**

## **21.1 Signature**

```js
trackingCache(
  options = {},
): ClientTrackingCache
```

The client returns its existing cache when one has already been created.

Otherwise it constructs a new cache from:

```txt
client tracking mode
        │
        ▼
configured tracking.cache object
        │
        ▼
trackingCache(options) overrides
```

## **21.2 Constructor-created cache**

The `RawNodeRedis` constructor creates the cache automatically only when:

```txt
tracking.enabled === true
and
tracking.cache !== false
```

The explicit `trackingCache()` method can still create a local cache when:

* Tracking is disabled.
* `tracking.cache` was configured as false.
* The client uses RESP2.

In those cases, local caching remains available, but automatic server invalidation is not established by the cache object alone.

## **21.3 First creation wins**

When `_trackingCache` already exists:

```js
redis.trackingCache({
  maxEntries: 100,
});
```

returns the existing object and ignores the new options.

To change bounds, construct the cache with the desired initial configuration.

## **21.4 Cache options**

| Option                    | Type   |                         Default | Meaning                                 |
| ------------------------- | ------ | ------------------------------: | --------------------------------------- |
| `maxEntries` / `maxItems` | Number |                         `10000` | Maximum entry count                     |
| `maxBytes`                | Number |                      `67108864` | Maximum estimated key/value bytes       |
| `ttlMs`                   | Number |                             `0` | Default local TTL; zero disables expiry |
| `mode`                    | String | Client tracking mode or `optin` | Controls `getRedis()` behavior          |

`maxEntries` and `maxBytes` are clamped to a minimum of one.

## **21.5 Cache state**

The cache owns:

```txt
store: Map
bytes: estimated retained bytes
inFlight: Map of coalesced loader Promises
metrics
tracking:invalidate event listener
```

It creates no socket and no timer.

TTL expiry is checked lazily during `has()` and `get()`.

---

# **22. `ClientTrackingCache` API**

| Member                           | Return                      | Behavior                                           |
| -------------------------------- | --------------------------- | -------------------------------------------------- |
| `has(key)`                       | Boolean                     | Test for a non-expired entry                       |
| `get(key)`                       | Cached value or `undefined` | Read and refresh access order                      |
| `set(key, value, options)`       | Same value                  | Store with bounds and optional TTL                 |
| `remember(key, loader, options)` | Promise                     | Return cache hit or coalesce one loader            |
| `getRedis(key, options)`         | Promise                     | Load a Redis `GET` through tracking-aware behavior |
| `invalidate(keys)`               | Number                      | Remove selected entries or clear all               |
| `clear()`                        | Number                      | Clear all entries                                  |
| `snapshot()`                     | Object                      | Return bounds, state, and metrics                  |
| `close()`                        | `undefined`                 | Remove listener and clear local state              |

## **22.1 Key normalization**

Cache keys are normalized as:

| Input       | Cache-key identity |
| ----------- | ------------------ |
| Buffer      | UTF-8 string       |
| Other value | `String(value)`    |

The cache is not binary-key-safe for arbitrary non-UTF-8 Buffer keys.

## **22.2 `get()` and access ordering**

A successful `get()`:

1. Removes the Map entry.
2. Inserts it again.
3. Increments `hits`.

This updates its access order.

`has()` does not refresh access order.

## **22.3 Eviction**

Before storing an entry, the cache removes the oldest Map entries while:

```txt
entry count would exceed maxEntries
or
estimated bytes would exceed maxBytes
```

Each removal increments `evictions`.

A single value whose estimate exceeds `maxBytes` is returned to the caller but is not cached.

## **22.4 Byte estimation**

Estimated bytes include:

* UTF-8 key bytes.
* Exact Buffer or Uint8Array bytes.
* UTF-8 string bytes.
* `JSON.stringify()` byte length for other values.
* A fallback estimate of 64 bytes when stringification fails.

The estimate does not include full JavaScript object, Map, Promise, Map-node, or runtime allocation overhead.

## **22.5 Stored values are retained by reference**

The cache does not clone a stored object or Buffer.

```js
const object = {
  active: true,
};

cache.set('profile', object);

object.active = false;

console.log(cache.get('profile').active); // false
```

## **22.6 `undefined` values**

`get()` uses `undefined` as its miss result.

A stored `undefined` value cannot be distinguished from a miss by `remember()`, so it is not effectively reusable through that path.

`null` is a cacheable hit.

---

# **23. Loader Coalescing With `remember()`**

## **23.1 Signature**

```js
remember(
  key,
  loader,
  options = {},
): Promise<unknown>
```

Flow:

```txt
cache.get(key)
      │
      ├─ hit ─► return value
      │
      ▼
inFlight has key?
      │
      ├─ yes ─► return existing Promise
      │
      ▼
call loader(key)
      │
      ├─ resolve ─► cache.set()
      │
      └─ reject  ─► increment loaderErrors
      │
      ▼
remove inFlight entry
```

The loader is started through a Promise continuation rather than called synchronously in the `remember()` stack.

## **23.2 Coalescing scope**

Coalescing is per normalized cache key and per cache instance.

It does not coalesce:

* Different normalized keys.
* Loads across separate `RawNodeRedis` clients.
* Loads across separate manually constructed cache instances.

## **23.3 Error behavior**

The original loader error is rethrown.

No cache-specific wrapper is added.

---

# **24. `getRedis()`**

## **24.1 Signature**

```js
getRedis(
  key,
  options = {},
): Promise<unknown>
```

## **24.2 Opt-in mode**

When:

```txt
cache.mode === "optin"
```

a miss executes one client pipeline:

```txt
CLIENT CACHING YES
GET <key>
```

The cache returns:

```js
results[1]
```

and stores it.

Both commands are placed in one pipeline envelope on the same `RawNodeRedis` connection.

## **24.3 Other modes**

For any mode other than exact lowercase `optin`, the cache sends:

```txt
GET <key>
```

through `client.sendCommand()`.

## **24.4 Per-call options**

The supplied options are used for:

* Pipeline or command `timeoutMs`.
* Pipeline or command `signal`.
* Per-entry `ttlMs` when storing the result.

Other command-option fields are passed to the ordinary `sendCommand()` branch but not interpreted by the opt-in pipeline beyond the pipeline’s supported options.

## **24.5 Cache hit**

A cache hit sends no Redis command.

## **24.6 Request/reply separation**

| Layer                              | Behavior                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| RawNode Redis sends on opt-in miss | `CLIENT CACHING YES` and `GET <key>` in one pipeline                             |
| Redis normally replies             | ⚠️ **External Redis behavior:** caching acknowledgement and bulk/null GET result |
| RawNode Redis exposes              | Second pipeline result, then caches it                                           |
| RawNode Redis sends on hit         | Nothing                                                                          |
| RawNode Redis exposes on hit       | Stored JavaScript value                                                          |

A Redis error for either pipeline ticket rejects the pipeline Promise. The cache does not store the value after a rejected load.

---

# **25. Tracking Invalidation Flow**

```txt
Redis tracking invalidation
          │
          ▼
RespParser produces RESP3 push
          │
          ▼
ProtocolDemultiplexer
          │
          ├─► direct cache.invalidate(keys)
          │
          └─► emit tracking:invalidate { keys }
                         │
                         ▼
             cache event listener
                         │
                         ▼
              matching entries removed
```

The push frame does not consume a normal pending command ticket.

## **25.1 Selective invalidation**

```js
cache.invalidate([
  'profile:42',
  'session:42',
]);
```

removes matching entries.

## **25.2 Full invalidation**

The cache clears everything when:

* The supplied list is empty.
* Any item in the list is `null` or `undefined`.

```js
cache.invalidate([]);
cache.invalidate(null);
```

Both clear the store.

## **25.3 Metrics**

The cache tracks:

```txt
hits
misses
sets
invalidations
evictions
coalesced
loaderErrors
bytes
```

`clear()` does not increment the invalidation counter.

---

# **26. Server-Assisted Tracking Requirements**

The automatic invalidation path is built around RESP3 push frames.

A source-aligned configuration is:

```js
{
  protocol: 3,
  tracking: {
    enabled: true,
    mode: 'optin',
  },
}
```

The main connection bootstrap then attempts:

```txt
CLIENT TRACKING ON OPTIN NOLOOP
```

under the normalized defaults.

`getRedis()` enables tracking for a read with:

```txt
CLIENT CACHING YES
```

⚠️ **External Redis behavior:** server support, permissions, tracking semantics, and invalidation delivery are controlled by Redis.

## **26.1 `capabilities()` boundary**

The base client reports:

```js
clientTracking:
  protocol === 3 &&
  tracking.enabled === true
```

This is a configuration-derived capability. It is not proof that Redis accepted tracking.

## **26.2 Local cache without tracking**

Calling `trackingCache()` while tracking is disabled still creates a functioning local cache.

However:

* The connection does not bootstrap tracking.
* Automatic invalidation is not established.
* Cached Redis values can remain stale until local TTL, manual invalidation, eviction, or clear.

## **26.3 Same-client writes**

The cache does not inspect ordinary write commands and does not invalidate entries on `SET`, `DEL`, `HSET`, or other local writes.

The normalized tracking default includes:

```txt
noloop = true
```

⚠️ **External Redis behavior:** `NOLOOP` can suppress invalidations caused by the same tracking connection. Manually invalidate affected entries after same-client writes when immediate local coherence is required.

---

# **27. Tracking Cache Example**

> **Prerequisites**
>
> The Redis endpoint must support RESP3 client tracking. Invalidation behavior is ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const reader = new RawNodeRedis({
  protocol: 3,
  autoConnect: false,
  lazyConnect: true,
  tracking: {
    enabled: true,
    mode: 'optin',
    cache: {
      maxEntries: 1000,
      maxBytes: 8 * 1024 * 1024,
      ttlMs: 30_000,
    },
  },
});

const writer = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

reader.on('error', console.error);
writer.on('error', console.error);

try {
  await Promise.all([
    reader.connectAsync(),
    writer.connectAsync(),
  ]);

  await writer.sendCommand([
    'SET',
    'profile:42',
    'first',
  ]);

  const cache = reader.trackingCache();

  const first = await cache.getRedis('profile:42');
  const second = await cache.getRedis('profile:42');

  console.log({
    first: Buffer.isBuffer(first)
      ? first.toString('utf8')
      : first,
    second: Buffer.isBuffer(second)
      ? second.toString('utf8')
      : second,
    cache: cache.snapshot(),
  });

  const invalidated = new Promise((resolve) => {
    reader.once('tracking:invalidate', resolve);
  });

  await writer.sendCommand([
    'SET',
    'profile:42',
    'second',
  ]);

  await invalidated;

  const refreshed = await cache.getRedis('profile:42');

  console.log(
    Buffer.isBuffer(refreshed)
      ? refreshed.toString('utf8')
      : refreshed,
  );
} finally {
  await Promise.allSettled([
    writer.close({
      drain: true,
    }),
    reader.close({
      drain: true,
    }),
  ]);
}
```

### **Behavior**

* The first `getRedis()` miss sends `CLIENT CACHING YES` and `GET`.
* The second call returns the cache hit.
* A different connection changes the key.
* Redis can send an invalidation push to the tracking connection.
* The next `getRedis()` call reloads the key.

---

# **28. Tracking Cache Cleanup**

`ClientTrackingCache.close()`:

1. Removes its `tracking:invalidate` listener.
2. Clears cached entries.
3. Clears the in-flight Map.

It does not:

* Close the Redis client.
* Disable Redis client tracking on the server.
* Cancel existing loader Promises.
* Mark the cache object permanently closed.

An already-running loader can still resolve after `close()` and call `set()` on the old cache object.

The parent client:

```js
this._trackingCache?.close?.();
this._trackingCache = null;
```

during both graceful close and hard disconnect.

If application code manually calls `cache.close()` while the client remains open, a later `client.trackingCache()` returns the same cache object because `_trackingCache` was not cleared. Its invalidation listener is not reattached automatically.

---

# **29. Resource-Ownership Matrix**

| Resource                | Created by                                               | Owner                 | Required cleanup                                    |
| ----------------------- | -------------------------------------------------------- | --------------------- | --------------------------------------------------- |
| Manual duplicate        | `duplicate()`, `publisherClient()`, `subscriberClient()` | Caller                | Await duplicate `close()`                           |
| Role pool               | First explicit or automatic role use                     | Parent `RawNodeRedis` | Parent close/disconnect                             |
| Role duplicate          | Pool factory                                             | `ConnectionPool`      | Release lease; pool eventually closes resource      |
| Connection lease        | `acquireRole()`                                          | Caller until release  | Await `release()`                                   |
| Namespace wrapper       | `namespace()`                                            | Caller reference only | No independent cleanup                              |
| Codec wrapper           | `withCodec()`                                            | Caller reference only | No independent cleanup                              |
| Tracking cache          | Constructor or `trackingCache()`                         | Parent client         | Parent close/disconnect or explicit `cache.close()` |
| Cache loader Promise    | `remember()` / `getRedis()`                              | Cache/application     | Await operation; close does not cancel it           |
| Pool idle-sweep timer   | `ConnectionPool`                                         | Pool                  | Pool close                                          |
| Namespace key-spec data | Module-level static state                                | Module                | No cleanup                                          |
| Built-in codec objects  | Module-level constants/factory results                   | Module/caller         | No cleanup                                          |

---

# **30. Request/Reply Separation**

## **30.1 Role acquisition**

| Layer                  | Behavior                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| RawNode Redis sends    | No role command; a new duplicate can perform its normal connection bootstrap |
| Redis normally replies | ⚠️ **External Redis behavior:** bootstrap-command replies                    |
| RawNode Redis exposes  | `ConnectionLease` containing a ready client                                  |

## **30.2 Namespaced `GET`**

| Layer                  | Behavior                                     |
| ---------------------- | -------------------------------------------- |
| RawNode Redis sends    | `GET <generated-namespaced-key>`             |
| Redis normally replies | ⚠️ Bulk value or null                        |
| RawNode Redis exposes  | Raw parser result, normally Buffer or `null` |

## **30.3 JSON-coded `GET`**

| Layer                  | Behavior                                         |
| ---------------------- | ------------------------------------------------ |
| RawNode Redis sends    | `GET <key>`                                      |
| Redis normally replies | ⚠️ Bulk value or null                            |
| RawNode Redis exposes  | Decoded JavaScript value, `undefined`, or `null` |

## **30.4 Tracking cache hit**

| Layer                  | Behavior     |
| ---------------------- | ------------ |
| RawNode Redis sends    | No command   |
| Redis normally replies | No reply     |
| RawNode Redis exposes  | Stored value |

## **30.5 Tracking cache miss in opt-in mode**

| Layer                  | Behavior                                                 |
| ---------------------- | -------------------------------------------------------- |
| RawNode Redis sends    | Pipeline containing `CLIENT CACHING YES` and `GET <key>` |
| Redis normally replies | ⚠️ Caching acknowledgement and value/null                |
| RawNode Redis exposes  | Second pipeline reply, cached locally                    |

---

# **31. Performance and Resource Characteristics**

## **31.1 Duplicate construction**

`duplicate()` constructs the complete client object graph synchronously.

It allocates fresh:

* EventEmitter state.
* Main `RedisConnection`.
* Parser.
* Pending queue.
* Protocol demultiplexer.
* Feature managers.
* Pub/Sub manager.
* Metrics and observability state.
* Optional tracking cache.

It does not open the main socket under its default manual/lazy settings.

## **31.2 Pool connection reuse**

Role pools reuse ready idle duplicates rather than constructing a new client for every operation.

Idle selection uses `Array.pop()`, giving last-in, first-out reuse.

## **31.3 Pool bounds**

`max` bounds:

```txt
idle + active + creating
```

for that role pool.

`maxWaiters` separately bounds queued borrowers.

Each role owns its own pool and limits.

## **31.4 Idle timers**

Every role pool with a positive idle timeout owns one unreferenced interval.

Creating many distinct role names can therefore create many pools and sweep timers.

## **31.5 Namespace command rewriting**

Namespace rewriting:

* Copies the top-level command array.
* Calculates key indexes from a static key-spec table.
* Replaces identified key entries.
* Calculates UTF-8 key byte length.

It does not deep-clone command values.

## **31.6 Codec work**

Built-in JSON encoding and decoding run synchronously on the main thread.

Large values can delay the event loop.

`hset()` object encoding is sequential because every value is awaited inside a loop.

## **31.7 Tracking-cache operations**

Typical Map operations are constant-time on average.

Eviction can remove several entries when a large value is inserted.

Cache byte limits are estimates, not complete heap-accounting limits.

## **31.8 Loader coalescing**

`remember()` reduces duplicate application loads for one key by sharing one Promise.

It does not cap the total number of distinct in-flight keys.

## **31.9 No benchmark result**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **32. Security and Operational Safety**

## **32.1 Duplicates inherit credentials**

A duplicate receives the parent’s stored username, password, TLS configuration, and endpoint unless overridden.

Treat the duplicate as an independently privileged Redis client.

## **32.2 Role pools increase connection count**

Pool maxima multiply across role names and parent clients.

Set role limits deliberately to avoid creating more authenticated Redis connections than the deployment expects.

## **32.3 Connection-scoped commands require dirty leases**

The pool does not reset connection state before reuse.

Commands such as:

```txt
AUTH
SELECT
CLIENT
READONLY
READWRITE
WATCH
MULTI
SUBSCRIBE
MONITOR
```

can alter connection-local behavior.

Destroy the lease after stateful use unless the corresponding higher-level API proves complete cleanup.

## **32.4 Namespace prefixes are not authorization**

A namespace prevents accidental key collisions only to the extent that all access goes through the wrapper.

The underlying client remains available and can access unprefixed keys.

Redis ACLs remain ⚠️ **external Redis behavior**.

## **32.5 Unknown-command fallback can rewrite the wrong argument**

With `strict: false`, an unknown command treats `args[1]` as a key.

For module commands or unfamiliar command grammars, this can rewrite a non-key argument.

Use strict mode and explicit source verification for commands outside the embedded key-spec table.

## **32.6 JSON codec tags are active data**

The JSON decoder interprets recognized `__rn` objects as BigInt, Buffer, Map, Set, or Date.

Validate untrusted payloads before relying on the decoded object graph.

## **32.7 Number conversion can lose information**

* JSON codec `bigint: 'number'` can lose integer precision.
* Number codec can produce or decode `NaN` and infinities.

## **32.8 Cache values are not isolated**

Objects and Buffers are returned by reference.

Mutation by one caller changes what later cache readers observe.

## **32.9 Tracking cache is not a write-through cache**

The cache does not update or invalidate automatically when the application issues ordinary writes through the same client.

## **32.10 Client tracking input is untrusted protocol data**

Invalidation keys originate from Redis protocol frames.

The cache normalizes them to strings before lookup.

---

# **33. Confirmed Limitations and Edge Cases**

## **33.1 `duplicate()` cannot enable nested role pools**

`overrides.roles` is replaced by the method’s forced disabled role object.

## **33.2 `duplicate()` cannot enable a publisher**

`overrides.publisher` is replaced by the method’s forced disabled publisher object.

## **33.3 `publisherClient()` does not currently produce a publisher-enabled client**

Its publisher override is neutralized by `duplicate()`.

## **33.4 `subscriberClient()` is not a preconnected subscriber socket**

It is a regular duplicate whose Pub/Sub manager remains lazy.

## **33.5 Role method names return leases**

`blockingClient()`, `transactionClient()`, and `monitorClient()` return Promises for `ConnectionLease`, not `RawNodeRedis` directly.

## **33.6 Direct role acquisition works when automatic roles are disabled**

`roles.enabled` gates automatic routing, not the explicit public role APIs.

## **33.7 Role-pool options are fixed by the first creation**

Later `options.pool` values for the same role are ignored.

## **33.8 Acquisition timeout does not bound new-resource construction**

It applies to queued waiters after the pool reaches capacity.

## **33.9 Acquisition signals do not cancel an active factory connection**

They are not passed to role-client `connectAsync()`.

## **33.10 Failed role-client creation lacks explicit duplicate cleanup**

The failed duplicate is not registered as a pool resource and is not explicitly disconnected by the factory catch path.

## **33.11 Pool validation checks readiness only**

It does not detect outstanding tombstones or altered connection-scoped state.

## **33.12 Automatic blocking-role errors do not dirty the lease by default**

A still-ready client can return to the pool after a command timeout or error.

## **33.13 Pool `force` close options are ignored**

The current pool close implementation does not inspect `force`.

## **33.14 Namespace keys are strings**

Buffer keys are decoded as UTF-8 and are not preserved byte-for-byte.

## **33.15 Namespace key specifications are static**

They can become incomplete or inaccurate for complex or newer Redis commands.

## **33.16 Namespace hash tags repeat the prefix when `hashTag: true`**

For prefix `tenant`, the result includes both `{tenant}` and `tenant`.

## **33.17 Codec command decoding is not command-aware**

JSON decoding a status reply such as `OK` can fail.

## **33.18 Codec array decoding is shallow**

Nested Redis result structures are not recursively decoded.

## **33.19 Codec `hset()` object detection accepts more than plain objects**

Maps and arrays can enter the object branch with unsuitable `Object.entries()` behavior.

## **33.20 JSON codec tagging can collide with application data**

Recognized `__rn` properties cause type revival.

## **33.21 Explicit cache construction does not enable Redis tracking**

`trackingCache()` alone creates only local state.

## **33.22 Existing cache options cannot be changed through `trackingCache()`**

Later options are ignored while `_trackingCache` is present.

## **33.23 Cache TTL expiration is lazy**

No timer proactively removes expired entries.

## **33.24 Cached `undefined` is not an effective reusable hit**

`undefined` is also the cache-miss sentinel.

## **33.25 Cache close does not cancel loaders**

An outstanding loader can later repopulate an explicitly closed cache object.

## **33.26 Manual cache close does not clear the client’s cache reference**

A later `trackingCache()` call returns the same listener-detached object.

## **33.27 The cache does not automatically invalidate same-client writes**

Manual invalidation can be required, particularly under `NOLOOP`.

## **33.28 Wrappers do not own cleanup**

Namespace and codec wrappers have no close lifecycle. The underlying client remains the resource owner.

---

# **34. Chapter Summary**

The current client provides four different extension patterns:

```txt
duplicate
    └─► independent full client

role pool
    └─► parent-owned connected duplicates
         borrowed through ConnectionLease

namespace / codec
    └─► resource-free wrappers over an existing client

tracking cache
    └─► parent-owned local memory over the main connection
```

The core ownership rules are:

```txt
duplicate() returns a caller-owned client.

Duplicate clients default to manual/lazy connection.

Duplicate clients always disable nested roles and publishers.

Role pools are lazy and are keyed by arbitrary role names.

Explicit role acquisition works even when automatic roles are disabled.

blockingClient(), transactionClient(), and monitorClient() return leases.

Leases must be released or destroyed.

Pool validation checks readiness, not connection cleanliness.

Namespaces rewrite key positions but do not encode values.

Strict namespaces reject commands without a known key specification.

Codec wrappers encode values and decode selected replies.

The default codec is tagged JSON.

Tracking caches create no extra socket.

getRedis() uses CLIENT CACHING YES plus GET in opt-in mode.

Tracking invalidation relies on Redis push behavior and current tracking configuration.

Namespace and codec wrappers require no independent cleanup.

The parent closes role pools and its tracking cache.
```

Reply: “Begin Chapter 13” to continue.
