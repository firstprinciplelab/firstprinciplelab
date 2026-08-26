# **RawNode Redis — `src/redis/skins/cluster/index.js` Documentation**

## **CHAPTER 11 — Regular Pub/Sub, Sharded Pub/Sub, Publishing, and Subscription Handles**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/skins/cluster/index.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/core/pubsub.js`, `src/redis/core/parser.js`, `src/redis/topology/ClusterNodeRegistry.js`, `src/redis/utils/crc16.js`, `src/redis/utils/keyspec.js`, `src/redis/commands/metadata.js`, `package.json`
> Source status: Current source verified for this chapter. 
>
> Subscription acknowledgement, message-handler, JSON parsing, reconnect, and per-node subscriber-connection behavior were verified against the current supporting source. 

# **1. Overview**

`RedisCluster` exposes two distinct Pub/Sub placement models:

1. **Regular Pub/Sub** selects one coordinator node and delegates the complete channel or pattern subscription to that node’s standalone client.
2. **Sharded Pub/Sub** calculates each channel’s Redis Cluster slot, selects that slot’s master, groups channels by master node, and creates one delegated subscription handle per node group.

It also exposes two publishing methods:

```js
publish(channel, payload, options = {})
spublish(channel, payload, options = {})
```

`publish()` sends ordinary `PUBLISH` through the cluster command router. `spublish()` sends `SPUBLISH` while explicitly routing by the channel.

All six subscription methods return an aggregate **callable subscription handle** immediately. Subscription creation proceeds asynchronously, and callers should await:

```js
await subscription.ready();
```

before assuming that Redis has acknowledged every underlying subscription.

| Family              | Public methods                     | Placement                      |
| ------------------- | ---------------------------------- | ------------------------------ |
| Regular channels    | `subscribe()`, `subscribeJSON()`   | One coordinator node           |
| Regular patterns    | `psubscribe()`, `psubscribeJSON()` | One coordinator node           |
| Sharded channels    | `ssubscribe()`, `ssubscribeJSON()` | Channel-slot masters           |
| Ordinary publishing | `publish()`                        | Normal cluster command routing |
| Sharded publishing  | `spublish()`                       | Explicit channel-slot routing  |

> **Regular and sharded Pub/Sub are not interchangeable**
>
> Regular subscriptions are not duplicated across every cluster node by this coordinator. Sharded subscriptions are explicitly placed according to channel slots.

---

# **2. What Problem Does Pub/Sub Coordination Solve?**

## **✔ Challenge 1 — A cluster has several possible subscription endpoints**

A regular Redis subscription must use a long-lived subscriber connection, but a cluster coordinator has no single permanent connection.

`RedisCluster` therefore selects one coordinator node and delegates subscription ownership to that node’s standalone client.

## **✔ Challenge 2 — Sharded channels belong to Redis Cluster slots**

A sharded channel has a slot in the same 16,384-slot space used for keys.

The coordinator must:

1. Calculate each channel’s slot.
2. Resolve the slot’s current master.
3. Group channels assigned to the same master.
4. Create subscriptions on all selected masters.
5. Present one cleanup handle to the caller.

## **✔ Challenge 3 — Subscription creation is asynchronous**

The public method must return before all of these operations necessarily finish:

* Cluster connection or coordinator-client selection.
* Node-client acquisition.
* Dedicated subscriber-connection establishment.
* Redis subscription acknowledgement.
* Multi-node sharded subscription setup.

The returned handle therefore separates creation from readiness.

## **✔ Challenge 4 — Multi-node subscriptions need one lifecycle surface**

A sharded subscription may produce several underlying handles.

Application code should not need to track each node group manually. The aggregate handle coordinates:

```txt
ready
pause
resume
unsubscribe
close
async disposal
```

## **✔ Challenge 5 — Publishing requires different routing rules**

Ordinary `PUBLISH` is treated as keyless by the current keyspec implementation, while `SPUBLISH` must reach the master responsible for the channel’s slot.

The coordinator exposes separate methods so that the routing distinction is explicit.

---

# **3. Public API Summary**

## **3.1 Subscription methods**

| Method                                       | Classification      | Placement                        | Return                    |
| -------------------------------------------- | ------------------- | -------------------------------- | ------------------------- |
| `subscribe(channels, handler, options)`      | Public instance API | One coordinator node             | Aggregate callable handle |
| `psubscribe(patterns, handler, options)`     | Public instance API | One coordinator node             | Aggregate callable handle |
| `subscribeJSON(channels, handler, options)`  | Public instance API | One coordinator node             | Aggregate callable handle |
| `psubscribeJSON(patterns, handler, options)` | Public instance API | One coordinator node             | Aggregate callable handle |
| `ssubscribe(channels, handler, options)`     | Public instance API | Master selected per channel slot | Aggregate callable handle |
| `ssubscribeJSON(channels, handler, options)` | Public instance API | Master selected per channel slot | Aggregate callable handle |

## **3.2 Publishing methods**

| Method                                | Classification      | Routing                        | Return                         |
| ------------------------------------- | ------------------- | ------------------------------ | ------------------------------ |
| `publish(channel, payload, options)`  | Public instance API | Normal `sendCommand()` routing | Promise for parsed Redis reply |
| `spublish(channel, payload, options)` | Public instance API | Forces `routeBy: channel`      | Promise for parsed Redis reply |

## **3.3 APIs not present on `RedisCluster`**

The coordinator does not define cluster-level methods named:

```txt
unsubscribe
punsubscribe
sunsubscribe
publishJSON
spublishJSON
pauseSubscriptions
resumeSubscriptions
```

Subscription cleanup and local pause/resume are available only through the returned aggregate handle.

---

# **4. Placement Mental Model**

## **4.1 Regular subscription**

```txt
cluster.subscribe(channels, handler)
                  │
                  ▼
          aggregate handle returned
                  │
                  ▼ asynchronously
        select one coordinator client
                  │
        ┌─────────┴─────────┐
        │                   │
 known topology master   startup endpoint
        │                   │
        └─────────┬─────────┘
                  ▼
       registry-owned standalone client
                  │
                  ▼
        that client's PubSubManager
                  │
                  ▼
 dedicated subscriber connection(s)
                  │
                  ▼
       SUBSCRIBE / PSUBSCRIBE acknowledgement
                  │
                  ▼
       aggregateHandle.ready() resolves
```

## **4.2 Sharded subscription**

```txt
cluster.ssubscribe(channels, handler)
                  │
                  ▼
          aggregate handle returned
                  │
                  ▼ asynchronously
      calculateSlot(channel 0)
      calculateSlot(channel 1)
      calculateSlot(channel N)
                  │
                  ▼
       select each slot's master
                  │
                  ▼
          group by master node ID
                  │
       ┌──────────┼──────────┐
       ▼          ▼          ▼
    master A   master B   master C
       │          │          │
       ▼          ▼          ▼
   ssubscribe ssubscribe ssubscribe
       │          │          │
       └──────────┼──────────┘
                  ▼
        await all underlying handles
                  │
                  ▼
       aggregateHandle.ready() resolves
```

## **4.3 Publishing**

```txt
publish(channel, payload)
          │
          ▼
['PUBLISH', channel, payload]
          │
          ▼
PUBLISH is keyless in current keyspec
          │
          ▼
round-robin known master


spublish(channel, payload)
          │
          ▼
['SPUBLISH', channel, payload]
routeBy = channel
          │
          ▼
calculate channel slot
          │
          ▼
slot master
```

---

# **5. Aggregate Subscription Handle**

The module-local `aggregateSubscription()` helper creates the public-by-return subscription surface used by every cluster subscription method.

The returned value is a function with attached methods:

```js
const subscription = cluster.subscribe(
  'events',
  handler,
);
```

Calling the function is equivalent to calling `unsubscribe()`:

```js
await subscription();
```

## **5.1 Public-by-return API**

| Member                  | Signature             | Behavior                                                                   | Returns                 |
| ----------------------- | --------------------- | -------------------------------------------------------------------------- | ----------------------- |
| Callable handle         | `subscription()`      | Delegates to `subscription.unsubscribe()`                                  | `Promise<boolean>`      |
| `ready()`               | `ready()`             | Waits for factory completion and every known underlying handle’s readiness | `Promise<subscription>` |
| `pause()`               | `pause()`             | Calls `pause()` on all currently known handles                             | Same aggregate handle   |
| `resume()`              | `resume()`            | Calls `resume()` on all currently known handles                            | Same aggregate handle   |
| `unsubscribe()`         | `unsubscribe()`       | Waits for setup settlement, then all-settled underlying cleanup            | `Promise<boolean>`      |
| `close`                 | Alias                 | Exact alias of `unsubscribe`                                               | `Promise<boolean>`      |
| `[Symbol.asyncDispose]` | Async-disposal method | Exact alias of `unsubscribe`                                               | `Promise<boolean>`      |

## **5.2 What the aggregate does not expose**

The current underlying default subscription handle has additional members such as:

```txt
id
kind
names
paused
closed
on()
once()
off()
```

The cluster aggregate wrapper does not proxy those members.

Therefore, the cluster-level handle does not expose:

* Underlying subscription IDs.
* Node-group membership.
* Channel-name snapshots.
* Underlying `ready`, `pause`, `close`, or error events through `.on()`.
* Per-node handle inspection.
* A public `closed` property.
* A public `paused` property.

---

# **6. Creation and Readiness Lifecycle**

Subscription setup begins asynchronously through:

```js
Promise.resolve().then(factory)
```

The public method returns the aggregate handle before the factory executes.

```txt
method called
    │
    ▼
aggregate handle returned immediately
    │
    ▼ microtask
factory starts
    │
    ├─ select node(s)
    ├─ acquire registry client(s)
    └─ create delegated handle(s)
    │
    ▼
store underlying handles
    │
    ▼
await handle.ready() for every truthy handle
    │
 ┌──┴─────────────────┐
 │                    │
success              failure
 │                    │
 ▼                    ▼
ready() resolves    ready() rejects
with aggregate      with original error
```

## **6.1 `ready()` return**

On success:

```js
const result = await subscription.ready();

console.log(result === subscription); // true
```

The method resolves to the aggregate handle, not to:

* A node-client array.
* A count of subscribed channels.
* An array of Redis acknowledgement replies.
* The underlying subscription handles.

## **6.2 Readiness meaning**

With the current default `PubSubManager`, an underlying handle becomes ready after Redis subscription acknowledgement has been received for all normalized names belonging to that handle.

For a sharded aggregate, readiness requires every successfully created underlying node-group handle to become ready.

## **6.3 Readiness errors**

The aggregate `ready()` Promise can reject because of:

* Cluster connection failure.
* Coordinator-client acquisition failure.
* Missing topology.
* Unmapped channel slot.
* Slot-calculation failure.
* Registry node-client connection failure.
* Invalid or empty subscription input.
* Subscriber-connection failure.
* Redis subscription error.
* A delegated custom-client failure.

> **Always observe `ready()`**
>
> The aggregate begins setup immediately. If its readiness Promise rejects and the application never observes it, the rejection can become operationally unhandled.

---

# **7. Pause and Resume**

```js
subscription.pause();
subscription.resume();
```

Both methods are synchronous and return the same aggregate handle.

## **7.1 Pause behavior**

The aggregate calls `pause()` on every currently known underlying handle.

With the current default `PubSubManager`, pausing:

* Sets a local paused flag.
* Prevents the handler from being dispatched.
* Does not send `UNSUBSCRIBE`, `PUNSUBSCRIBE`, or `SUNSUBSCRIBE`.
* Does not stop Redis from delivering messages to the subscriber connection.
* Does not queue paused messages for later replay.

Messages received while the underlying handle is paused are not delivered to that handler.

## **7.2 Resume behavior**

Resuming clears the underlying local pause flag. It does not replay messages that arrived while paused.

## **7.3 Calling pause before setup**

Immediately after the public method returns, the internal handle array can still be empty:

```js
const subscription = cluster.subscribe('events', handler);

subscription.pause(); // Can be a no-op.
```

The aggregate does not remember a pending pause state for handles created later.

Use:

```js
await subscription.ready();
subscription.pause();
```

when the pause must apply to all underlying handles.

---

# **8. Unsubscribe and Close**

## **8.1 First unsubscribe**

The first call:

```js
const removed = await subscription.unsubscribe();
```

performs these steps:

1. Checks the aggregate `closed` flag.
2. Sets that flag to `true` immediately.
3. Waits for readiness to resolve or reject.
4. Uses the currently known handle array regardless of readiness outcome.
5. Calls each handle’s `unsubscribe()` method, or calls the handle itself when no such method exists.
6. Waits with `Promise.allSettled()`.
7. Returns `true`.

## **8.2 Repeated unsubscribe**

Later calls return `false`:

```js
console.log(await subscription.unsubscribe()); // true
console.log(await subscription.unsubscribe()); // false
```

Concurrent calls have the same behavior: the first marks the aggregate closed; subsequent calls resolve to `false` without waiting for the first cleanup operation.

## **8.3 Cleanup after readiness failure**

`unsubscribe()` deliberately handles both fulfillment and rejection of the readiness Promise:

```txt
ready succeeded ─┐
                 ├─► use known handles
ready failed ────┘
```

It does not rethrow the readiness error merely because setup failed.

Known handles are still given a cleanup attempt.

## **8.4 Underlying cleanup failures**

The aggregate uses `Promise.allSettled()` and does not inspect the settled results.

With the default handles:

* One underlying unsubscribe rejection does not reject aggregate cleanup.
* The aggregate still returns `true`.
* No per-node cleanup result is exposed.

> **Boolean scope**
>
> `true` means that this was the first aggregate cleanup call. It does not prove that every underlying Redis unsubscription command was acknowledged successfully.

## **8.5 Aliases**

These are equivalent:

```js
await subscription();
await subscription.unsubscribe();
await subscription.close();
await subscription[Symbol.asyncDispose]();
```

---

# **9. Regular Pub/Sub Placement**

The regular methods are:

```js
subscribe()
psubscribe()
subscribeJSON()
psubscribeJSON()
```

Each delegates to one client selected by `_coordinatorClient()`.

## **9.1 Coordinator-client selection**

The internal selector behaves as follows:

```txt
Cluster neither ready nor connecting?
        │
        └─► await connect()
                  │
                  ▼
Current topology contains masters?
        │
   ┌────┴────┐
   │         │
  yes        no
   │         │
   ▼         ▼
round-robin  round-robin
master       startup endpoint
```

One subscription call selects one coordinator client.

The method does not:

* Subscribe through every master.
* Subscribe through every replica.
* Group regular channels by slot.
* Pin every regular subscription call to the same node.
* Use the configured replica read policy.
* Measure node latency.

The shared round-robin cursor means separate regular subscription calls can select different masters.

## **9.2 Deterministic startup guidance**

When the cluster is in `wait`, `_coordinatorClient()` can initiate and await `connect()`.

When another cluster connection operation is already marked `connecting`, `_coordinatorClient()` does not join `_connectPromise` directly. If no topology master is currently available, it can fall back to a startup endpoint.

For deterministic placement on a discovered topology master:

```js
await cluster.connect();

const subscription = cluster.subscribe(
  'events',
  handler,
);
```

## **9.3 One coordinator node does not mean one physical connection**

The selected registry client is a standalone `RawNodeRedis` instance.

Its current `PubSubManager` creates dedicated subscriber `RedisConnection` resources rather than placing the selected client’s ordinary command connection permanently into subscription mode.

The flow is:

```txt
RedisCluster
    │ selects one node client
    ▼
RawNodeRedis
    │ owns PubSubManager
    ▼
dedicated subscriber connection(s)
    │
    ▼
Redis node at the selected endpoint
```

A configured `pubsub.poolSize` can create multiple subscriber connections inside that one node client. It does not fan the regular subscription out across different Redis Cluster nodes.

---

# **10. `subscribe()`**

## **10.1 Signature**

```js
subscribe(
  channels,
  handler,
  options = {},
): AggregateSubscriptionHandle
```

## **10.2 Placement and delegation**

The cluster asynchronously performs:

```js
const client = await this._coordinatorClient();

client.subscribe(
  channels,
  handler,
  options,
);
```

The current default node client delegates ordinary channel subscriptions to `PubSubManager`.

## **10.3 Handler contract**

With the current default manager:

```js
handler(payload, channel)
```

| Argument  | Default supporting behavior                                           |
| --------- | --------------------------------------------------------------------- |
| `payload` | Buffer or string according to the node client’s Pub/Sub configuration |
| `channel` | String                                                                |

The handler return value is not used as the subscription result.

A Promise returned by the handler is observed by the manager’s handler scheduler.

## **10.4 Redis request and reply separation**

| Layer                  | Behavior                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `SUBSCRIBE <channel...>` through a dedicated subscriber connection owned by the selected node client |
| Redis normally replies | ⚠️ External Redis behavior: subscription acknowledgements followed by channel messages               |
| `RedisCluster` exposes | An aggregate handle; message payloads reach the supplied handler                                     |
| Aggregate readiness    | Resolves after the underlying handle reports readiness                                               |

## **10.5 No cluster-level ordinary unsubscribe method**

Use:

```js
await subscription.unsubscribe();
```

The cluster object itself has no `unsubscribe(channels)` method.

---

# **11. `psubscribe()`**

## **11.1 Signature**

```js
psubscribe(
  patterns,
  handler,
  options = {},
): AggregateSubscriptionHandle
```

## **11.2 Handler contract**

The current default manager invokes:

```js
handler(payload, channel, pattern)
```

| Argument  | Type under default supporting behavior |
| --------- | -------------------------------------- |
| `payload` | Buffer or string                       |
| `channel` | String                                 |
| `pattern` | String                                 |

The argument order differs from the node client’s optional emitted `pmessage` event. This public handler receives the payload first.

## **11.3 Request and reply separation**

| Layer                  | Behavior                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------- |
| RawNode Redis sends    | `PSUBSCRIBE <pattern...>` through the selected node client’s subscriber connection |
| Redis normally replies | ⚠️ External Redis behavior: pattern acknowledgements and matching messages         |
| `RedisCluster` exposes | Aggregate readiness, local pause/resume, aggregate cleanup, and handler delivery   |

## **11.4 No sharded-pattern equivalent**

The target defines no method for sharded pattern subscriptions.

The following are ❌ **not implemented**:

```txt
spsubscribe()
spsubscribeJSON()
spunsubscribe()
```

---

# **12. Regular JSON Subscriptions**

The JSON methods are:

```js
subscribeJSON(channels, handler, options = {})
psubscribeJSON(patterns, handler, options = {})
```

They use the same one-coordinator-node placement as the raw regular subscription methods.

## **12.1 Channel handler**

```js
handler(parsedValue, channel)
```

## **12.2 Pattern handler**

```js
handler(parsedValue, channel, pattern)
```

## **12.3 JSON parsing boundary**

The selected node client’s current `PubSubManager` parses the incoming payload before invoking the handler.

The cluster coordinator itself does not perform:

* `JSON.parse()`.
* Worker selection.
* JSON ordering.
* JSON error handling.
* Payload detection.

Those responsibilities are delegated.

## **12.4 Default delegated detection behavior**

The current manager defaults `pubsub.json.detect` to enabled.

With detection enabled, it attempts JSON parsing only when the first non-whitespace payload character is:

```txt
{
[
```

Consequences include:

* JSON objects are eligible.
* JSON arrays are eligible.
* JSON strings, numbers, booleans, and `null` do not pass the default shape detector.
* A parsed JavaScript value of `null` is not dispatched to the JSON handler.
* A non-JSON-looking payload is ignored by the JSON handler rather than delivered as raw text.

Set manager-level:

```js
{
  pubsub: {
    json: {
      detect: false,
    },
  },
}
```

when the delegated manager should attempt to parse JSON primitive forms as well. A parsed `null` remains suppressed by the current manager.

## **12.5 Parse errors**

A JSON parse failure:

* Does not call the JSON handler.
* Increments delegated manager JSON-error state.
* Produces a `pubsub:json_error` event on the selected node client.

The cluster registry does not forward that node-client event onto `RedisCluster`.

---

# **13. Sharded Pub/Sub Placement**

The sharded methods are:

```js
ssubscribe()
ssubscribeJSON()
```

They do not use `_coordinatorClient()`.

Instead, they calculate and select a master for every channel.

## **13.1 Exact algorithm**

```js
const list = Array.isArray(channels)
  ? channels
  : [channels];
```

For each channel:

```js
const slot = calculateSlot(channel);

const node = this._selectNode(
  slot,
  { readOnly: false },
  { readPolicy: 'master' },
);
```

Channels are then grouped by:

```js
node.id
```

For every group, the coordinator concurrently performs:

```js
const client = await registry.get(group.node);

client.ssubscribe(
  group.channels,
  handler,
  options,
);
```

or the JSON equivalent.

## **13.2 Master-only behavior**

Sharded subscriptions always use the slot master.

They do not consult:

* Cluster-level `readPolicy`.
* Per-call `options.readPolicy`.
* Replica health.
* Replica round-robin selection.

## **13.3 Grouping unit**

Channels are grouped by master node ID, not by:

* Individual slot.
* Endpoint string.
* Channel name.
* Hash tag.

Several channel slots owned by one master can be represented by one delegated `ssubscribe()` call.

The current node client’s own Pub/Sub connection pool may further distribute names across subscriber connections at the same endpoint.

## **13.4 Concurrent node-group creation**

The cluster uses `Promise.all()` for the master groups.

Registry acquisition and delegated handle creation can therefore proceed concurrently on several masters.

## **13.5 No automatic connection**

`ssubscribe()` and `ssubscribeJSON()` do not call `connect()` before `_selectNode()`.

Their aggregate factory runs asynchronously, so the public method still returns a handle, but `ready()` normally rejects with:

```txt
REDIS_CLUSTER_TOPOLOGY_MISSING
```

when no topology is installed.

Use:

```js
await cluster.connect();

const subscription = cluster.ssubscribe(
  channels,
  handler,
);

await subscription.ready();
```

## **13.6 No topology redirection loop during setup**

The setup path delegates directly to per-node subscription methods. It does not use `_executeRouted()`.

Subscription creation therefore does not receive cluster-level:

* `MOVED` parsing.
* `ASK` handling.
* Forced-endpoint retry.
* Transient backoff.
* Route history.
* Redirect-limit handling.

---

# **14. `ssubscribe()`**

## **14.1 Signature**

```js
ssubscribe(
  channels,
  handler,
  options = {},
): AggregateSubscriptionHandle
```

## **14.2 Handler contract**

The current default manager invokes:

```js
handler(payload, channel)
```

| Argument  | Default supporting behavior |
| --------- | --------------------------- |
| `payload` | Buffer or string            |
| `channel` | String                      |

## **14.3 Redis request and reply separation**

| Layer                     | Behavior                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `RedisCluster` calculates | One slot per channel and the responsible master for each slot                          |
| RawNode Redis sends       | `SSUBSCRIBE <channel...>` through subscriber resources on each selected master         |
| Redis normally replies    | ⚠️ External Redis behavior: sharded-subscription acknowledgements and sharded messages |
| `RedisCluster` exposes    | One aggregate handle over all created master-group handles                             |

## **14.4 Server support**

The coordinator reports:

```js
shardedPubSub: true
```

from `capabilities()`.

That is a declarative coordinator capability. It is not an independent server-version or command-permission probe.

Actual `SSUBSCRIBE`, `SUNSUBSCRIBE`, and `SPUBLISH` support is ⚠️ **external Redis behavior**.

---

# **15. `ssubscribeJSON()`**

## **15.1 Signature**

```js
ssubscribeJSON(
  channels,
  handler,
  options = {},
): AggregateSubscriptionHandle
```

## **15.2 Handler contract**

```js
handler(parsedValue, channel)
```

Placement is identical to `ssubscribe()`:

```txt
channel
   │
   ▼
slot
   │
   ▼
slot master
   │
   ▼
master-group subscription
```

JSON parsing is delegated independently within each selected node client.

There is no cluster-wide ordering coordinator across different master groups.

---

# **16. Subscription Input Normalization and Edge Cases**

## **16.1 Regular input**

Regular inputs are passed to the selected node client.

The current default `PubSubManager`:

* Accepts one value or an array.
* Removes `null` and `undefined`.
* Deduplicates names.
* Distinguishes textual and binary identities.
* Copies wire values into its subscription records.
* Rejects when no usable channel or pattern remains.

The readiness Promise can reject with messages such as:

```txt
SUBSCRIBE requires at least one channel or pattern.
PSUBSCRIBE requires at least one channel or pattern.
```

## **16.2 Sharded input**

The cluster wraps only non-array values:

```js
const list = Array.isArray(channels)
  ? channels
  : [channels];
```

It performs slot calculation before the delegated manager’s name normalization.

Use valid string or binary channel values. Do not rely on the delegated manager to discard an invalid value before slot calculation.

## **16.3 Empty-array difference**

An empty regular subscription eventually reaches the node manager and rejects readiness.

An empty sharded subscription creates zero groups:

```js
Promise.all([]);
```

Its aggregate handle becomes ready with no underlying handles.

```js
await cluster.connect();

const subscription = cluster.ssubscribe(
  [],
  () => {},
);

await subscription.ready(); // Resolves as a no-op aggregate.
```

No Redis subscription is created in that case.

## **16.4 Handler validation**

The cluster wrapper does not verify that `handler` is a function.

The current default node manager treats a non-function handler as `null`, meaning that the subscription can become active but no application callback is dispatched.

Use a callable handler unless a deliberately silent subscription is required.

---

# **17. Handler Payload and Argument Matrix**

| Method             | Handler signature                 | Payload processing     |
| ------------------ | --------------------------------- | ---------------------- |
| `subscribe()`      | `(payload, channel)`              | Raw Buffer or string   |
| `psubscribe()`     | `(payload, channel, pattern)`     | Raw Buffer or string   |
| `subscribeJSON()`  | `(parsedValue, channel)`          | Delegated JSON parsing |
| `psubscribeJSON()` | `(parsedValue, channel, pattern)` | Delegated JSON parsing |
| `ssubscribe()`     | `(payload, channel)`              | Raw Buffer or string   |
| `ssubscribeJSON()` | `(parsedValue, channel)`          | Delegated JSON parsing |

## **17.1 Raw payload mode**

The current manager calculates raw payload mode as follows:

```txt
pubsub.returnBuffers explicitly present?
        │
        ├─ true  ─► Buffer payloads
        └─ other ─► string payloads

option absent?
        │
        └─ Buffer payloads only when pubsub.json.enabled === true
```

Therefore, the default without Pub/Sub JSON enablement is a string payload.

## **17.2 Channel and pattern types**

Channel and pattern arguments supplied to handlers are converted to strings by the current manager, even when their wire representation was binary.

## **17.3 Handler result**

Handler return values are not sent to Redis and are not returned through the aggregate handle.

Async handlers are scheduled and observed by the delegated manager.

---

# **18. Delegated Pub/Sub Configuration**

`RedisCluster` does not interpret a `pubsub` option itself, but the constructor’s options are forwarded through `ClusterNodeRegistry` to each standalone node client.

The current node-client `PubSubManager` reads these manager-level options:

| Option                         |                Default | Meaning                                                    |
| ------------------------------ | ---------------------: | ---------------------------------------------------------- |
| `pubsub.poolSize`              |                    `1` | Subscriber connections per selected standalone node client |
| `pubsub.maxHandlerConcurrency` |                   `64` | Maximum concurrent handler executions per node client      |
| `pubsub.maxBacklog`            |               `10_000` | Maximum queued handler work                                |
| `pubsub.handlerOverflow`       |        `'drop-oldest'` | Backlog overflow policy                                    |
| `pubsub.handlerTimeoutMs`      |                    `0` | Handler timeout; zero disables it                          |
| `pubsub.returnBuffers`         |               Computed | Raw payload Buffer/string behavior                         |
| `pubsub.json.thresholdBytes`   |               `64 KiB` | Worker-pool parse threshold                                |
| `pubsub.json.detect`           |                 `true` | Shape-detect JSON before parsing                           |
| `pubsub.json.overflow`         |             `'reject'` | JSON worker-pool overflow policy                           |
| `pubsub.json.maxInFlight`      | `4,096`, minimum `128` | JSON parse in-flight bound                                 |
| `pubsub.json.preserveOrder`    |                 `true` | Per-channel JSON task chaining                             |
| `pubsub.json.workers`          |              Delegated | Worker-count configuration                                 |

These options are instantiated separately in every registry-owned standalone node client that is created.

A sharded subscription spanning three masters can therefore involve three independent `PubSubManager` instances, each with its own:

* Subscriber connections.
* Handler scheduler.
* Backlog.
* JSON parse pool.
* Metrics.

---

# **19. Per-Subscription `options` Integration Mismatch**

The cluster methods accept and pass an `options` argument:

```js
client.subscribe(
  channels,
  handler,
  options,
);
```

However, the current default `RawNodeRedis` wrappers are declared as:

```js
subscribe(channels, handler)
psubscribe(patterns, handler)
subscribeJSON(channels, handler)
psubscribeJSON(patterns, handler)
ssubscribe(channels, handler)
ssubscribeJSON(channels, handler)
```

They do not forward a third argument to `PubSubManager`.

> **Code/Integration Mismatch**
>
> The cluster-level subscription signatures expose `options`, but the current default per-node client ignores that third argument.
>
> Manager-wide constructor configuration under `options.pubsub` is effective. Per-subscription options are not currently applied through the default cluster-to-client path.

This affects delegated per-handle options such as:

```txt
serial
```

A custom `clientFactory` can provide node clients that consume the cluster-supplied third argument, but that is not the current default implementation.

---

# **20. Handler Concurrency, Errors, and Backlog**

The current default manager schedules non-serial handlers under a bounded concurrency and backlog policy.

## **20.1 Handler errors**

A handler exception or rejected Promise:

* Does not reject the aggregate subscription’s `ready()` Promise.
* Does not automatically unsubscribe the handle.
* Increments delegated handler-error state.
* Emits `pubsub:handler_error` on the selected standalone node client.

## **20.2 Handler timeout**

When manager-level `pubsub.handlerTimeoutMs` is positive, a handler exceeding that duration produces an error with code:

```txt
REDIS_PUBSUB_HANDLER_TIMEOUT
```

The timeout rejects the manager’s observation of the handler. It does not cancel the handler’s underlying JavaScript work.

## **20.3 Backlog overflow**

The delegated manager can produce:

```txt
REDIS_PUBSUB_HANDLER_OVERFLOW
```

when its backlog policy cannot accept more work.

## **20.4 Cluster event visibility**

`ClusterNodeRegistry` forwards only these node-client event families:

```txt
error
disconnect
reconnecting
ready
```

`RedisCluster` then forwards:

```txt
node:error
node:disconnect
node:reconnecting
```

Pub/Sub-specific node-client events such as:

```txt
pubsub:handler_error
pubsub:overflow
pubsub:json_error
pubsub:disconnect
pubsub:reconnecting
```

are not forwarded by this cluster coordinator.

The message handler and aggregate readiness Promise are therefore the principal cluster-level observation surfaces.

---

# **21. Reconnect and Topology-Change Behavior**

## **21.1 Subscriber-connection reconnect**

The current default `PubSubManager` retains subscription records.

When one of its subscriber connections becomes ready again, it:

1. Marks its records unacknowledged.
2. Re-sends the appropriate subscription commands.
3. Processes new acknowledgements.

This reconnection remains attached to the same standalone node endpoint.

## **21.2 Aggregate readiness after reconnect**

The aggregate `ready()` Promise represents initial creation readiness.

It does not reset or become pending again during later subscriber reconnection.

The aggregate wrapper exposes no reconnect event.

## **21.3 Topology refresh does not migrate subscriptions**

The cluster does not retain a registry of aggregate subscription plans.

A later:

* Topology refresh.
* `MOVED` patch.
* Master change.
* Replica change.
* Slot reassignment.

does not automatically recreate or rebalance existing regular or sharded subscription handles.

```txt
subscription created on node A
          │
          ▼
cluster topology changes
          │
          ▼
existing subscription remains owned
by node A's current PubSubManager
```

Regular subscriptions remain on their originally selected coordinator client.

Sharded subscriptions remain distributed according to the topology that existed during their creation.

## **21.4 Re-create after topology changes**

When an application requires a newly calculated sharded placement, it must:

1. Unsubscribe the existing aggregate.
2. Ensure the desired topology is current.
3. Create a new sharded subscription.
4. Await the new handle’s readiness.

No cluster-level atomic handover is implemented.

---

# **22. Partial Sharded-Creation Failure**

Sharded node groups are created through:

```js
Promise.all(groupFactories);
```

The aggregate handle array is assigned only after that `Promise.all()` resolves successfully.

This creates an important failure boundary:

```txt
master A handle created successfully
master B registry acquisition rejects
master C creation still running
             │
             ▼
Promise.all rejects
             │
             ▼
aggregate handles array is not assigned
```

If one group rejects before returning its handle while another group has already created a subscription:

* Aggregate `ready()` rejects.
* Successfully created handles from other groups may not be stored in the aggregate.
* Calling aggregate `unsubscribe()` cannot reach handles that were lost before assignment.
* Cluster shutdown eventually closes the registry-owned node clients and their Pub/Sub managers.

> **Operational guidance**
>
> After a partially failed sharded setup, treat awaited `cluster.close()` as the definitive fallback cleanup boundary when successful underlying handles may have been created but not retained by the aggregate.

If all group functions return handles and an underlying handle later rejects during its own `ready()` phase, the aggregate has already stored the complete handle array and can attempt cleanup normally.

---

# **23. `publish()`**

## **23.1 Signature**

```js
publish(
  channel,
  payload,
  options = {},
): Promise<unknown>
```

The implementation is:

```js
return this.sendCommand(
  ['PUBLISH', channel, payload],
  options,
);
```

## **23.2 Routing**

The current keyspec classifies `PUBLISH` as having no Redis key.

Without an explicit routing override:

```txt
slot === undefined
```

The cluster therefore selects one known master through round-robin.

A caller can still supply a routing override:

```js
await cluster.publish(
  'events',
  'ready',
  {
    routeBy: 'routing:{42}',
  },
);
```

That override affects node selection. It does not change the channel argument sent to Redis.

## **23.3 Master-only placement**

`PUBLISH` metadata is not read-only.

Replica read policies do not make it replica-routed.

## **23.4 No specialized publisher connection**

The cluster implementation calls `sendCommand()` rather than a selected node client’s specialized `publish()` or `publishFast()` API.

Additionally, registry node clients are created with:

```js
publisher: {
  enabled: false,
}
```

Therefore cluster `publish()`:

* Uses ordinary command transport.
* Waits for a reply.
* Does not use `CLIENT REPLY OFF`.
* Does not return the standalone client’s fire-and-forget `-1` convention.
* Does not use a cluster-wide dedicated publisher socket.

## **23.5 Request and reply separation**

| Layer                  | Behavior                                                         |
| ---------------------- | ---------------------------------------------------------------- |
| RawNode Redis sends    | `PUBLISH <channel> <payload>` through one selected master client |
| Redis normally replies | ⚠️ External Redis behavior: normally an integer subscriber count |
| `RedisCluster` exposes | The selected standalone client’s parsed result                   |
| Result normalization   | No additional cluster-level conversion                           |

---

# **24. `spublish()`**

## **24.1 Signature**

```js
spublish(
  channel,
  payload,
  options = {},
): Promise<unknown>
```

The implementation is:

```js
return this.sendCommand(
  ['SPUBLISH', channel, payload],
  {
    ...options,
    routeBy: channel,
  },
);
```

## **24.2 Forced routing precedence**

The method writes `routeBy` after spreading caller options.

Therefore:

```txt
routeBy is always the supplied channel
```

A caller-supplied `options.routeBy` is replaced.

Because `sendCommand()` resolves:

```js
options.routeBy ?? options.routeKey
```

the forced channel route also takes precedence over any caller-supplied `routeKey`.

## **24.3 Selection flow**

```txt
channel
   │
   ▼
calculateSlot(channel)
   │
   ▼
current slot route
   │
   ▼
slot master
   │
   ▼
SPUBLISH channel payload
```

`SPUBLISH` is not read-only, so replica policies do not apply.

## **24.4 Request and reply separation**

| Layer                  | Behavior                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `SPUBLISH <channel> <payload>` through the selected channel-slot master                   |
| Redis normally replies | ⚠️ External Redis behavior: normally an integer count of relevant sharded subscribers     |
| `RedisCluster` exposes | The selected standalone client’s parsed result                                            |
| Redirection path       | Uses normal routed-command MOVED/ASK handling when Redis returns a recognized redirection |

---

# **25. Publishing Retry and Error Semantics**

Both publishing methods use the normal cluster routed-command loop.

They therefore inherit:

* Command-array encoding.
* Node-client acquisition.
* `MOVED` and `ASK` processing.
* Per-command `maxRedirects`.
* Abort and timeout forwarding.
* Terminal error wrapping.
* Route-history attachment.
* Redirect-limit errors.

## **25.1 Transient retry safety**

The current command metadata classifies:

```txt
PUBLISH
SPUBLISH
```

as non-idempotent writes.

The transient retry gate permits only:

* Read-only commands after ambiguous errors.
* Read-only or metadata-idempotent commands after non-ambiguous errors.

Consequently, recognized transient messages such as:

```txt
TRYAGAIN
CLUSTERDOWN
LOADING
READONLY
```

are not automatically retried for `PUBLISH` or `SPUBLISH` under the current metadata.

## **25.2 Redirection handling remains separate**

`MOVED` and `ASK` are handled before the metadata-based transient gate.

`SPUBLISH` can therefore follow the coordinator’s redirection path even though it is classified non-idempotent.

## **25.3 Payload conversion**

The payload is passed as a raw Redis command argument.

The cluster coordinator does not automatically:

* JSON-stringify objects.
* Apply a codec.
* Redact payloads.
* Compress data.
* Add message IDs.
* Add retries or delivery receipts.

Use an explicitly serialized string or Buffer when a JSON wire representation is required.

---

# **26. Publishing and Subscription Relationship**

The cluster does not bind a publisher to the node chosen by a regular subscription.

For example:

```txt
regular subscription call
  └─ coordinator master selected at call time

publish call
  └─ slotless round-robin master selected at publish time
```

Those can be different masters.

Whether ordinary Redis Cluster Pub/Sub propagates a publication so that a subscriber attached to another node receives it is ⚠️ **external Redis behavior**.

For sharded Pub/Sub, both:

```txt
ssubscribe(channel)
spublish(channel)
```

use the channel’s slot master at the time each operation is routed.

The module does not provide an atomic guarantee that topology remains unchanged between subscription setup and later publishing.

---

# **27. Events and Observation Surfaces**

These methods do not emit new Pub/Sub-specific events directly from the `RedisCluster` instance.

| Signal                         | Cluster-level observation surface                   |
| ------------------------------ | --------------------------------------------------- |
| Initial subscription readiness | `await handle.ready()`                              |
| Incoming message               | Supplied handler                                    |
| Local pause or resume          | Return from `handle.pause()` / `handle.resume()`    |
| Cleanup initiated              | `await handle.unsubscribe()`                        |
| Repeated cleanup               | `false` from later unsubscribe                      |
| Node main-client error         | `node:error` when forwarded by the registry         |
| Node main-client disconnect    | `node:disconnect`                                   |
| Node main-client reconnecting  | `node:reconnecting`                                 |
| Publishing success             | Resolved `publish()` / `spublish()` Promise         |
| Publishing failure             | Rejected Promise with routed-command error behavior |

The cluster does not directly emit:

```txt
message
pmessage
smessage
message:json
pmessage:json
smessage:json
pubsub:error
pubsub:handler_error
subscription:ready
subscription:close
```

The current node client can emit several of those events internally, but the cluster registry does not forward them.

---

# **28. Error Inventory**

| Error / Code                                           | Origin                        | Trigger                                                         | Public delivery                                                     |
| ------------------------------------------------------ | ----------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------- |
| `REDIS_CLUSTER_TOPOLOGY_MISSING`                       | Cluster selector              | Sharded setup runs without a loaded topology                    | Rejected aggregate `ready()`                                        |
| `REDIS_CLUSTER_SLOT_UNMAPPED`                          | Cluster selector              | A sharded channel maps to an uncovered slot                     | Rejected aggregate `ready()`                                        |
| `REDIS_SLOT_KEY_TOO_LARGE`                             | Slot calculator               | Sharded channel exceeds configured slot-key size                | Rejected aggregate `ready()`                                        |
| `REDIS_SLOT_INVALID_KEY`                               | Slot calculator               | Sharded channel cannot be converted to slot bytes               | Rejected aggregate `ready()`                                        |
| `REDIS_CLUSTER_REGISTRY_CLOSED`                        | Node registry                 | Subscription setup requests a client after registry closure     | Rejected aggregate `ready()`                                        |
| `REDIS_CLUSTER_NODE_CONNECT_FAILED`                    | Node registry                 | Selected node client cannot become ready                        | Rejected aggregate `ready()`                                        |
| `SUBSCRIBE requires at least one channel or pattern.`  | Default `PubSubManager`       | No usable regular channels remain                               | Rejected aggregate `ready()`                                        |
| `PSUBSCRIBE requires at least one channel or pattern.` | Default `PubSubManager`       | No usable patterns remain                                       | Rejected aggregate `ready()`                                        |
| `SSUBSCRIBE requires at least one channel or pattern.` | Default `PubSubManager`       | No usable delegated sharded channels remain                     | Rejected aggregate `ready()`                                        |
| `Redis Pub/Sub manager is closing.`                    | Default `PubSubManager`       | Setup begins while that manager is closing                      | Rejected aggregate `ready()`                                        |
| Subscriber connection error                            | Default subscriber connection | Connection or bootstrap fails                                   | Underlying readiness rejection; delegated node-client Pub/Sub event |
| `REDIS_PUBSUB_HANDLER_TIMEOUT`                         | Default manager               | Handler exceeds configured timeout                              | Node-client Pub/Sub event; subscription remains                     |
| `REDIS_PUBSUB_HANDLER_OVERFLOW`                        | Default manager               | Handler backlog cannot accept more work                         | Node-client Pub/Sub event                                           |
| JSON `SyntaxError` or worker error                     | JSON parser/pool              | Incoming JSON cannot be parsed                                  | Node-client `pubsub:json_error`; handler not called                 |
| Routed command error                                   | `publish()` / `spublish()`    | Encoding, connection, Redis reply, redirect, or timeout failure | Rejected publishing Promise                                         |
| `REDIS_CLUSTER_REDIRECT_LIMIT`                         | Cluster routed loop           | Publishing attempt budget is exhausted                          | Rejected publishing Promise                                         |

The exact Redis error text remains ⚠️ **external Redis behavior**.

## **28.1 Underlying handle error event**

The current underlying `SubscriptionState` emits an EventEmitter event named:

```txt
error
```

when its subscriber connection fails.

The aggregate cluster handle does not expose the underlying handle’s `.on()` method and does not install a proxy error listener.

This error-event path is therefore not directly controllable through the aggregate API. Always observe `ready()` and use awaited cluster cleanup.

---

# **29. Resource Ownership**

## **29.1 Cluster aggregate**

The aggregate handle owns only:

* A JavaScript array of delegated handles.
* A readiness Promise.
* A local aggregate closed flag.

It does not own a socket directly.

## **29.2 Registry node clients**

Regular and sharded subscription setup can create registry-owned standalone clients.

Those clients remain in `ClusterNodeRegistry` after one subscription is removed.

## **29.3 Subscriber connections**

Each selected standalone client’s `PubSubManager` owns its dedicated subscriber connection pool.

Unsubscribing the last handle for a name sends the corresponding unsubscription command, but the manager connection can remain available until client cleanup.

## **29.4 Cluster shutdown**

The coordinated cleanup chain is:

```txt
cluster.close()
    │
    ▼
registry.close()
    │
    ▼
close every registry-owned RawNodeRedis client
    │
    ▼
RawNodeRedis closes its PubSubManager
    │
    ▼
underlying handles and subscriber connections close
```

Applications should still unsubscribe explicitly when a subscription’s lifetime ends before the cluster’s lifetime.

---

# **30. Regular Channel Subscription Example**

## **Prerequisites**

* A reachable Redis Cluster.
* Current Redis configuration and permissions supporting ordinary Pub/Sub.
* Application awareness of Buffer/string payload configuration.

```js
import { Buffer } from 'node:buffer';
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

cluster.on('node:error', ({ id, error }) => {
  console.error(`Redis node ${id} error:`, error);
});

let subscription;

try {
  await cluster.connect();

  subscription = cluster.subscribe(
    'events:status',
    (payload, channel) => {
      const text = Buffer.isBuffer(payload)
        ? payload.toString('utf8')
        : payload;

      console.log({
        channel,
        payload: text,
      });
    },
  );

  await subscription.ready();

  const receivers = await cluster.publish(
    'events:status',
    'ready',
  );

  console.log('PUBLISH result:', receivers);
} finally {
  await subscription?.unsubscribe();

  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* One coordinator node is selected for the subscription.
* Its `PubSubManager` establishes subscriber resources.
* `ready()` waits for the delegated subscription acknowledgement.
* `publish()` is independently routed as a keyless command.
* The Redis publication result is passed through.
* Ordinary Pub/Sub propagation between cluster nodes remains external Redis behavior.

---

# **31. Pattern Subscription Example**

```js
import { Buffer } from 'node:buffer';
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

let subscription;

try {
  await cluster.connect();

  subscription = cluster.psubscribe(
    'audit:*',
    (payload, channel, pattern) => {
      console.log({
        pattern,
        channel,
        payload: Buffer.isBuffer(payload)
          ? payload.toString('utf8')
          : payload,
      });
    },
  );

  await subscription.ready();

  await cluster.publish(
    'audit:login',
    'accepted',
  );
} finally {
  await subscription?.close();

  await cluster.close({
    drain: false,
  });
}
```

The handler receives:

```txt
payload, channel, pattern
```

in that order.

---

# **32. JSON Subscription Example**

The cluster has no `publishJSON()` method. Serialize explicitly.

```js
import { createCluster } from 'rawnode-redis/cluster';

const cluster = createCluster(
  [
    { host: '127.0.0.1', port: 7000 },
  ],
  {
    autoConnect: false,
    lazyConnect: true,

    pubsub: {
      json: {
        detect: true,
        thresholdBytes: 64 * 1024,
        preserveOrder: true,
      },
    },
  },
);

cluster.on('error', console.error);

let subscription;

try {
  await cluster.connect();

  subscription = cluster.subscribeJSON(
    'events:json',
    (message, channel) => {
      console.log({
        channel,
        type: message.type,
        id: message.id,
      });
    },
  );

  await subscription.ready();

  const payload = JSON.stringify({
    type: 'account.updated',
    id: 'account-42',
  });

  await cluster.publish(
    'events:json',
    payload,
  );
} finally {
  await subscription?.unsubscribe();

  await cluster.close({
    drain: true,
  });
}
```

## **Limitations**

* `JSON.stringify()` can throw for unsupported JavaScript values such as circular structures.
* The cluster does not redact the serialized payload.
* JSON parsing errors are not forwarded as cluster events.
* Default JSON detection is aimed at object and array payloads.

---

# **33. Sharded Subscription and Publishing Example**

## **Prerequisites**

* Redis server support for sharded Pub/Sub commands.
* A loaded cluster topology.
* Every selected master endpoint reachable by the application.

```js
import { Buffer } from 'node:buffer';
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
  },
);

cluster.on('error', console.error);

const channels = [
  'orders:{north}',
  'orders:{south}',
  'orders:{west}',
];

let subscription;

try {
  // Required before sharded subscription placement.
  await cluster.connect();

  subscription = cluster.ssubscribe(
    channels,
    (payload, channel) => {
      console.log({
        channel,
        payload: Buffer.isBuffer(payload)
          ? payload.toString('utf8')
          : payload,
      });
    },
  );

  await subscription.ready();

  const results = await Promise.all(
    channels.map((channel) =>
      cluster.spublish(
        channel,
        `update for ${channel}`,
      ),
    ),
  );

  console.log('SPUBLISH results:', results);
} finally {
  await subscription?.unsubscribe();

  await cluster.close({
    drain: true,
  });
}
```

## **Behavior**

* Every channel is assigned a slot.
* Every slot is resolved to its current master.
* Channels sharing a master are grouped.
* One delegated subscription handle is created per master group.
* `ready()` waits for every retained underlying handle.
* Each `SPUBLISH` is independently routed by channel.

There is no cross-channel atomicity or global delivery ordering across master groups.

---

# **34. Pause, Resume, and Idempotent Cleanup Example**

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

let subscription;

try {
  await cluster.connect();

  subscription = cluster.subscribe(
    'events:control',
    (payload, channel) => {
      console.log(channel, payload);
    },
  );

  await subscription.ready();

  subscription.pause();

  // Messages can still reach the subscriber connection while paused,
  // but the current handler is not dispatched.

  subscription.resume();
} finally {
  if (subscription) {
    console.log(
      await subscription.unsubscribe(),
    ); // true

    console.log(
      await subscription.unsubscribe(),
    ); // false
  }

  await cluster.close({
    drain: false,
  });
}
```

---

# **35. Troubleshooting Matrix**

| Symptom                                                                           | Likely cause                                                            | How to confirm                                                   | Fix                                                                                        |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Sharded subscription `ready()` rejects with `REDIS_CLUSTER_TOPOLOGY_MISSING`      | `ssubscribe()` was created before topology discovery                    | Inspect `cluster.topology` and `cluster.isReady()`               | Await `cluster.connect()` before creating the sharded handle                               |
| Regular subscription appears attached to only one node                            | Regular methods intentionally use one coordinator client                | Inspect current topology and node-client creation                | Use `ssubscribe()` for slot-aware sharded channels                                         |
| `pause()` called immediately has no effect                                        | Underlying handles did not yet exist                                    | Await `ready()` before pausing                                   | Call `await handle.ready(); handle.pause()`                                                |
| JSON handler never receives a numeric or quoted-string JSON payload               | Default shape detection accepts only object/array prefixes              | Inspect `pubsub.json.detect`                                     | Configure manager-level `pubsub.json.detect: false`                                        |
| JSON handler never receives `null`                                                | Current manager suppresses parsed `null`                                | Reproduce with a literal `null` payload                          | Use an object wrapper such as `{"value":null}`                                             |
| Per-subscription `serial` option has no effect                                    | Default node-client wrappers ignore the cluster method’s third argument | Compare cluster and `RawNodeRedis` method signatures             | Configure manager-level behavior or use a verified custom node-client implementation       |
| Handler errors are not emitted by `RedisCluster`                                  | Pub/Sub-specific node-client events are not forwarded                   | Inspect the node-client Pub/Sub event path                       | Catch errors inside the handler and report them directly                                   |
| Aggregate unsubscribe returns `true` despite a node cleanup failure               | Cleanup uses `Promise.allSettled()` and ignores settled details         | No per-node result is exposed                                    | Treat `true` as first-call status, then rely on awaited cluster shutdown for final cleanup |
| Sharded setup partially fails and cleanup appears incomplete                      | A group rejected before `Promise.all()` returned all handles            | Inspect the `ready()` rejection and node clients                 | Await `cluster.close()` to close all registry-owned Pub/Sub managers                       |
| Messages expected from another cluster node are missing on a regular subscription | Regular subscription is not fanned out by the coordinator               | Identify the coordinator node used for that call                 | Verify external Redis regular Pub/Sub behavior or use sharded Pub/Sub when appropriate     |
| Existing sharded subscription remains on an old master                            | Topology refresh does not rebalance existing handles                    | Compare current topology with subscription creation time         | Unsubscribe and create a new sharded handle after refresh                                  |
| `publish()` uses an unexpected master                                             | `PUBLISH` is keyless and uses round-robin master selection              | Inspect terminal route history on failure or coordinator metrics | Supply a deliberate `routeBy` only when operationally appropriate                          |
| `SPUBLISH` targets a stale node and redirects                                     | Channel slot ownership changed                                          | Inspect routed error history and topology events                 | Allow normal MOVED handling and keep topology refresh operational                          |
| Subscription setup fails with an empty-input TypeError                            | No usable channel or pattern reached the default manager                | Inspect the supplied list                                        | Supply at least one non-null channel or pattern                                            |

---

# **36. Security and Operational Safety**

## **36.1 Treat incoming payloads as untrusted**

Raw message handlers receive Redis-controlled payload data.

JSON handlers parse payloads before calling application code. Parsed objects should not be treated as validated application input.

## **36.2 Handler capacity is finite**

Every selected node client owns an independent handler scheduler and backlog.

A sharded subscription spanning several masters can therefore create several independent handler-concurrency domains.

Configure and monitor manager-level Pub/Sub pressure according to deployment workload.

## **36.3 Pause is not backpressure**

Pausing suppresses handler dispatch only.

It does not tell Redis to stop sending messages and does not preserve messages for replay.

## **36.4 Publishing does not add delivery guarantees**

The coordinator does not add:

* Durable storage.
* Message acknowledgement from consumers.
* Replay.
* Exactly-once delivery.
* Consumer offsets.
* Cross-node transactionality.

Those are not properties of this Pub/Sub wrapper.

## **36.5 Endpoint and topology trust**

Sharded placement relies on endpoints obtained from cluster topology.

Endpoint mapping and network trust controls remain operational responsibilities documented elsewhere.

## **36.6 Cleanup must be awaited**

Use:

```js
await handle.unsubscribe();
await cluster.close();
```

Do not treat fire-and-forget cluster `disconnect()` or `destroy()` as proof that subscriber resources have finished closing.

---

# **37. Performance Characteristics**

Let:

```txt
C = number of requested sharded channels
G = number of selected master groups
```

## **37.1 Regular subscription**

Cluster-level placement performs one coordinator-client selection and creates one delegated handle.

The selected node client can use up to its configured `pubsub.poolSize` subscriber connections.

## **37.2 Sharded subscription**

The cluster performs:

* `C` slot calculations.
* `C` topology route lookups.
* `C` master selections.
* `C` group insertions or lookups.
* Up to `G` concurrent registry acquisitions.
* Up to `G` delegated sharded-subscription calls.

## **37.3 Aggregate readiness**

Readiness waits through one `Promise.all()` over all known underlying handles.

One slow node group delays aggregate readiness.

## **37.4 Aggregate cleanup**

Cleanup starts all known underlying unsubscriptions before awaiting them through `Promise.allSettled()`.

## **37.5 Handler scheduling**

The current delegated manager uses bounded handler concurrency and backlog storage.

JSON parsing below the configured threshold uses `JSON.parse()` in the main JavaScript environment. Larger eligible payloads can use the delegated JSON parse pool.

## **37.6 Subscription connection count**

Possible subscriber connection count is approximately:

```txt
selected node clients
× active PubSubManager pool slots
```

It is not necessarily equal to the number of aggregate handles.

> No benchmark result is established by this module. Measure topology-refresh cost, routed-command latency, redirect frequency, replica-read behavior, pipeline fan-out, node-connection pressure, allocations, and event-loop delay in the deployment environment.

---

# **38. Confirmed Limitations**

| Limitation                                                        | Source-grounded behavior                                                                 |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Regular subscriptions use one cluster node                        | They are not duplicated across every master                                              |
| Regular subscription calls can select different masters           | Coordinator selection uses the shared round-robin cursor                                 |
| Sharded setup does not auto-connect                               | A current topology is required before its asynchronous factory runs                      |
| No automatic subscription migration                               | Topology changes do not rebalance existing regular or sharded handles                    |
| No cluster-level regular unsubscribe method                       | Cleanup is through the returned aggregate                                                |
| No cluster-level sharded unsubscribe method                       | Cleanup is through the returned aggregate                                                |
| No sharded pattern API                                            | Only sharded channel subscriptions are implemented                                       |
| No cluster `publishJSON()`                                        | JSON must be serialized by the caller                                                    |
| Aggregate handle hides underlying identity                        | No node groups, IDs, names, or event methods are exposed                                 |
| Early pause can be lost                                           | Pause state is not retained for handles created later                                    |
| Paused messages are not replayed                                  | The delegated handler simply does not dispatch them                                      |
| Cleanup result is coarse                                          | First cleanup returns `true` even when underlying cleanup rejects                        |
| Partial sharded setup can lose successful handles                 | `Promise.all()` must resolve before the aggregate stores its array                       |
| Per-call subscription options are ignored by default node clients | The current `RawNodeRedis` wrappers accept only channels/patterns and handler            |
| Pub/Sub-specific node events are not forwarded                    | Cluster listeners do not receive handler, JSON, or subscriber-connection events          |
| Underlying handle error methods are not proxied                   | The aggregate cannot attach listeners to delegated `SubscriptionState`                   |
| Readiness does not reset on reconnect                             | The aggregate exposes only initial readiness                                             |
| Regular Pub/Sub placement is not channel-slot-aware               | `_coordinatorClient()` chooses one master or seed                                        |
| `PUBLISH` is automatically slotless                               | It selects a round-robin master unless the caller supplies a route override              |
| `SPUBLISH` forces the channel route                               | Caller-supplied `routeBy` and `routeKey` cannot replace it                               |
| Publishing does not use a dedicated publisher socket              | It uses the ordinary routed command path                                                 |
| Publishing transient retries are denied by current metadata       | Both commands are classified as non-idempotent                                           |
| No cross-node subscription transaction                            | Some sharded groups can succeed before another fails                                     |
| No global ordering across sharded groups                          | Each selected node client processes its own messages                                     |
| Empty regular and sharded arrays differ                           | Regular readiness rejects; empty sharded setup becomes a ready no-op                     |
| Capability reporting is declarative                               | `shardedPubSub: true` does not probe server support                                      |
| External delivery semantics remain external                       | Propagation, subscriber counts, and sharded Pub/Sub server behavior are Redis-controlled |

---

# **39. Chapter Summary**

Regular Pub/Sub follows a single-node coordinator model:

```txt
subscribe / psubscribe
          │
          ▼
one coordinator node client
          │
          ▼
that client's dedicated subscriber connection(s)
          │
          ▼
one aggregate cluster handle
```

Sharded Pub/Sub follows channel-slot placement:

```txt
channel
   │
   ▼
Redis Cluster slot
   │
   ▼
slot master
   │
   ▼
master group
   │
   ▼
one delegated handle per group
   │
   ▼
one aggregate cluster handle
```

The defining rules are:

* All subscription methods return immediately with a callable aggregate handle.
* `ready()` must be awaited before assuming every underlying subscription is acknowledged.
* Regular subscriptions use one coordinator client and do not fan out across all cluster nodes.
* Sharded subscriptions require an already loaded topology.
* Sharded channels are grouped by current master node ID.
* Replica read policies do not affect subscription placement.
* `pause()` and `resume()` operate only on currently known handles.
* Pausing suppresses local delivery rather than pausing Redis network traffic.
* The first aggregate `unsubscribe()` returns `true`; later calls return `false`.
* Aggregate cleanup waits with `Promise.allSettled()` and does not expose per-node failures.
* Existing subscriptions are not migrated when cluster topology changes.
* The current default node-client methods ignore the cluster subscription methods’ third `options` argument.
* Pub/Sub-specific node-client events are not forwarded to `RedisCluster`.
* `publish()` sends keyless `PUBLISH` through a round-robin master unless explicitly routed.
* `spublish()` always routes by the supplied channel.
* Both publishing commands use the ordinary routed-command path and return the parsed Redis reply.
* `PUBLISH` and `SPUBLISH` are classified as non-idempotent, so the transient retry gate does not automatically retry them.
* Subscription resources remain owned by registry node clients and their Pub/Sub managers.
* Explicit handle cleanup followed by awaited cluster shutdown is the reliable lifecycle boundary.

Reply: “Begin Chapter 12” to continue.
