# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 14 — Drain, Close, Quit, Disconnect, Destroy, and Registry Cleanup**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/client.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/core/pubsub.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/utils/scripts.js`
> Source status: Current source verified for this chapter. 

# **1. Overview**

`RedisCluster` exposes five lifecycle APIs for coordinating work completion and multi-node resource shutdown:

```js
drain(options = {})
close(options = {})
quit()
disconnect()
destroy()
```

These methods are not interchangeable:

* `drain()` waits for currently instantiated registry clients to drain but leaves the cluster operational.
* `close()` performs the coordinator’s awaited terminal cleanup sequence.
* `quit()` is a convenience call to `close({ drain: true })`.
* `disconnect()` starts `close({ drain: false })` without returning or awaiting the cleanup Promise.
* `destroy()` delegates directly to `disconnect()` and does not add stronger destruction semantics.

The cluster coordinator does not own one representative connection. Shutdown is therefore a hierarchy:

```txt
RedisCluster
    │
    ├─ periodic topology-refresh timer
    ├─ cluster-level stream consumers
    ├─ cluster-level FunctionManager state
    └─ ClusterNodeRegistry
           │
           ├─ standalone node client A
           ├─ standalone node client B
           └─ standalone node client C
                  │
                  ├─ pending commands
                  ├─ Pub/Sub subscriber connections
                  ├─ dedicated role pools
                  ├─ node-local stream consumers
                  ├─ optional worker resources
                  └─ TCP/TLS connection
```

Awaiting `cluster.close()` is the supported coordinator-level boundary for knowing that registry cleanup has completed.

---

# **2. What Problem Does Coordinated Cluster Shutdown Solve?**

A Redis Cluster client can own more than one resource even when an application sees only one `RedisCluster` object.

## **✔ Challenge 1 — Several node clients may be active**

Commands, pipelines, roles, Pub/Sub subscriptions, and topology operations can instantiate standalone clients for several masters and replicas.

Closing only one connection would leave the remaining clients active.

## **✔ Challenge 2 — Pending commands need an explicit policy**

Shutdown must decide whether to:

* Wait for already admitted command replies.
* Reject pending commands and close immediately.
* Continue cleanup after a drain timeout or disconnection.

The `drain` option controls the delegated node-client close policy.

## **✔ Challenge 3 — Long-running consumers must stop before connections close**

Cluster-level and node-level stream consumers can have blocking reads and in-flight handlers.

Their loops must be stopped before the underlying clients are fully closed.

## **✔ Challenge 4 — Pub/Sub and role pools own additional connections**

A node client can own:

* Dedicated subscriber connections.
* Transaction-role clients.
* Blocking-role clients.
* Monitor-role clients.
* Topology-role clients.

Those resources must be closed through the owning standalone client and connection pools.

## **✔ Challenge 5 — Periodic work must no longer continue**

The cluster’s topology-refresh interval must be cleared so that routine refreshes do not continue after shutdown begins.

## **✔ Challenge 6 — Graceful and fire-and-forget shutdown need different APIs**

An awaited server shutdown path needs confirmation that cleanup completed.

A fire-and-forget path returns control immediately but cannot provide that confirmation.

`close()` and `quit()` provide the awaited path. `disconnect()` and `destroy()` do not.

---

# **3. Public Lifecycle API Summary**

| Method         | Exact signature             | Return                           |                        Waits for cleanup | Drain policy                                                   | Stability           |
| -------------- | --------------------------- | -------------------------------- | ---------------------------------------: | -------------------------------------------------------------- | ------------------- |
| `drain()`      | `async drain(options = {})` | Promise resolving to `true`      | Waits for current registry-client drains | Does not close                                                 | Public instance API |
| `close()`      | `async close(options = {})` | Promise resolving to `undefined` |                                      Yes | `options.drain === true` enables delegated graceful node close | Public instance API |
| `quit()`       | `async quit()`              | Promise resolving to `undefined` |                                      Yes | Always calls `close({ drain: true })`                          | Public instance API |
| `disconnect()` | `disconnect()`              | `undefined`                      |                                       No | Starts `close({ drain: false })`                               | Public instance API |
| `destroy()`    | `destroy()`                 | `undefined`                      |                                       No | Delegates to `disconnect()`                                    | Public instance API |

The source-defined relationships are:

```js
async quit() {
  return this.close({
    drain: true,
  });
}

disconnect() {
  void this.close({
    drain: false,
  });
}

destroy() {
  this.disconnect();
}
```



---

# **4. Lifecycle Ownership Model**

The shutdown methods operate at different ownership levels.

| Ownership level                 | Responsible surface                                                   |
| ------------------------------- | --------------------------------------------------------------------- |
| Cluster lifecycle flags         | `RedisCluster.close()`                                                |
| Periodic topology interval      | `RedisCluster.close()`                                                |
| Cluster-level stream consumers  | `RedisCluster.close()` through `StreamManager.stopAll()`              |
| Cluster-level Function state    | `RedisCluster.close()` through `FunctionManager.close()`              |
| Registry client collection      | `ClusterNodeRegistry.close()`                                         |
| Per-node pending commands       | Delegated node-client `close()`                                       |
| Per-node Pub/Sub                | Delegated node-client `close()`                                       |
| Per-node role pools             | Delegated node-client `close()`                                       |
| Per-node worker resources       | Delegated node-client `close()`                                       |
| Per-node connection             | Delegated node-client `close()`                                       |
| Aggregate subscription wrappers | Application-owned wrapper; underlying resources are node-client-owned |
| Manually acquired role leases   | Application-owned until released; pool-owned resource underneath      |
| Lock leases                     | Application-owned until released                                      |
| Cluster metrics and diagnostics | Retained after close                                                  |

The hierarchy is intentional:

```txt
cluster.close()
      │
      ├─ stop cluster-level consumers
      ├─ close cluster FunctionManager state
      └─ registry.close()
               │
               └─ close every registry-owned node client
                          │
                          └─ close that client's subordinate resources
```

---

# **5. `drain()`**

## **5.1 Signature**

```js
async drain(
  options = {},
): Promise<true>
```

## **5.2 Purpose**

`drain()` asks every client currently retained by `ClusterNodeRegistry` to drain.

It does not close the cluster.

```js
async drain(options = {}) {
  await this.registry.forEach(
    (client) => client.drain?.(options),
    options,
  );

  return true;
}
```

## **5.3 Behavior**

| Characteristic         | Behavior                             |
| ---------------------- | ------------------------------------ |
| Changes `status`       | No                                   |
| Changes `ready`        | No                                   |
| Sets `_closed`         | No                                   |
| Clears topology timer  | No                                   |
| Stops stream consumers | No                                   |
| Closes Pub/Sub         | No                                   |
| Closes role pools      | No                                   |
| Closes node clients    | No                                   |
| Sends Redis `QUIT`     | No                                   |
| Return after success   | `true`                               |
| Error handling         | Delegated drain rejection propagates |
| Event emitted          | None                                 |

## **5.4 Which clients are drained?**

The registry takes a snapshot of its current `clients` Map when iteration begins.

Therefore `drain()` operates on:

```txt
currently instantiated registry clients
```

It does not automatically instantiate and drain every node described by the topology.

A topology can contain ten nodes while the registry currently contains only three clients. In that case, only those three clients participate.

## **5.5 Clients created after the snapshot**

A node client created after registry iteration has captured its entries is not included in that drain operation.

`drain()` is therefore not a permanent cluster-wide admission barrier.

---

# **6. Drain Concurrency**

The current `ClusterNodeRegistry.forEach()`:

* Snapshots registry entries.
* Uses a configurable worker count.
* Defaults to concurrency `8`.
* Preserves result indexes.
* Rejects through `Promise.all()` if a handler rejects. 

## **6.1 Relevant options**

| Option        | Used by                     |                                                     Default | Meaning                               |
| ------------- | --------------------------- | ----------------------------------------------------------: | ------------------------------------- |
| `concurrency` | Registry iteration          |                                                         `8` | Maximum registry-client drain workers |
| `timeoutMs`   | Current default node client | Node client’s graceful-shutdown timeout, otherwise `15_000` | Per-client drain timeout              |
| `signal`      | Current default node client |                                                        None | Aborts pending drain waiting          |
| Other fields  | Forwarded                   |                                                   Delegated | No target-level interpretation        |

The same `options` object is passed:

1. To `registry.forEach()` as iteration configuration.
2. To each client’s `drain()` method.

## **6.2 Per-client, not global timeout**

With the current default node clients:

```js
await cluster.drain({
  timeoutMs: 10_000,
  concurrency: 4,
});
```

applies a timeout to each node-client drain.

It does not create one ten-second deadline around the complete cluster operation.

Several waves of client drains can therefore take longer than `timeoutMs` when the registry has more clients than the configured concurrency.

## **6.3 Failure behavior**

If one client drain rejects:

* `cluster.drain()` rejects.
* The error is not wrapped by `RedisCluster`.
* Already-started client drains are not cancelled.
* Other registry workers may continue running.
* The cluster remains open.
* No `close` event is emitted.

The current default node client can reject drain operations with errors such as:

```txt
REDIS_DRAIN_TIMEOUT
REDIS_DRAIN_ABORTED
REDIS_DRAIN_DISCONNECT
```

A delegated connection drain can also surface its own current drain or abort error. 

---

# **7. What the Current Default Node Client Drains**

The current `RawNodeRedis.drain()` performs two phases:

```txt
main connection write drain
          │
          ▼
pending command queue empty?
          │
     ┌────┴────┐
     │         │
    yes        no
     │         │
     ▼         ▼
 return true   wait for pending:empty
                    │
          ┌─────────┼─────────┐
          │         │         │
        empty   disconnect   timeout/abort
          │         │         │
          ▼         ▼         ▼
       resolve    reject     reject
```

It first awaits the main connection’s write drain. If command tickets are still pending, it waits until:

* The pending queue becomes empty.
* A disconnect occurs.
* The timeout expires.
* The supplied signal aborts. 

## **7.1 Drain does not stop new work**

Neither `RedisCluster.drain()` nor the current node-client drain method prevents new commands from being admitted.

If application producers continue sending commands:

* Existing client drains can take longer.
* The pending queue can become non-empty again.
* A new node client can be created outside the captured registry snapshot.

> **Operational requirement**
>
> Stop accepting new work before using `drain()` as a shutdown phase.

---

# **8. Drain Request and Reply Separation**

| Layer                  | Behavior                                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | No cluster coordination command and no Redis `QUIT`; it waits for already admitted writes and pending replies through each node client |
| Redis normally replies | ⚠️ External Redis behavior: replies to commands that were already sent                                                                 |
| `RedisCluster` exposes | `true` after every captured node client drains; otherwise the delegated rejection                                                      |

`drain()` does not send:

```txt
CLIENT PAUSE
CLIENT UNBLOCK
QUIT
CLUSTER ...
```

---

# **9. `close()`**

## **9.1 Signature**

```js
async close(
  options = {},
): Promise<void>
```

## **9.2 Purpose**

`close()` performs the coordinator’s awaited shutdown sequence.

It is the primary API to use when an application needs to know that registry cleanup has finished.

## **9.3 Exact source order**

```txt
close(options)
     │
     ├─ _closed already true?
     │       └─ yes ─► resolve immediately
     │
     ▼
_closed = true
ready = false
status = closing
     │
     ▼
clear periodic topology timer
     │
     ▼
best-effort stop cluster StreamManager consumers
     │
     ▼
close cluster FunctionManager state
     │
     ▼
await ClusterNodeRegistry.close(options)
     │
     ▼
status = closed
     │
     ▼
emit close
     │
     ▼
resolve undefined
```

## **9.4 Exact cleanup sequence**

| Order | Operation                             |             Awaited? | Failure handling                                |
| ----: | ------------------------------------- | -------------------: | ----------------------------------------------- |
|     1 | Return when `_closed` is already true |                  N/A | Immediate resolved Promise                      |
|     2 | Set `_closed = true`                  |          Synchronous | No catch                                        |
|     3 | Set `ready = false`                   |          Synchronous | No catch                                        |
|     4 | Set `status = 'closing'`              |          Synchronous | No catch                                        |
|     5 | Clear `_refreshTimer` when present    |          Synchronous | No catch                                        |
|     6 | Set `_refreshTimer = null`            |          Synchronous | No catch                                        |
|     7 | Call cluster `streams.stopAll()`      |                  Yes | Rejection is swallowed                          |
|     8 | Call cluster `functions.close()`      |    No separate await | Current implementation is synchronous           |
|     9 | Call `registry.close(options)`        |                  Yes | Registry handles per-client failures internally |
|    10 | Set `status = 'closed'`               |          Synchronous | No catch                                        |
|    11 | Emit `close`                          | Synchronous emission | Listener exception rejects `close()`            |
|    12 | Resolve                               |                  Yes | Value is `undefined`                            |



---

# **10. Immediate State Changes During `close()`**

An async function executes synchronously until its first `await`.

Consequently, immediately after this expression is evaluated:

```js
const closing = cluster.close({
  drain: true,
});
```

and before `closing` resolves, the normal state is already:

```txt
cluster._closed  === true       // internal
cluster.ready    === false
cluster.status   === 'closing'
cluster.isClosed() === true
```

The periodic topology interval has also been cleared.

## **10.1 Health during shutdown**

Because `health()` gives `_closed` precedence, it reports:

```js
{
  status: 'closed',
  liveness: 'failed',
  readiness: 'not_ready',
}
```

while `status` can still be:

```txt
closing
```

and delegated cleanup can still be active.

> **Health meaning**
>
> `health().status === 'closed'` means the coordinator has entered its terminal shutdown state. It does not prove that the `close()` Promise has already resolved.

---

# **11. `close()` Options**

The target itself reads only `timeoutMs` directly, then forwards the full options object to the registry.

The current registry directly consumes:

```txt
drain
timeoutMs
```

## **11.1 Option matrix**

| Option        | Current effect                                                                    |                                                            Default |
| ------------- | --------------------------------------------------------------------------------- | -----------------------------------------------------------------: |
| `drain`       | Exact `true` tells each registry node client to close gracefully                  |                                                            `false` |
| `timeoutMs`   | Used for cluster stream stopping and delegated per-node close timeout             |                                 Different fallback values by phase |
| `signal`      | ❌ Not consumed by cluster close or forwarded to node-client close by the registry |                                                               None |
| `concurrency` | ❌ Not used by registry close                                                      | Registry clients close concurrently through `Promise.allSettled()` |
| Other fields  | Forwarded to registry but not consumed by current registry close                  |                                                               None |

## **11.2 Timeout fallbacks**

When no truthy `options.timeoutMs` is supplied:

| Phase                               |   Fallback |
| ----------------------------------- | ---------: |
| Cluster-level `streams.stopAll()`   | `5_000 ms` |
| Each registry node-client `close()` | `2_000 ms` |

The target uses `||`, not nullish coalescing:

```js
options.timeoutMs || 5_000
options.timeoutMs || 2_000
```

Therefore:

```js
{
  timeoutMs: 0,
}
```

does not disable the timeout. It selects the phase-specific fallback.

## **11.3 Not one global shutdown deadline**

A supplied timeout is reused by several delegated phases.

It is not one timer surrounding the whole cluster close.

For example:

```js
await cluster.close({
  drain: true,
  timeoutMs: 10_000,
});
```

can spend time:

1. Stopping cluster-level stream consumers.
2. Then closing all node clients.
3. Then running the final `close` listeners.

The total elapsed duration is not limited to exactly ten seconds by this target module.

---

# **12. `drain: true` Versus `drain: false`**

| Behavior                                                     |            `drain: true` | `drain: false` / omitted |
| ------------------------------------------------------------ | -----------------------: | -----------------------: |
| Cluster-level stream consumers stopped                       |                      Yes |                      Yes |
| Cluster stream handlers given current default drain behavior |                      Yes |                      Yes |
| Node-client pending command drain requested                  |                      Yes |                       No |
| Pending node commands immediately rejected by default client | Only after drain failure |                      Yes |
| Pub/Sub cleanup                                              |                      Yes |                      Yes |
| Role-pool cleanup                                            |                      Yes |                      Yes |
| Registry maps cleared                                        |                      Yes |                      Yes |
| Node connections closed                                      |                      Yes |                      Yes |
| Redis `QUIT` sent                                            |                       No |                       No |

## **12.1 Stream behavior is independent of the close `drain` flag**

The cluster passes only:

```js
{
  timeoutMs,
}
```

to `StreamManager.stopAll()`.

The current stream consumer’s `stop()` defaults to:

```js
drain = options.drain !== false;
```

Because the cluster does not pass `drain: false`, stream consumers use their draining stop behavior even when the cluster is called with:

```js
close({
  drain: false,
});
```

The cluster-level `drain` option controls delegated node-client command draining, not stream-consumer stop mode. 

---

# **13. Cluster-Level Stream Cleanup**

Before closing the registry, the coordinator performs:

```js
await this.streams
  .stopAll?.({
    timeoutMs:
      options.timeoutMs || 5_000,
  })
  .catch(() => {});
```

## **13.1 Current `StreamManager.stopAll()` behavior**

The current manager:

1. Snapshots its active consumer controllers.
2. Calls `consumer.stop(options)` for all of them.
3. Uses `Promise.allSettled()`.
4. Does not throw because one consumer stop fails. 

The cluster then adds another rejection catch around the whole call.

## **13.2 Observable consequences**

* Consumer-stop failures are not surfaced by `cluster.close()`.
* No failed-consumer list is returned.
* Cleanup proceeds to FunctionManager and registry shutdown.
* A consumer created after `stopAll()` captures its snapshot is not included.
* StreamManager remains attached to the closed cluster object after shutdown.

## **13.3 Best-effort semantics**

Awaiting `cluster.close()` proves that the stream-stop phase was awaited.

It does not prove that every consumer stopped without error, because stop results are deliberately all-settled and discarded.

---

# **14. FunctionManager Cleanup**

After the stream phase, `RedisCluster` calls:

```js
this.functions?.close?.();
```

The current `FunctionManager.close()` is synchronous and:

```js
this.closed = true;
this.inFlight.clear();
this.loaded.clear();
```

It does not clear the local `libraries` registry. 

## **14.1 Post-close Function state**

After cluster close:

| FunctionManager state           | Result      |
| ------------------------------- | ----------- |
| `closed`                        | `true`      |
| In-flight load map              | Cleared     |
| Loaded-scope map                | Cleared     |
| Registered libraries            | Retained    |
| Redis server Function libraries | Not deleted |
| Redis command sent              | None        |

Closing the manager changes local JavaScript state only.

It does not send:

```txt
FUNCTION DELETE
FUNCTION FLUSH
```

---

# **15. `ClusterNodeRegistry.close()`**

The registry is the owner of every per-node standalone client created by the cluster.

Its current close algorithm is:

```txt
registry.close(options)
        │
        ├─ already closed? ─► return
        │
        ▼
closed = true
        │
        ▼
snapshot current clients
        │
        ▼
clear clients Map
clear metadata Map
        │
        ▼
close all captured clients concurrently
        │
        ├─ client.close succeeds
        │
        └─ client.close fails
                └─ best-effort client.disconnect()
        │
        ▼
wait with Promise.allSettled()
```



## **15.1 Registry maps are cleared before clients finish closing**

The registry executes:

```js
const clients =
  Array.from(this.clients.values());

this.clients.clear();
this.metadata.clear();
```

before awaiting the node-client close operations.

Consequently, during cluster shutdown:

```txt
registry.closed === true
registry.size === 0
cluster.nodes.size === 0
```

can be visible while captured node clients are still closing.

`cluster.nodes` is the exact compatibility alias of `registry.clients`, so clearing the registry Map empties that compatibility surface immediately.

## **15.2 Per-node close options**

Each node client receives:

```js
{
  drain:
    options.drain === true,

  timeoutMs:
    options.timeoutMs || 2_000,
}
```

The registry does not forward the cluster close’s:

```txt
signal
concurrency
```

to node-client close.

## **15.3 Per-node failure handling**

For every client:

```txt
await client.close(...)
        │
        ├─ success
        └─ failure
              └─ try client.disconnect()
```

Both the primary close and fallback disconnect failures are hidden from the registry caller.

The registry waits with `Promise.allSettled()` and exposes no per-node shutdown report.

---

# **16. Default Per-Node Client Cleanup**

With the current default registry factory, each registry entry is a standalone `RawNodeRedis` client.

That client’s current close path performs additional cleanup beneath the cluster registry. 

## **16.1 Delegated node-client cleanup order**

| Order | Default node-client action                          |
| ----: | --------------------------------------------------- |
|     1 | Stop that node client’s own StreamManager consumers |
|     2 | Enter node-client `closing` state                   |
|     3 | Drain pending commands when `drain` is true         |
|     4 | Otherwise reject pending commands                   |
|     5 | Close the node client’s PubSubManager               |
|     6 | Close all dedicated role pools                      |
|     7 | Close the client-tracking cache when present        |
|     8 | Close that node client’s FunctionManager            |
|     9 | Close or destroy its JSON stringify pool            |
|    10 | Close its publisher connection when present         |
|    11 | Close the main Redis connection                     |
|    12 | Mark the node client closed                         |

Registry-created clients explicitly receive:

```js
publisher: {
  enabled: false,
}
```

so the publisher-cleanup step is normally inactive for default cluster node clients.

## **16.2 Graceful node-client close**

When `drain: true`, the current node client attempts to drain pending commands.

If that drain fails:

* The failure is recorded internally.
* Pending commands are rejected with a client-closing error.
* Cleanup continues.
* The node-client close does not rethrow the drain error from that branch.

The registry then also suppresses node-client close failures.

> **Important**
>
> `await cluster.close({ drain: true })` is a coordinated best-effort shutdown. Its resolution does not establish that every previously pending command resolved successfully.

Use an explicit preceding `cluster.drain()` when drain failure must be observable to the application.

## **16.3 Non-draining node-client close**

When `drain` is false, the current default client rejects pending commands with:

```txt
REDIS_CLIENT_CLOSED
```

and marks the delivery as potentially written and ambiguous.

The exact command outcome can therefore be unknown when bytes may already have reached Redis.

---

# **17. Pub/Sub Cleanup**

`RedisCluster.close()` does not directly enumerate cluster aggregate subscription handles.

The underlying resources belong to each registry node client’s `PubSubManager`.

The current default node-client close:

1. Removes Pub/Sub handles.
2. Closes subscriber connections.
3. Falls back to hard subscriber disconnect when necessary.
4. Clears channel, pattern, sharded-channel, handler, and scheduling state. 

## **17.1 Aggregate wrapper state**

The aggregate subscription returned by:

```txt
subscribe()
psubscribe()
subscribeJSON()
psubscribeJSON()
ssubscribe()
ssubscribeJSON()
```

has its own local `closed` flag.

Cluster close does not directly update that wrapper flag.

Therefore:

* Underlying node-client subscriber resources can be closed.
* The aggregate JavaScript wrapper can still exist.
* Calling its first `unsubscribe()` afterward can still return `true`, even though the underlying resources have already been closed.

## **17.2 Recommended ownership order**

Explicitly clean up application-owned handles before closing the cluster:

```js
await subscription.unsubscribe();
await cluster.close({
  drain: true,
});
```

This provides a clearer per-subscription lifecycle than relying only on registry shutdown.

---

# **18. Dedicated Role Pools and Active Leases**

Registry node clients can own connection pools for:

```txt
transaction
blocking
monitor
topology
```

The current node-client close asks every role pool to close.

The current `ConnectionPool.close()`:

1. Marks the pool closed.
2. Clears its idle-sweep interval.
3. Rejects queued acquisition waiters with `REDIS_POOL_CLOSED`.
4. Collects idle and active resources.
5. Clears its idle and active collections.
6. Destroys the resources with bounded concurrency. 

## **18.1 Active leases**

A manually retained lease can continue to exist as a JavaScript object while its underlying resource is destroyed by pool shutdown.

Do not retain or continue using:

```js
lease.client
```

after cluster shutdown.

## **18.2 Recommended ordering**

Release manually acquired leases first:

```js
await lease.release();

await cluster.close({
  drain: true,
});
```

The cluster does not independently wait for application handler code that continues using an escaped leased client.

---

# **19. `quit()`**

## **19.1 Signature**

```js
async quit(): Promise<void>
```

## **19.2 Exact behavior**

```js
async quit() {
  return this.close({
    drain: true,
  });
}
```

`quit()` is an awaited graceful-close convenience.

It does **not**:

* Send Redis `QUIT` to the coordinator node.
* Send Redis `QUIT` to every master.
* Send Redis `QUIT` to replicas.
* Call each node client’s own `quit()` method.
* Accept timeout or signal options.
* Refresh topology before shutdown.

## **19.3 Request and reply separation**

| Layer                  | Behavior                                                   |
| ---------------------- | ---------------------------------------------------------- |
| RawNode Redis sends    | No Redis `QUIT` command from this cluster coordinator      |
| Redis normally replies | Not applicable; no cluster-level Redis command is sent     |
| `RedisCluster` exposes | Promise resolving after `close({ drain: true })` completes |

> **Method-name distinction**
>
> The standalone `RawNodeRedis.quit()` has its own implementation and can send `QUIT`. `RedisCluster.quit()` does not delegate to per-node `quit()` methods.

---

# **20. `disconnect()`**

## **20.1 Signature**

```js
disconnect(): void
```

## **20.2 Exact behavior**

```js
disconnect() {
  void this.close({
    drain: false,
  });
}
```

This starts the same asynchronous `close()` implementation but discards its Promise.

## **20.3 Immediate state**

Before `disconnect()` returns, the synchronous prefix of `close()` normally has already:

```txt
set _closed = true
set ready = false
set status = closing
cleared the periodic refresh timer
```

Delegated cleanup remains active after the method returns.

## **20.4 What `disconnect()` does not do**

It does not directly:

* Iterate sockets synchronously.
* Call every node client’s `disconnect()` immediately.
* Set cluster status directly to `closed`.
* Return a cleanup Promise.
* Provide a timeout or signal.
* Emit a distinct `disconnect` event.

Per-node hard disconnect is used only as a fallback when delegated node-client close fails.

## **20.5 Discarded rejection risk**

The expression:

```js
void this.close(...);
```

does not attach a rejection handler.

If the cluster close Promise rejects—for example, because a `close` listener throws—the rejection is not observable through `disconnect()` and can become an unhandled rejection.

Use awaited `close()` when shutdown errors matter.

---

# **21. `destroy()`**

## **21.1 Signature**

```js
destroy(): void
```

## **21.2 Exact behavior**

```js
destroy() {
  this.disconnect();
}
```

At the cluster level, `destroy()` is only an alias.

It does not:

* Set a separate `_destroyed` flag.
* Force stronger socket destruction.
* Clear topology.
* Clear compatibility slot references.
* Clear metrics.
* Clear diagnostics.
* Return a Promise.
* Await cleanup.

The following are equivalent in this target:

```js
cluster.disconnect();
cluster.destroy();
```

Both start:

```js
close({
  drain: false,
});
```

without exposing the resulting Promise.

---

# **22. Shutdown State and Event Timeline**

```txt
ready
  │
  │ close() / quit() / disconnect() / destroy()
  ▼
closing
  │
  ├─ _closed = true
  ├─ ready = false
  ├─ timer cleared
  ├─ stream consumers stopped
  ├─ FunctionManager closed
  └─ registry clients closed
  │
  ▼
closed
  │
  └─ close event emitted
```

## **22.1 State matrix**

| Moment                             | `status`         | `ready` | `isReady()` | `isClosed()` | Registry                    |
| ---------------------------------- | ---------------- | ------: | ----------: | -----------: | --------------------------- |
| Before shutdown                    | Normally `ready` |  `true` |      `true` |      `false` | Open                        |
| Immediately after first close call | `closing`        | `false` |     `false` |       `true` | Initially open              |
| During registry cleanup            | `closing`        | `false` |     `false` |       `true` | Marked closed; maps cleared |
| After awaited completion           | `closed`         | `false` |     `false` |       `true` | Closed and empty            |

## **22.2 `close` event**

| Event   | Payload    | When it fires                                               | Notes                        |
| ------- | ---------- | ----------------------------------------------------------- | ---------------------------- |
| `close` | No payload | After registry close resolves and `status` becomes `closed` | Direct `EventEmitter.emit()` |

The target does not emit cluster events named:

```txt
drain
drained
closing
disconnect
destroy
shutdown
```

## **22.3 Listener error behavior**

The final event uses:

```js
this.emit('close');
```

Listener exceptions are not isolated by this target.

A throwing `close` listener can cause:

```js
await cluster.close();
```

to reject after:

* Registry cleanup completed.
* Status became `closed`.
* `_closed` was already true.

Keep close listeners non-throwing or catch their internal errors.

---

# **23. Close Idempotence and Concurrent Calls**

The guard is:

```js
if (this._closed) return;
```

and `_closed` is set before the first awaited cleanup step.

## **23.1 First call**

The first close call owns the shutdown sequence.

## **23.2 Later calls**

A second call made while the first is still running:

```js
const first = cluster.close();
const second = cluster.close();
```

does not join the first cleanup operation.

`second` resolves immediately because `_closed` is already true.

```txt
first close Promise
  └─ represents actual ongoing cleanup

second close Promise
  └─ resolves immediately
```

> **Concurrency distinction**
>
> `close()` is entry-idempotent, but its in-flight Promise is not shared or cached.

## **23.3 After `disconnect()` or `destroy()`**

This pattern does not wait for the already-started cleanup:

```js
cluster.disconnect();

await cluster.close();
```

The later `close()` sees `_closed === true` and returns immediately.

## **23.4 External joinable shutdown**

Applications that can receive several shutdown signals should retain their own shared Promise:

```js
let shutdownPromise = null;

function shutdownCluster() {
  shutdownPromise ??=
    cluster.close({
      drain: true,
      timeoutMs: 5_000,
    });

  return shutdownPromise;
}
```

Every caller can then await the same cleanup operation.

## **23.5 Failed startup cleanup**

When all startup seeds fail:

```txt
status === closed
_closed === false
```

Calling `close()` still performs registry cleanup because the close guard checks `_closed`, not the public status string.

This is important for clients that connected to a seed but failed later topology discovery.

---

# **24. Active Connection and Refresh Work**

`close()` clears only the periodic topology interval.

It does not explicitly cancel or await:

```txt
_connectPromise
_refreshPromise
a currently executing topology refresh
a queued MOVED refresh microtask
active routed-command Promises
application-owned role handlers
subscription setup Promises
```

## **24.1 No coordinator-wide cancellation controller**

There is no shutdown `AbortController` in this target.

`close({ signal })` does not establish a cluster-close cancellation contract.

## **24.2 New work is not automatically quiesced**

The target does not install a command-admission barrier before stopping resources.

Application code that invokes cluster operations after shutdown begins can race with:

* Stream stopping.
* Registry closure.
* Node-client closure.

The public `connect()` method also resets:

```js
this._closed = false;
```

when it begins.

Do not call `connect()` or submit new cluster work after shutdown has started.

## **24.3 Recommended application order**

```txt
stop accepting new work
        │
        ▼
stop application-owned subscriptions/consumers
        │
        ▼
release application-owned leases
        │
        ▼
drain pending cluster commands
        │
        ▼
close cluster resources
```

---

# **25. State Retained After Close**

Cluster shutdown releases active resources but does not reset every visible object.

| Surface                           | State after close                                  |
| --------------------------------- | -------------------------------------------------- |
| `status`                          | `'closed'`                                         |
| `ready`                           | `false`                                            |
| `_closed`                         | `true`                                             |
| `_refreshTimer`                   | `null`                                             |
| `registry.closed`                 | `true`                                             |
| `registry.clients`                | Empty                                              |
| `registry.metadata`               | Empty                                              |
| `nodes` compatibility Map         | Empty because it aliases `registry.clients`        |
| `topology`                        | Last topology retained                             |
| `startupNodes`                    | Retained                                           |
| `options`                         | Retained                                           |
| Fixed metrics                     | Retained                                           |
| Observability metric series       | Retained                                           |
| Flight-recorder diagnostics       | Retained                                           |
| `scripts` manager                 | Not explicitly closed                              |
| `functions` manager               | Closed; load state cleared; registrations retained |
| `streams` manager                 | Retained; existing consumers receive stop attempts |
| `primitives`                      | Not explicitly closed                              |
| `enterpriseStreams`               | Not explicitly closed                              |
| Event listeners on `RedisCluster` | Retained                                           |
| Compatibility `slots` array       | Not cleared                                        |

## **25.1 Compatibility slot references**

`cluster.slots` contains compatibility master-client pointers.

`close()` does not rebuild or clear the array.

Entries can therefore continue to reference node-client objects that the registry has already closed and removed.

Do not use `cluster.slots` after shutdown as proof of live node availability.

## **25.2 ScriptManager**

The target does not call:

```js
this.scripts.close();
```

The current ScriptManager has explicit `close()` and `destroy()` methods, but the cluster shutdown path does not invoke them. 

## **25.3 Diagnostics remain available**

Because metrics, topology, and observability state are retained, post-shutdown inspection remains possible:

```js
await cluster.close({
  drain: true,
});

console.log(cluster.snapshot());
console.log(cluster.metrics());
console.log(
  cluster.diagnostics().recent(20),
);
```

---

# **26. Restartability**

Awaited `close()` marks `ClusterNodeRegistry` closed.

The current `connect()` implementation does not construct a replacement registry.

Although calling `connect()` resets the cluster’s internal `_closed` flag, seed acquisition reaches the already closed registry and fails.

> **Lifecycle rule**
>
> A successfully closed `RedisCluster` instance is terminal in this implementation. Construct a new cluster instance to reconnect after shutdown.

This differs from retrying after initial seed exhaustion before coordinated close, where the registry can still be open.

---

# **27. Cleanup Error Behavior**

## **27.1 Error matrix**

| Operation                            | Failure source                                            | Public behavior                                         |
| ------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------- |
| `drain()`                            | Node connection drain                                     | Rejected Promise                                        |
| `drain()`                            | Pending queue timeout                                     | Rejected Promise, commonly `REDIS_DRAIN_TIMEOUT`        |
| `drain()`                            | AbortSignal                                               | Rejected Promise, commonly `REDIS_DRAIN_ABORTED`        |
| `drain()`                            | Node disconnect                                           | Rejected Promise, commonly `REDIS_DRAIN_DISCONNECT`     |
| Cluster stream stop during `close()` | Consumer stop error                                       | Swallowed                                               |
| FunctionManager close                | Current implementation performs synchronous local cleanup | No source-defined error                                 |
| One node-client close                | Client rejects                                            | Registry attempts `disconnect()` and suppresses failure |
| One node-client fallback disconnect  | Throws                                                    | Suppressed                                              |
| Registry close                       | Per-client settled failure                                | Does not reject for that client                         |
| `close` event listener               | Listener throws                                           | `close()` rejects after cleanup                         |
| `quit()`                             | Same close-path failure                                   | Rejected Promise                                        |
| `disconnect()`                       | Asynchronous close rejects                                | No returned Promise; rejection can be unhandled         |
| `destroy()`                          | Asynchronous close rejects                                | No returned Promise; rejection can be unhandled         |

## **27.2 No aggregate cleanup report**

`close()` resolves to:

```js
undefined
```

It does not return:

```txt
closed node count
failed node count
drain failures
stream failures
fallback disconnects
destroyed role resources
subscription cleanup results
```

## **27.3 No cluster-specific close error code**

This target does not create an error such as:

```txt
REDIS_CLUSTER_CLOSE_FAILED
```

A rejection that escapes close comes from delegated code or application event listeners.

---

# **28. Shutdown Request and Reply Separation**

| API                       | RawNode Redis sends                                                                | Redis normally replies                                           | `RedisCluster` exposes                           |
| ------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| `drain()`                 | No new cluster command; waits for previously admitted node-client work             | Replies to already submitted commands                            | `true` or delegated rejection                    |
| `close({ drain: true })`  | No cluster-level close command; delegates node-client drain and connection closure | Previously pending command replies can still arrive during drain | Promise resolving to `undefined`                 |
| `close({ drain: false })` | No cluster-level close command                                                     | No new close reply is expected                                   | Promise resolving after cleanup attempts         |
| `quit()`                  | No Redis `QUIT` from this coordinator                                              | Not applicable                                                   | Result of `close({ drain: true })`               |
| `disconnect()`            | No Redis command                                                                   | Not applicable                                                   | `undefined`; cleanup continues asynchronously    |
| `destroy()`               | No Redis command                                                                   | Not applicable                                                   | `undefined`; same cleanup path as `disconnect()` |

---

# **29. Graceful Close Example**

## **Prerequisites**

* Application work producers can be stopped before shutdown.
* The application can await final cleanup.
* Cluster-level asynchronous errors have a listener.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    {
      host: '127.0.0.1',
      port: 7000,
    },
    {
      host: '127.0.0.1',
      port: 7001,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', (error) => {
  console.error(
    'Redis Cluster error:',
    error,
  );
});

cluster.on('close', () => {
  console.log(
    'Redis Cluster cleanup completed.',
  );
});

try {
  await cluster.connect();

  const result =
    await cluster.sendCommand([
      'PING',
    ]);

  console.log(result);
} finally {
  await cluster.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **Behavior**

* Cluster readiness is cleared immediately when close begins.
* Cluster stream consumers receive stop attempts.
* Each current registry node client is closed.
* Node clients are asked to drain pending commands.
* The cluster emits `close` after registry cleanup.
* No Redis `QUIT` command is sent.

---

# **30. Two-Phase Drain and Close**

Use explicit `drain()` when the application must observe drain failure rather than allowing node-client close to absorb it.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    {
      host: '127.0.0.1',
      port: 7000,
    },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
  },
);

cluster.on('error', console.error);

try {
  await cluster.connect();

  // Stop accepting new application work before this point.

  await cluster.drain({
    timeoutMs: 10_000,
    concurrency: 4,
  });
} catch (error) {
  console.error(
    'Redis Cluster drain failed:',
    {
      name: error.name,
      code: error.code,
      message: error.message,
    },
  );
} finally {
  // Pending work was already drained or its failure was observed.
  await cluster.close({
    drain: false,
    timeoutMs: 5_000,
  });
}
```

## **Behavior**

* Drain failure is visible to the caller.
* Close still runs from `finally`.
* The second phase does not repeat graceful pending-command draining.
* Stream consumers are still stopped during close.

---

# **31. Release Application-Owned Resources First**

```js
let subscription;
let roleLease;
let lockLease;
let consumer;

try {
  await cluster.connect();

  subscription = cluster.subscribe(
    'events',
    () => {},
  );

  await subscription.ready();

  roleLease = await cluster.acquireRole(
    'transaction',
    {
      routeKey: 'account:{42}',
    },
  );

  lockLease = await cluster
    .lock('account-42')
    .acquire({
      ttlMs: 5_000,
    });

  consumer = await cluster.streams.process(
    {
      stream: 'events:{42}',
      group: 'workers',
      consumer: 'worker-1',
      handlerMode: 'message',
    },
    async () => {},
  );
} finally {
  await subscription
    ?.unsubscribe()
    .catch(() => {});

  await consumer
    ?.stop({
      drain: true,
      timeoutMs: 5_000,
    })
    .catch(() => {});

  await roleLease
    ?.release()
    .catch(() => {});

  await lockLease
    ?.release()
    .catch(() => {});

  await cluster.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

This ordering prevents application-owned wrappers and leases from outliving the resources they reference.

---

# **32. Joinable Process-Shutdown Pattern**

Because concurrent `close()` calls do not share the in-flight close Promise, retain one at the application boundary:

```js
let shutdownPromise = null;

function shutdown() {
  shutdownPromise ??=
    cluster.close({
      drain: true,
      timeoutMs: 5_000,
    });

  return shutdownPromise;
}

process.once('SIGTERM', () => {
  void shutdown().catch((error) => {
    console.error(
      'Redis Cluster shutdown failed:',
      error,
    );

    process.exitCode = 1;
  });
});

process.once('SIGINT', () => {
  void shutdown().catch((error) => {
    console.error(
      'Redis Cluster shutdown failed:',
      error,
    );

    process.exitCode = 1;
  });
});
```

Both signal handlers adopt the same application-owned shutdown Promise.

---

# **33. Cleanup Matrix**

| Resource                     | `drain()` |                                        `close()` |                               `quit()` |             `disconnect()` / `destroy()` |
| ---------------------------- | --------: | -----------------------------------------------: | -------------------------------------: | ---------------------------------------: |
| Pending node-client commands |     Waits | Waits only when `drain: true`; otherwise rejects | Waits through delegated graceful close |       Rejects through non-draining close |
| Periodic topology timer      |  Retained |                                          Cleared |                                Cleared | Cleared asynchronously after call begins |
| Cluster stream consumers     |  Retained |                                   Stop attempted |                         Stop attempted |                           Stop attempted |
| FunctionManager loaded state |  Retained |                       Cleared and manager closed |                                   Same |                                     Same |
| Registry clients             |  Retained |                               Closed and removed |                                   Same |                      Same asynchronously |
| Node Pub/Sub resources       |  Retained |                      Closed through node clients |                                   Same |                      Same asynchronously |
| Node role pools              |  Retained |                      Closed through node clients |                                   Same |                      Same asynchronously |
| Node JSON worker resources   |  Retained |                      Closed through node clients |                                   Same |                      Same asynchronously |
| Node main connections        |  Retained |                                           Closed |                                 Closed |                    Closed asynchronously |
| Cluster ScriptManager        |  Retained |                            Not explicitly closed |                  Not explicitly closed |                    Not explicitly closed |
| Cluster primitives           |  Retained |                            Not explicitly closed |                  Not explicitly closed |                    Not explicitly closed |
| Cluster observability        |  Retained |                                         Retained |                               Retained |                                 Retained |
| Topology                     |  Retained |                                         Retained |                               Retained |                                 Retained |
| Compatibility `slots`        |  Retained |     Retained, possibly containing closed clients |                                   Same |                                     Same |
| `close` event                |        No |                                              Yes |                                    Yes |                           Eventually yes |

---

# **34. Operational Shutdown Checklist**

Before calling `close()` in a production lifecycle:

1. Stop accepting new application operations.
2. Stop or unsubscribe application-owned long-lived handlers.
3. Release manual role leases.
4. Release lock leases.
5. Decide whether drain failures must be visible.
6. Use explicit `drain()` when they must be visible.
7. Await `close()` or `quit()`.
8. Do not call `disconnect()` and then attempt to await `close()`.
9. Keep `close` listeners non-throwing.
10. Do not attempt to restart the closed instance.
11. Create a new `RedisCluster` for later reconnection.
12. Inspect retained metrics or diagnostics after close when needed.

---

# **35. Confirmed Limitations**

| Limitation                                                                 | Source-grounded behavior                                                               |   |                                    |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | - | ---------------------------------- |
| `drain()` covers instantiated clients only                                 | Topology nodes without registry clients are not included                               |   |                                    |
| Drain is not a work-admission barrier                                      | New commands and clients can race with draining                                        |   |                                    |
| Drain timeout is per client                                                | No cluster-wide global drain deadline exists                                           |   |                                    |
| Default drain concurrency is delegated                                     | Current registry defaults to eight workers                                             |   |                                    |
| `close()` defaults to non-draining node close                              | Graceful pending-command draining requires exact `drain: true`                         |   |                                    |
| Stream stops remain draining by default                                    | Cluster close does not forward its `drain` option to `stopAll()`                       |   |                                    |
| Stream-stop errors are hidden                                              | Both StreamManager and cluster cleanup suppress them                                   |   |                                    |
| Node drain failures can be hidden                                          | Current node-client graceful close catches drain failures and continues                |   |                                    |
| Registry node failures are hidden                                          | Per-node close uses fallback disconnect and `Promise.allSettled()`                     |   |                                    |
| No per-node cleanup report                                                 | `close()` resolves to `undefined`                                                      |   |                                    |
| Timeout is not a total shutdown deadline                                   | It is reused by multiple sequential and concurrent phases                              |   |                                    |
| `timeoutMs: 0` does not disable timeout fallback                           | `                                                                                      |   | `selects`5_000`and`2_000` defaults |
| Close has no AbortSignal contract                                          | Registry does not forward a signal to node-client close                                |   |                                    |
| Concurrent close calls do not join                                         | The second call resolves immediately after `_closed` is set                            |   |                                    |
| `quit()` sends no Redis `QUIT`                                             | It is only `close({ drain: true })`                                                    |   |                                    |
| `disconnect()` is fire-and-forget                                          | It returns no cleanup Promise                                                          |   |                                    |
| `destroy()` is not stronger than `disconnect()`                            | It delegates directly                                                                  |   |                                    |
| Fire-and-forget rejection can be unhandled                                 | The discarded close Promise has no catch handler                                       |   |                                    |
| Only the periodic refresh timer is cancelled                               | Active connect/refresh work and queued refresh microtasks are not explicitly cancelled |   |                                    |
| Close does not prevent new API calls                                       | Application code must quiesce producers                                                |   |                                    |
| Closed instance is not restartable                                         | The registry is closed and not replaced                                                |   |                                    |
| `close` listener errors are not isolated                                   | A listener can reject close after cleanup                                              |   |                                    |
| Topology is retained                                                       | Post-close snapshots can show the last topology                                        |   |                                    |
| Compatibility slots are retained                                           | They can continue referencing closed node clients                                      |   |                                    |
| ScriptManager is not explicitly closed                                     | Script definitions and manager state remain attached                                   |   |                                    |
| Primitives are not explicitly closed                                       | Application-owned primitive leases require explicit lifecycle management               |   |                                    |
| Observability is retained                                                  | Metrics and flight records remain available                                            |   |                                    |
| Event listeners are retained                                               | Cluster close does not call `removeAllListeners()`                                     |   |                                    |
| Aggregate subscription wrappers are not directly closed by the coordinator | Underlying Pub/Sub resources are closed through node clients                           |   |                                    |
| No benchmark guarantee                                                     | Cleanup timing depends on workload and deployment conditions                           |   |                                    |

---

# **36. Chapter Summary**

The lifecycle APIs form three distinct levels:

```txt
drain()
  └─ wait for current registry clients
     without closing the cluster

close()
  ├─ mark coordinator closing
  ├─ clear periodic refresh
  ├─ stop stream consumers
  ├─ close FunctionManager state
  ├─ close registry-owned node clients
  ├─ mark coordinator closed
  └─ emit close

quit()
  └─ await close({ drain: true })

disconnect() / destroy()
  └─ start close({ drain: false })
     without exposing its Promise
```

The defining rules are:

* `drain()` does not change cluster lifecycle state.
* It drains only clients currently instantiated in the registry.
* The current registry drains clients with configurable concurrency, defaulting to eight.
* `close()` sets `_closed`, clears readiness, and enters `closing` before its first awaited operation.
* The topology-refresh interval is cleared immediately.
* Cluster-level stream stop failures are swallowed.
* FunctionManager close is synchronous in the current implementation.
* Registry maps are cleared before per-node clients finish closing.
* Registry node clients close concurrently and fall back to `disconnect()` after close failure.
* `drain: true` is delegated to the current node clients; it does not cause the cluster target to call its own `drain()` method.
* Current node-client close can absorb a drain failure and continue cleanup.
* `quit()` does not send Redis `QUIT`.
* `disconnect()` and `destroy()` are fire-and-forget wrappers around non-draining close.
* Concurrent close calls do not share the active cleanup Promise.
* A closed instance cannot rebuild its closed registry.
* Topology, metrics, diagnostics, scripts, primitives, and compatibility slot state remain attached after close.
* Explicit resource release followed by awaited `close()` is the deterministic shutdown path.

Reply: “Begin Chapter 15” to continue.
