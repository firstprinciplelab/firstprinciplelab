# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 3 — Connection Lifecycle, Seed Discovery, Readiness, and State**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/client.js`, `src/redis/topology/Endpoint.js`, `src/redis/topology/ClusterTopology.js`
> Source status: Current source verified for this chapter. 

# **1. Lifecycle Overview**

`RedisCluster` becomes operational through two distinct readiness gates:

1. A standalone client for one startup endpoint must become ready.
2. That client must return a usable Redis Cluster topology.

A reachable TCP endpoint alone is therefore insufficient. The coordinator does not set `ready = true`, enter the `ready` status, schedule periodic topology refresh, or emit its cluster-level `ready` event until topology discovery succeeds.

```txt
RedisCluster constructed
          │
          ▼
        wait
          │
          │ connect() or queued auto-connect
          ▼
      connecting
          │
          ├─► connect startup node
          │        │
          │        ├─ failure ─► seed:error ─► next seed
          │        │
          │        ▼
          │   node client ready
          │        │
          │        ▼
          │   topology refresh
          │        │
          │        ├─ failure ─► seed:error ─► next seed
          │        │
          │        ▼
          │   usable topology
          │
          ▼
   ready = true
   status = 'ready'
   refresh timer scheduled
   ready event emitted
```

The coordinator’s readiness is topology-level state. It is not proof that every cluster node currently has an instantiated, connected, and healthy standalone client.

---

# **2. Lifecycle State Model**

The target module uses six source-visible status strings:

```txt
wait
connecting
refreshing
ready
closing
closed
```

## **2.1 State diagram**

```txt
                          constructor
                              │
                              ▼
                             wait
                              │
                    connect() │
                              ▼
                          connecting
                              │
           ┌──────────────────┴──────────────────┐
           │                                     │
    seed or topology failure              topology succeeds
           │                                     │
           ▼                                     ▼
      try next seed                            ready
           │                                     │
           │ all seeds fail                      │ refreshTopology()
           ▼                                     ▼
         closed                              refreshing
                                                 │
                              ┌──────────────────┴──────────────────┐
                              │                                     │
                        refresh succeeds                      refresh fails
                              │                                     │
                              └──────────────────┬──────────────────┘
                                                 ▼
                                               ready

Any active state
      │
      │ close()
      ▼
   closing
      │
      ▼
    closed
```

## **2.2 State matrix**

| Status       | Entered by                                        |      `ready` under normal flow | `isReady()` | `isConnecting()` | `isClosed()` |
| ------------ | ------------------------------------------------- | -----------------------------: | ----------: | ---------------: | -----------: |
| `wait`       | Constructor                                       |                        `false` |     `false` |          `false` |      `false` |
| `connecting` | A new `connect()` operation                       | `false` during initial startup |     `false` |           `true` |      `false` |
| `refreshing` | `refreshTopology()` while `ready === true`        |                 Remains `true` |     `false` |           `true` |      `false` |
| `ready`      | Successful startup discovery or completed refresh |                         `true` |      `true` |          `false` |      `false` |
| `closing`    | `close()` begins                                  |                        `false` |     `false` |          `false` |       `true` |
| `closed`     | All seeds fail, or `close()` completes            |                Usually `false` |     `false` |          `false` |       `true` |

> **Two different paths produce `status === 'closed'`**
>
> Startup-seed exhaustion sets `status = 'closed'` but does **not** set the internal resource-closure marker or close the registry.
>
> `close()` sets the internal closure marker, closes the registry, and then finishes with `status = 'closed'`.

This distinction affects retry, health reporting, and resource cleanup.

---

# **3. State Properties and Inspection Methods**

The lifecycle is represented by three related pieces of state:

```js
cluster.status
cluster.ready
cluster.isClosed()
```

They are related, but they are not interchangeable.

## **3.1 Public state-inspection API**

| Member           | Signature / type          | Exact condition                                       | Returns       | Classification           |
| ---------------- | ------------------------- | ----------------------------------------------------- | ------------- | ------------------------ |
| `status`         | String property           | Current coordinator state                             | Status string | Public operational state |
| `ready`          | Boolean property          | Set after successful initial topology discovery       | Boolean       | Public operational state |
| `isReady()`      | `isReady(): boolean`      | `ready && status === 'ready'`                         | Boolean       | Public instance API      |
| `isConnecting()` | `isConnecting(): boolean` | Status is `connecting` or `refreshing`                | Boolean       | Public instance API      |
| `isClosed()`     | `isClosed(): boolean`     | Internal closure marker is set, or status is `closed` | Boolean       | Public instance API      |

## **3.2 `ready` and `isReady()` are deliberately different**

During a topology refresh:

```txt
ready       === true
status      === 'refreshing'
isReady()   === false
```

The existing topology remains installed, but the strict readiness predicate returns `false` until the refresh returns the status to `ready`.

During normal operation:

```txt
ready       === true
status      === 'ready'
isReady()   === true
```

## **3.3 `isConnecting()` includes topology refresh**

`isConnecting()` returns `true` for:

```txt
connecting
refreshing
```

It does not mean that a new TCP socket is necessarily being opened. A routine topology refresh also satisfies this predicate.

It does not return `true` for:

* `wait`
* `ready`
* `closing`
* `closed`
* A standalone node client’s own reconnecting state

## **3.4 `isClosed()` becomes true before shutdown finishes**

`close()` synchronously sets the internal closure marker before its first awaited cleanup operation. Therefore:

```txt
status      === 'closing'
isClosed()  === true
```

Cleanup may still be in progress while `isClosed()` already reports `true`.

---

# **4. Readiness Across `isReady()`, `snapshot()`, and `health()`**

The public operational views apply different readiness tests.

| Surface                             | Readiness test                                              |
| ----------------------------------- | ----------------------------------------------------------- |
| `isReady()`                         | `ready && status === 'ready'`                               |
| `snapshot().ready`                  | Raw `ready` boolean                                         |
| `health().readiness`                | Raw `ready` boolean                                         |
| `health().status`                   | Internal closed marker, then raw `ready`, then topology age |
| `registry.snapshot().nodes[].ready` | Readiness of each instantiated standalone node client       |

These differences are visible during refresh and failed startup.

## **4.1 Observable state combinations**

| Scenario                      | `status`     | `ready` | `isReady()` | `isClosed()` | `health().status`  | `health().liveness` |
| ----------------------------- | ------------ | ------: | ----------: | -----------: | ------------------ | ------------------- |
| Newly constructed             | `wait`       | `false` |     `false` |      `false` | `not_ready`        | `ok`                |
| Seed discovery active         | `connecting` | `false` |     `false` |      `false` | `not_ready`        | `ok`                |
| Fully ready                   | `ready`      |  `true` |      `true` |      `false` | `ok` or `degraded` | `ok`                |
| Topology refresh active       | `refreshing` |  `true` |     `false` |      `false` | `ok` or `degraded` | `ok`                |
| All startup seeds exhausted   | `closed`     | `false` |     `false` |       `true` | `not_ready`        | `ok`                |
| Coordinated shutdown active   | `closing`    | `false` |     `false` |       `true` | `closed`           | `failed`            |
| Coordinated shutdown complete | `closed`     | `false` |     `false` |       `true` | `closed`           | `failed`            |

> **Operational implication**
>
> After startup-seed exhaustion, `isClosed()` is `true`, but `health().status` is `not_ready` rather than `closed`. The registry has not necessarily been cleaned up. After explicit `close()`, health reports `closed`.

---

# **5. Automatic Connection Scheduling**

Unless explicitly suppressed, the constructor schedules connection work through `queueMicrotask()`:

```js
if (
  options.autoConnect !== false &&
  options.lazyConnect !== true
) {
  queueMicrotask(() => {
    this.connect().catch((error) => this._emitError(error));
  });
}
```

## **5.1 Auto-connect matrix**

| `autoConnect` | `lazyConnect` | Connection queued |
| ------------- | ------------- | ----------------: |
| Omitted       | Omitted       |               Yes |
| `true`        | Omitted       |               Yes |
| Omitted       | `false`       |               Yes |
| `true`        | `false`       |               Yes |
| `false`       | Any value     |                No |
| Any value     | `true`        |                No |

The comparisons are exact:

* Only `autoConnect === false` disables through that option.
* Only `lazyConnect === true` disables through that option.

## **5.2 Listener-registration timing**

Because connection is queued as a microtask, synchronous listener registration immediately after construction occurs before the queued `connect()` callback:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster([
  { host: '127.0.0.1', port: 7000 },
]);

cluster.on('seed:error', ({ seed, error }) => {
  console.error('Seed failed:', seed, error);
});

cluster.on('error', (error) => {
  console.error('Automatic cluster connection failed:', error);
});
```

The listeners above are installed before the constructor-scheduled connection call begins.

## **5.3 Auto-connect failure handling**

The queued call attaches a rejection handler:

```js
this.connect().catch((error) => this._emitError(error));
```

The final connection rejection is therefore consumed by the constructor path.

`_emitError()` emits only when an `error` listener already exists:

```js
if (this.listenerCount('error')) {
  this.emit('error', error);
}
```

Consequences:

* With an `error` listener, the final auto-connect failure is emitted.
* Without an `error` listener, no cluster-level `error` event is produced.
* The final rejection does not become unhandled through this constructor path.
* Per-seed `seed:error` events still occur independently.
* Explicit `await cluster.connect()` failures reject the caller’s Promise rather than automatically invoking `_emitError()`.

---

# **6. Manual and Lazy Connection**

Use both options when construction and startup should be separated deterministically:

```js
const cluster = createCluster(nodes, {
  autoConnect: false,
  lazyConnect: true,
});
```

The instance remains in:

```txt
status === 'wait'
ready === false
```

until an operation starts connection work.

## **6.1 Explicit connection**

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
  console.error('Cluster error:', error);
});

cluster.on('seed:error', ({ seed, error }) => {
  console.error('Seed rejected:', seed, error);
});

try {
  const connected = await cluster.connect();

  console.log(connected === cluster); // true
  console.log(cluster.status);        // 'ready'
  console.log(cluster.isReady());     // true
} finally {
  await cluster.close({ drain: false });
}
```

## **6.2 Demand-triggered connection**

Several public methods call `connect()` when strict readiness is false, including:

* `sendCommand()`
* `sendCommandToKey()`
* Direct pipeline execution
* `acquireRole()`
* `forEachNode()`

Regular subscription methods reach the same behavior through the internal coordinator-client selector.

Connection is not universally triggered by every public helper. APIs that immediately require an installed topology can fail when used before connection if they do not call `connect()` first.

---

# **7. `connect()`**

## **7.1 Signature**

```js
async connect(): Promise<RedisCluster>
```

| Characteristic            | Behavior                                                          |
| ------------------------- | ----------------------------------------------------------------- |
| Parameters                | None                                                              |
| Return                    | Promise resolving to the same `RedisCluster` instance             |
| Already ready             | Resolves to the current instance                                  |
| Connection already active | Adopts the existing in-flight connection operation                |
| New connection            | Sets `status = 'connecting'` and begins sequential seed discovery |
| Success                   | Resolves to the current instance                                  |
| Failure                   | Rejects                                                           |
| Input mutation            | None                                                              |
| Cluster event on entry    | None                                                              |
| Stability                 | Public instance API                                               |

There is no cluster-level `connect` event.

## **7.2 Already-ready behavior**

```js
if (this.isReady()) {
  return this;
}
```

Calling `connect()` while fully ready does not:

* Probe startup nodes again.
* Refresh topology.
* Reschedule the refresh timer.
* Emit another `ready` event.

It resolves to the current instance.

## **7.3 In-flight operation sharing**

```js
if (this._connectPromise) {
  return this._connectPromise;
}
```

Only one seed-discovery operation is started while `_connectPromise` is present.

Concurrent calls therefore share the result of one internal operation:

```js
const first = cluster.connect();
const second = cluster.connect();

const [a, b] = await Promise.all([first, second]);

console.log(a === cluster); // true
console.log(b === cluster); // true
```

Because `connect()` itself is declared `async`, callers should rely on shared work and equivalent settlement rather than Promise object identity.

## **7.4 New connection attempt**

For a new attempt, `connect()` performs these synchronous state changes before beginning asynchronous seed work:

```js
this._closed = false;
this.status = 'connecting';
```

It then stores the active operation:

```js
this._connectPromise = this
  ._connectFromSeeds()
  .finally(() => {
    this._connectPromise = null;
  });
```

The internal marker is cleared after either success or failure, allowing another explicit connection attempt later.

## **7.5 No cluster-level timeout or abort parameter**

The signature accepts no options:

```js
connect()
```

The cluster coordinator does not expose a connection-specific:

* `timeoutMs`
* `AbortSignal`
* Retry count
* Startup retry delay
* Backoff strategy

The per-node registry and standalone client apply their own connection timeout behavior. The cluster coordinator itself does not provide a way to cancel the complete seed loop.

---

# **8. `connectAsync()`**

## **8.1 Signature**

```js
connectAsync(): Promise<RedisCluster>
```

Its complete implementation is:

```js
connectAsync() {
  return this.connect();
}
```

`connectAsync()` is a direct alias. It has no separate:

* Timeout handling.
* Abort handling.
* Event registration.
* State machine.
* Return shape.
* Error transformation.

> **Do not transfer standalone-client assumptions**
>
> The standalone `RawNodeRedis.connectAsync()` accepts timeout and signal options. The cluster-level `connectAsync()` defined in this target does not. Extra arguments passed to the cluster method are not consumed by its implementation.

---

# **9. Sequential Seed Discovery**

The internal seed loop processes normalized startup nodes in array order:

```js
for (const seed of this.startupNodes) {
  // One attempt is awaited before the next begins.
}
```

Seed attempts are not parallelized.

## **9.1 Per-seed algorithm**

```txt
Take next normalized startup seed
              │
              ▼
registry.getByEndpoint(seed, { role: 'topology' })
              │
       ┌──────┴──────┐
       │             │
  connection      connection
   succeeds         fails
       │             │
       ▼             ▼
refreshTopology()  seed:error
 reason: startup      │
 force: true          ▼
       │          next seed
 ┌─────┴─────┐
 │           │
success    failure
 │           │
 ▼           ▼
ready      seed:error
             │
             ▼
          next seed
```

A startup node is accepted only after both its node-client connection and topology refresh succeed.

## **9.2 Why seed attempts are sequential**

The executable loop uses one `await` per seed. This provides deterministic seed ordering:

```txt
seed 0 attempted
   │
   ├─ success ─► stop
   │
   └─ failure
          │
          ▼
seed 1 attempted
```

The implementation does not race all seeds and select the first network response.

## **9.3 A seed is an entry point, not a permanent coordinator**

The successful startup client is supplied directly to the initial topology refresh.

Later refreshes without an explicitly supplied client choose from known masters through the coordinator selector, falling back to startup endpoints only when no known master is available.

The initially successful seed therefore does not become a permanent, fixed command coordinator.

---

# **10. Registry Acquisition of a Seed Client**

For each seed, the cluster calls:

```js
this.registry.getByEndpoint(seed, {
  role: 'topology',
});
```

`ClusterNodeRegistry` then:

1. Normalizes and maps the endpoint.
2. Computes its endpoint identity.
3. Reuses an existing non-closed client when one is already registered.
4. Otherwise creates a standalone node client.
5. Stores the client and node metadata.
6. Installs node-event forwarding.
7. Awaits the client’s readiness.
8. Returns the connected client.

For newly created node clients, the registry forces:

```js
{
  driver: 'standalone',
  autoConnect: false,
  lazyConnect: true,
  role: 'topology',
  publisher: {
    enabled: false,
  },
}
```

The standalone client is therefore not left to its constructor’s auto-connect behavior. The registry explicitly awaits `client.connectAsync()`. 

## **10.1 Existing-client reuse**

A registered client is returned immediately when:

```js
client && !client.isClosed()
```

A closed client is removed from the client map before a replacement is created.

This matters when a previous seed’s transport connected successfully but topology discovery failed. The registry client can remain open and be reused on a later connection attempt.

## **10.2 Per-node timeout source**

The registry calls:

```js
client.connectAsync({
  timeoutMs:
    options.connectTimeoutMs ||
    clientOptions.connectTimeout,
});
```

The cluster seed loop supplies no `connectTimeoutMs`, so the forwarded node-client `connectTimeout` is used when configured.

The current standalone client’s `connectAsync()`:

* Resolves on its `ready` event.
* Rejects on its `error` event.
* Can apply its configured connection timeout.
* Cleans up its temporary readiness/error listeners after settlement. 

The cluster coordinator does not itself define socket, TLS, authentication, bootstrap, or reconnect details for that client.

## **10.3 Node-client connection failure**

When `client.connectAsync()` rejects, the registry:

1. Removes the client from `clients`.
2. Removes its metadata.
3. Calls `client.disconnect()` when available.
4. Throws a `RedisTopologyError`.

The registry error is:

```txt
Failed to connect to Redis Cluster node <endpoint-id>: <cause-message>
```

with code:

```txt
REDIS_CLUSTER_NODE_CONNECT_FAILED
```

The cluster seed loop receives that error, emits `seed:error`, and proceeds to the next startup node.

## **10.4 Topology failure after connection**

Registry cleanup applies to a client connection failure.

If the node client becomes ready but the subsequent topology refresh fails, `_connectFromSeeds()` catches the topology error directly. It does not remove that already-connected client from the registry.

Such a client remains registry-owned until later removal or cluster cleanup.

---

# **11. Topology Discovery as the Readiness Gate**

After acquiring a connected topology-role client, the cluster calls:

```js
await this.refreshTopology({
  client,
  reason: 'startup',
  force: true,
});
```

`force: true` means startup discovery does not simply adopt an unrelated in-flight refresh operation.

## **11.1 Startup request/reply separation**

| Layer                  | Behavior                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Through the seed client, the coordinator attempts `CLUSTER SHARDS` when enabled and uses `CLUSTER SLOTS` when needed |
| Redis normally replies | ⚠️ External Redis behavior: a topology reply or Redis error                                                          |
| `ClusterTopology` does | Parses and validates the topology under the configured coverage policy                                               |
| `RedisCluster` exposes | `connect()` resolves only after a topology is accepted; `ready` includes a topology snapshot                         |

A connected seed whose topology reply is invalid, unusable, incomplete under the active policy, or otherwise rejected is treated as a failed seed for startup purposes.

## **11.2 Startup refresh does not enter `refreshing`**

The refresh implementation enters `refreshing` only when:

```js
this.ready === true
```

During initial startup:

```txt
ready  === false
status === 'connecting'
```

The startup topology request therefore leaves the coordinator in `connecting` until `_connectFromSeeds()` explicitly marks it ready.

---

# **12. Successful Startup Sequence**

After a topology refresh succeeds, the seed loop executes:

```js
this.ready = true;
this.status = 'ready';
this._scheduleRefresh();
this.emit('ready', {
  topology: this.topology.snapshot(),
});
return this;
```

## **12.1 Exact success order**

```txt
Topology accepted
      │
      ├─► topology property already replaced
      ├─► topology event already emitted
      │
      ▼
ready = true
      │
      ▼
status = 'ready'
      │
      ▼
schedule periodic refresh
      │
      ▼
emit ready
      │
      ▼
resolve connect() with RedisCluster
```

## **12.2 `topology` precedes `ready` during startup**

The topology refresh emits `topology` before returning to the seed loop.

As a result, a startup `topology` listener normally observes:

```txt
status    === 'connecting'
ready     === false
isReady() === false
```

The later `ready` listener observes:

```txt
status    === 'ready'
ready     === true
isReady() === true
```

## **12.3 `ready` is not emitted for every refresh**

The cluster-level `ready` event is emitted after successful seed discovery.

Normal periodic or explicit topology refreshes emit `topology`, but they do not emit another cluster-level `ready` event.

Calling `connect()` when already ready also does not emit it again.

---

# **13. Failed Seed Handling**

Every seed failure is captured as:

```js
{
  seed: endpointId(seed),
  error: error?.message || String(error),
}
```

for the final aggregate details.

The original error is also emitted immediately:

```js
this.emit('seed:error', {
  seed,
  error,
});
```

## **13.1 `seed:error` payload**

| Field   | Value                                                        |
| ------- | ------------------------------------------------------------ |
| `seed`  | The normalized startup-node object currently being attempted |
| `error` | The original connection or topology error                    |

The final aggregate stores the endpoint identifier and message, not the complete original error object.

Applications needing the original error code or cause should inspect `seed:error`.

## **13.2 A seed can fail at multiple stages**

| Failure stage                  | Example origin                | Cluster behavior                                       |
| ------------------------------ | ----------------------------- | ------------------------------------------------------ |
| Registry is closed             | `ClusterNodeRegistry`         | Emits `seed:error`; tries next seed                    |
| Endpoint/client connection     | Registry or standalone client | Emits `seed:error`; tries next seed                    |
| Client readiness timeout       | Standalone client             | Emits `seed:error`; tries next seed                    |
| Topology Redis command         | Redis server or transport     | Emits `seed:error`; tries next seed                    |
| Topology parsing               | `ClusterTopology`             | Emits `seed:error`; tries next seed                    |
| Coverage validation            | `ClusterTopology`             | Emits `seed:error`; tries next seed                    |
| Topology event listener throws | Application listener          | Treated as refresh/seed failure                        |
| Ready event listener throws    | Application listener          | Caught by the seed attempt and treated as seed failure |

---

# **14. All Seeds Unreachable or Unusable**

When the loop exhausts every startup node:

```js
this.status = 'closed';
```

It then rejects with:

```txt
Could not connect to any Redis Cluster startup node.
```

using code:

```txt
REDIS_CLUSTER_SEEDS_UNREACHABLE
```

## **14.1 Final error shape**

| Field                           | Value                                                  |
| ------------------------------- | ------------------------------------------------------ |
| Error class                     | `RedisTopologyError`                                   |
| Code                            | `REDIS_CLUSTER_SEEDS_UNREACHABLE`                      |
| Message                         | `Could not connect to any Redis Cluster startup node.` |
| `details`                       | Array of `{ seed, error }` summaries                   |
| Delivery                        | Rejected `connect()` / `connectAsync()` Promise        |
| Cluster status before rejection | `closed`                                               |

## **14.2 No automatic cluster-level retry loop**

After all seeds fail, the coordinator does not schedule a startup retry timer or backoff loop.

The active `_connectPromise` is cleared by `finally()`. The application may call `connect()` again while the registry remains open.

```js
try {
  await cluster.connect();
} catch (error) {
  console.error(error.code); // REDIS_CLUSTER_SEEDS_UNREACHABLE

  // A later explicit retry begins another sequential seed loop.
  await cluster.connect();
}
```

Whether the second attempt succeeds depends on the startup endpoints and the still-open registry.

## **14.3 Failed startup is not coordinated shutdown**

Seed exhaustion does not call:

```js
registry.close()
```

It also does not set the internal resource-closure marker.

A connected seed whose transport succeeded but whose topology failed may still be retained by the registry.

Always close a discarded cluster instance even after `connect()` rejects:

```js
try {
  await cluster.connect();
} finally {
  await cluster.close({ drain: false });
}
```

---

# **15. Retrying After Failure Versus Connecting After `close()`**

These cases have different outcomes.

## **15.1 Retry after seed exhaustion**

After seed exhaustion:

```txt
status          === 'closed'
isClosed()      === true
registry.closed === false
```

A new `connect()` call resets the coordinator status to `connecting` and can retry the startup nodes.

## **15.2 Call after explicit `close()`**

After coordinated shutdown:

```txt
status          === 'closed'
isClosed()      === true
registry.closed === true
```

`connect()` itself does not reject immediately merely because `_closed` was set; it resets that marker and begins a seed loop.

However, each registry acquisition fails because the existing registry is closed. The coordinator does not construct a replacement registry.

> **Lifecycle rule**
>
> A failed startup can be retried while the registry remains open. A coordinator that has completed `close()` is not restartable through `connect()` in this implementation.

---

# **16. Topology Refresh as a Lifecycle State**

Once the cluster is ready, `refreshTopology()` temporarily changes the status:

```txt
ready ──► refreshing ──► ready
```

The `ready` boolean remains `true`.

## **16.1 Successful refresh**

A normal successful refresh:

1. Saves the previous status.
2. Sets `status = 'refreshing'`.
3. Obtains and validates a topology.
4. Replaces the topology.
5. Emits `topology`.
6. Sets `status = 'ready'`.
7. Resolves with the new `ClusterTopology`.

The `topology` event is emitted before status restoration. A listener invoked by that event normally sees:

```txt
status    === 'refreshing'
ready     === true
isReady() === false
```

## **16.2 Failed refresh**

When a refresh rejects while the cluster was ready:

* `ready` remains `true`.
* The previous topology remains installed unless failure occurred after assignment.
* The topology-failure metric is incremented.
* Status is restored, normally to `ready`.
* The `refreshTopology()` Promise rejects.

The target does not set cluster readiness to false merely because one refresh failed.

## **16.3 Refresh Promise coordination**

The module maintains `_refreshPromise` independently from `_connectPromise`.

For a non-forced call:

```js
if (this._refreshPromise) {
  return this._refreshPromise;
}
```

No second normal refresh task starts.

A call with:

```js
{ force: true }
```

starts another refresh even when a refresh is already active.

Startup discovery always uses `force: true`.

---

# **17. Periodic Topology Refresh**

Periodic refresh is scheduled only after successful initial startup.

```js
this._scheduleRefresh();
```

## **17.1 Scheduling rules**

The timer is not created when:

* The numeric interval is not finite.
* The interval is `0` or negative.
* A refresh timer already exists.

Otherwise:

```js
setInterval(() => {
  this.refreshTopology({
    reason: 'interval',
  }).catch((error) => {
    this.emit('topology:error', error);
  });
}, interval);
```

The timer is unreferenced when the runtime supports `unref()`:

```js
this._refreshTimer.unref?.();
```

The periodic timer therefore does not, by itself, keep the Node.js process running. 

## **17.2 Default interval**

The constructor’s default is:

```txt
30,000 ms
```

Set:

```js
topologyRefreshIntervalMs: 0
```

to suppress the periodic timer.

## **17.3 Periodic failure**

A failed periodic refresh:

* Rejects the internal refresh Promise.
* Is converted into a `topology:error` event by the timer callback.
* Does not clear the existing `ready` boolean.
* Does not close node clients.
* Does not start a cluster-level seed retry loop.
* Leaves the previous topology available.

---

# **18. Node-Level Connection State**

Cluster-level readiness and node-level readiness are separate.

```txt
RedisCluster
    │
    ├─ ready topology
    │
    └─ ClusterNodeRegistry
           ├─ node client A: ready
           ├─ node client B: reconnecting
           └─ node client C: not yet created
```

## **18.1 Node clients are created on demand**

A successful topology can describe nodes that do not yet have registry clients.

The registry creates a standalone client when a route, seed, role, subscription, or other operation first requests that node.

Therefore:

```txt
cluster.isReady() === true
```

does not mean:

```txt
one connected client exists for every topology node
```

## **18.2 Node disconnection does not clear cluster readiness**

The cluster forwards node lifecycle events, but the forwarding handlers do not mutate:

```txt
cluster.ready
cluster.status
cluster.topology
```

A node client can emit disconnect or reconnecting information while the coordinator remains:

```txt
ready === true
status === 'ready'
isReady() === true
```

The application must use node events, registry snapshots, command errors, and health data when it needs per-node operational visibility.

## **18.3 No cluster-level `reconnecting` status**

This module does not assign:

```txt
status = 'reconnecting'
```

Node reconnect activity is exposed through `node:reconnecting`.

The cluster’s `isConnecting()` predicate does not include node-level reconnect activity.

## **18.4 No cluster-level `node:ready` forwarding**

`ClusterNodeRegistry` emits `node:ready`, but `_forwardRegistryEvents()` forwards only:

```txt
node:error
node:disconnect
node:reconnecting
```

Consumers should use the cluster-level `ready` event for initial coordinator readiness. This target does not expose registry `node:ready` as a cluster event.

---

# **19. Lifecycle Event Inventory**

| Event               | Payload                                    | Origin                                 | When it fires                                                           | State implications                                                                               |
| ------------------- | ------------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `topology`          | `ClusterTopology.snapshot()`               | `RedisCluster`                         | A topology refresh is accepted                                          | During startup, status is still `connecting`; during later refresh, status is still `refreshing` |
| `ready`             | `{ topology: ClusterTopology.snapshot() }` | `RedisCluster`                         | Initial seed discovery and topology refresh succeed                     | `ready === true`, `status === 'ready'`                                                           |
| `seed:error`        | `{ seed, error }`                          | `RedisCluster`                         | One startup seed fails connection or topology discovery                 | Another seed is attempted unless the listener interrupts                                         |
| `error`             | Final connection error                     | `RedisCluster` auto-connect path       | Constructor-scheduled connection rejects and an `error` listener exists | No emission when no listener exists                                                              |
| `topology:error`    | Error                                      | Periodic or background refresh wrapper | A wrapped background refresh rejects                                    | Existing readiness is not automatically cleared                                                  |
| `node:error`        | `{ id, error }`                            | Forwarded registry event               | A registered node client emits `error`                                  | Cluster state is not changed                                                                     |
| `node:disconnect`   | `{ id, node, args }`                       | Forwarded registry event               | A registered node client emits `disconnect`                             | Cluster state is not changed                                                                     |
| `node:reconnecting` | `{ id, node, args }`                       | Forwarded registry event               | A registered node client emits `reconnecting`                           | Cluster state is not changed                                                                     |
| `close`             | No payload                                 | `RedisCluster`                         | Coordinated cluster cleanup completes                                   | `status === 'closed'`                                                                            |

## **19.1 Events not emitted by this target**

| Event          | Status                                              |
| -------------- | --------------------------------------------------- |
| `connect`      | ❌ Not emitted by `RedisCluster`                     |
| `connecting`   | ❌ Not emitted                                       |
| `state`        | ❌ No cluster-level general state-transition event   |
| `node:ready`   | ❌ Registry event is not forwarded                   |
| `reconnecting` | ❌ No cluster-level event under this unprefixed name |
| `end`          | ❌ Not emitted by this coordinator                   |

---

# **20. Event Listener Error Behavior**

Lifecycle events use direct `EventEmitter.emit()` calls. Listener exceptions are not isolated by this module.

This affects startup ordering:

* A throwing `topology` listener can cause the refresh Promise to reject.
* A throwing `ready` listener is caught by the surrounding seed-attempt block and can cause that seed to be reported as failed.
* A throwing `seed:error` listener can interrupt the seed loop before later seeds are tried.
* A throwing `topology:error` listener can produce an additional rejected callback Promise.
* A throwing node-event listener propagates through the forwarding call.

Use non-throwing lifecycle listeners or catch errors inside the listener:

```js
cluster.on('ready', (event) => {
  try {
    initializeDependentService(event.topology);
  } catch (error) {
    console.error('Dependent initialization failed:', error);
  }
});
```

> **Important**
>
> The cluster’s event system does not provide listener-error isolation. An application listener can alter connection control flow.

---

# **21. Explicit Connection With Full Lifecycle Observation**

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
    { host: '127.0.0.1', port: 7001 },
    { host: '127.0.0.1', port: 7002 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,
    topologyRefreshIntervalMs: 30_000,
  },
);

cluster.on('seed:error', ({ seed, error }) => {
  console.error(
    `Startup seed ${seed.host}:${seed.port} failed:`,
    error,
  );
});

cluster.on('topology', (topology) => {
  console.log('Topology accepted:', {
    generation: topology.generation,
    complete: topology.complete,
    statusDuringEvent: cluster.status,
    strictReadyDuringEvent: cluster.isReady(),
  });
});

cluster.on('ready', ({ topology }) => {
  console.log('Cluster ready:', {
    generation: topology.generation,
    status: cluster.status,
  });
});

cluster.on('node:disconnect', ({ id, args }) => {
  console.error('Cluster node disconnected:', id, args[0]);
});

cluster.on('node:reconnecting', ({ id, args }) => {
  console.warn('Cluster node reconnecting:', id, args[0]);
});

cluster.on('error', (error) => {
  console.error('Cluster error:', error);
});

try {
  await cluster.connect();

  console.log({
    status: cluster.status,
    ready: cluster.ready,
    isReady: cluster.isReady(),
    isConnecting: cluster.isConnecting(),
    isClosed: cluster.isClosed(),
  });
} finally {
  await cluster.close({ drain: true });
}
```

## **21.1 Expected lifecycle**

```txt
connect()
   │
   ▼
status: connecting
   │
   ├─ zero or more seed:error events
   │
   ├─ topology event
   │
   └─ ready event
          │
          ▼
status: ready
```

If all seeds fail, the `connect()` Promise rejects and the `finally` block still closes registry-owned clients.

---

# **22. Joining Constructor Auto-Connect Safely**

Calling `connect()` immediately after an auto-connect-enabled construction is safe from duplicate seed loops:

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster([
  { host: '127.0.0.1', port: 7000 },
  { host: '127.0.0.1', port: 7001 },
]);

cluster.on('error', (error) => {
  console.error('Automatic connection failed:', error);
});

cluster.on('seed:error', ({ seed, error }) => {
  console.error('Seed failed:', seed, error);
});

try {
  // This starts connection before the queued microtask, or joins it if it
  // already started. The queued constructor call does not start a second loop.
  await cluster.connect();

  console.log(cluster.isReady()); // true
} finally {
  await cluster.close({ drain: false });
}
```

The first call creates `_connectPromise`. The constructor’s queued call observes it and adopts the same in-flight operation.

---

# **23. Concurrency Boundaries**

## **23.1 Connection work is deduplicated**

One `_connectPromise` protects the seed loop.

```txt
connect call A ─┐
connect call B ─┼─► one _connectFromSeeds() operation
connect call C ─┘
```

## **23.2 Refresh work is coordinated separately**

`_refreshPromise` is independent of `_connectPromise`.

```txt
connection coordination  → _connectPromise
refresh coordination     → _refreshPromise
```

This distinction permits a connection operation and a refresh operation to overlap under some call sequences.

## **23.3 `refreshing` is not strictly ready**

Because:

```js
isReady() {
  return this.ready && this.status === 'ready';
}
```

`isReady()` returns false while `status === 'refreshing'`.

Several public APIs react to `!isReady()` by calling `connect()`. Since connection and refresh use separate Promise markers, those calls can initiate seed-discovery work while a refresh is active.

No source-defined guarantee serializes every connection request behind every topology refresh.

## **23.4 No coordinator-level cancellation**

The target exposes no signal or cancellation controller for `_connectFromSeeds()`.

Calling `close()` while connection is active does not explicitly cancel the seed loop in this file. Registry closure and the active seed operation can therefore overlap.

No deterministic restart or cancellation contract is established for intentionally concurrent `connect()` and `close()` calls.

---

# **24. Source-Confirmed Lifecycle Limitations**

| Limitation                                   | Behavior                                                                                       |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| No cluster connect timeout parameter         | `connect()` and cluster `connectAsync()` accept no options                                     |
| No cluster connect AbortSignal               | The seed loop has no exposed cancellation signal                                               |
| No automatic retry after seed exhaustion     | Final startup failure rejects and leaves retry to the caller                                   |
| Sequential seed attempts                     | A slow first seed delays later seeds until its delegated attempt settles                       |
| Reachability is not readiness                | A seed must also return an accepted topology                                                   |
| Node readiness is separate                   | Cluster readiness does not mean every topology node is connected                               |
| Node disconnect does not clear readiness     | Node events are forwarded without changing cluster state                                       |
| No cluster `reconnecting` status             | Reconnect activity remains node-scoped                                                         |
| No cluster `state` event                     | Consumers use specific events and visible status fields                                        |
| `ready` differs from `isReady()`             | During refresh, `ready` remains true while `isReady()` is false                                |
| Health differs after seed exhaustion         | `isClosed()` is true, while health remains `not_ready` with liveness `ok` until explicit close |
| Failed topology seeds may remain connected   | The registry removes clients on connection failure, not on later topology failure              |
| Startup failure does not close resources     | The caller should still await `close()`                                                        |
| A closed coordinator is not restartable      | `close()` closes the registry; `connect()` does not construct a replacement                    |
| Listener errors are not isolated             | A throwing listener can interrupt connection or refresh work                                   |
| Refresh and connect can overlap              | `_refreshPromise` and `_connectPromise` are independent                                        |
| No readiness event for individual nodes      | Registry `node:ready` is not forwarded by the cluster                                          |
| Periodic refresh failure preserves readiness | Existing topology and `ready` state remain installed                                           |

---

# **25. Lifecycle Invariants**

After successful `connect()` resolution:

```txt
ready === true
status === 'ready'
isReady() === true
isConnecting() === false
isClosed() === false
topology !== null
_refreshTimer exists only when the configured interval is finite and positive
```

During a normal refresh:

```txt
ready === true
status === 'refreshing'
isReady() === false
isConnecting() === true
isClosed() === false
```

After all startup nodes fail:

```txt
ready === false
status === 'closed'
isReady() === false
isConnecting() === false
isClosed() === true
registry.closed === false
```

After awaited coordinated shutdown:

```txt
ready === false
status === 'closed'
isReady() === false
isConnecting() === false
isClosed() === true
registry.closed === true
_refreshTimer === null
```

---

# **26. Chapter Summary**

The `RedisCluster` connection lifecycle is a topology-readiness process rather than a single-socket connection process.

```txt
connect()
    │
    ▼
sequential startup-node probing
    │
    ▼
standalone topology client ready
    │
    ▼
usable cluster topology accepted
    │
    ▼
cluster ready
```

The defining lifecycle rules are:

* Construction starts in `wait`.
* Auto-connect is queued through a microtask unless disabled.
* `connect()` shares one in-flight seed-discovery operation.
* Cluster `connectAsync()` is a direct alias with no timeout or signal options.
* Startup nodes are attempted sequentially in normalized order.
* Each seed client is created or reused through `ClusterNodeRegistry`.
* A seed is successful only after both client readiness and topology acceptance.
* `topology` is emitted before `ready` during startup.
* All-seed failure sets the status to `closed` and rejects with `REDIS_CLUSTER_SEEDS_UNREACHABLE`.
* Failed startup does not automatically close the registry.
* Periodic refresh changes status to `refreshing` while leaving the raw `ready` flag true.
* Node disconnect and reconnect events do not modify cluster-level readiness.
* Explicit `close()` is terminal because the registry is closed and not recreated.
* Lifecycle event listeners are not isolated from application exceptions.

Reply: “Begin Chapter 4” to continue.
