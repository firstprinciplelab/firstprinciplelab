# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 9 — Pub/Sub, Pattern Pub/Sub, Sharded Pub/Sub, and JSON Handlers**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/core/pubsub.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/config/options.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`, `src/redis/utils/json-pool.js`, `src/redis/utils/json-worker.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` delegates subscription ownership to a constructor-created `PubSubManager`. The manager opens separate subscriber connections on demand, tracks channel, pattern, and sharded subscriptions, shares one underlying Redis subscription among multiple local handles, processes RESP2 arrays and RESP3 push frames, resubscribes after reconnect, schedules synchronous or asynchronous handlers with bounded backlog controls, optionally parses JSON on the main thread or in worker threads, and closes all subscriber resources with the parent client.

The subscription APIs do not convert the main command connection into a subscriber connection. Normal commands, acknowledged publishing, and command-ticket reply correlation can continue on the main connection while Pub/Sub traffic is handled by separately owned subscriber sockets.

---

# **2. What Problem Does the Pub/Sub Layer Solve?**

## **2.1 Challenge 1 — Subscriber-mode traffic must not consume normal command tickets**

The main client correlates ordinary command replies through a FIFO of committed `CommandTicket` objects.

Pub/Sub traffic has a different lifecycle:

* Subscription acknowledgements can arrive asynchronously.
* Messages are unsolicited relative to the command-reply FIFO.
* Messages can continue indefinitely.
* Reconnect requires resubscription rather than command replay.
* One channel can have several application handlers.

Placing these operations on the main request/reply path could interfere with ordinary reply correlation, especially under RESP2 where Pub/Sub messages are array-shaped replies.

`PubSubManager` avoids that problem by creating dedicated `RedisConnection` instances for subscription ownership.

## **2.2 Challenge 2 — Several local handlers should not require duplicate wire subscriptions**

Two application features can subscribe to the same channel independently:

```js
const first = redis.subscribe('orders', firstHandler);
const second = redis.subscribe('orders', secondHandler);
```

The manager stores one underlying record for the channel and attaches both local subscription handles to it.

Unsubscribing `first` leaves the Redis subscription active while `second` still exists.

## **2.3 Challenge 3 — Subscription readiness is asynchronous**

Calling `subscribe()` does not prove that Redis acknowledged the subscription.

The returned handle exposes:

```js
await handle.ready();
```

For a handle containing several names, readiness resolves after every name has received its corresponding subscription acknowledgement.

## **2.4 Challenge 4 — Reconnect requires rebuilding server-side subscription state**

When a subscriber connection reconnects, the new socket has no server-side subscription state.

The manager retains local records and, after the connection becomes ready again, sends the current:

```txt
SUBSCRIBE
PSUBSCRIBE
SSUBSCRIBE
```

sets for that connection slot.

## **2.5 Challenge 5 — Slow handlers must not block parser-frame processing**

Subscription handlers can be synchronous or return Promises.

The manager schedules handlers asynchronously and provides source-defined controls for:

* Maximum concurrent non-serial handlers.
* Backlog size.
* Backlog overflow behavior.
* Per-handler timeout reporting.
* Per-handle serial execution.

A handler failure is reported as a Pub/Sub handler event rather than being returned to the original `subscribe()` caller.

## **2.6 Challenge 6 — Large JSON payloads can delay the main event loop**

JSON subscription methods can parse smaller messages with `JSON.parse()` on the main thread and route sufficiently large messages through a lazily created `JsonParsePool`.

The worker pool is created only when an eligible message reaches the configured threshold.

## **2.7 Source-backed solution**

| Concern                                              | Current implementation                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| Keep subscription traffic away from the command FIFO | Dedicated subscriber `RedisConnection` instances                   |
| Share subscriptions across handlers                  | One record per unique kind and name, with a `Set` of local handles |
| Know when a subscription is active                   | `handle.ready()` resolves after acknowledgements                   |
| Restore subscriptions after reconnect                | `_resubscribe()` sends all retained records on `ready`             |
| Limit ordinary handler concurrency                   | Global active count and bounded backlog                            |
| Preserve per-handle completion order                 | Optional `serial: true` manager subscription                       |
| Parse JSON once for several JSON handlers            | One parse operation per incoming record message                    |
| Move large JSON parsing off-thread                   | Lazy `JsonParsePool`                                               |
| Stop handling temporarily without unsubscribing      | `handle.pause()` and `handle.resume()`                             |
| Clean up all subscriber resources                    | `PubSubManager.close()` or `disconnect()` through client shutdown  |

---

# **3. Responsibility and Ownership Boundaries**

```txt
RawNodeRedis
    │
    ├─► main RedisConnection
    │      ├─ normal commands
    │      ├─ pipelines
    │      ├─ acknowledged PUBLISH / SPUBLISH
    │      └─ pending command-reply FIFO
    │
    └─► PubSubManager
           │
           ├─ subscription records
           ├─ callable subscription handles
           ├─ handler scheduler and backlog
           ├─ optional JSON parse worker pool
           │
           └─ 0..N subscriber RedisConnection instances
                  ├─ SUBSCRIBE / UNSUBSCRIBE
                  ├─ PSUBSCRIBE / PUNSUBSCRIBE
                  ├─ SSUBSCRIBE / SUNSUBSCRIBE
                  ├─ acknowledgement frames
                  └─ message / pmessage / smessage frames
```

## **3.1 What `client.js` owns**

`RawNodeRedis`:

* Constructs `this.pubsub`.
* Exposes subscription convenience methods.
* Forwards manager events to the client’s `EventEmitter`.
* Includes Pub/Sub state in `pressure()`, `snapshot()`, and `health()`.
* Closes or disconnects the manager during client shutdown.

## **3.2 What `PubSubManager` owns**

`PubSubManager` owns:

* Subscription records.
* Callable handles.
* Channel, pattern, and sharded-channel state.
* Subscriber connection slots.
* Redis subscription and unsubscription writes.
* Acknowledgement processing.
* Handler scheduling.
* JSON parsing and worker-pool creation.
* Reconnect resubscription.
* Subscription-specific cleanup.

## **3.3 What remains external Redis behavior**

Redis controls:

* Whether subscription commands are supported.
* When acknowledgements arrive.
* Channel and pattern matching.
* Message delivery.
* Sharded Pub/Sub behavior.
* Ordering guarantees supplied by the server.
* Errors returned for unsupported or unauthorized subscription commands.

---

# **4. Public API Inventory**

## **4.1 `RawNodeRedis` subscription methods**

| Member             | Classification             | Signature                                  | Returns                                   |
| ------------------ | -------------------------- | ------------------------------------------ | ----------------------------------------- |
| `subscribe()`      | Public instance API        | `subscribe(channels, handler)`             | Callable subscription handle              |
| `unsubscribe()`    | Public instance API        | `unsubscribe(channels)`                    | `Promise<number>`                         |
| `psubscribe()`     | Public instance API        | `psubscribe(patterns, handler)`            | Callable subscription handle              |
| `punsubscribe()`   | Public instance API        | `punsubscribe(patterns)`                   | `Promise<number>`                         |
| `subscribeJSON()`  | Public instance API        | `subscribeJSON(channels, handler)`         | Callable JSON subscription handle         |
| `psubscribeJSON()` | Public instance API        | `psubscribeJSON(patterns, handler)`        | Callable JSON subscription handle         |
| `ssubscribe()`     | Public instance API        | `ssubscribe(channels, handler)`            | Callable sharded subscription handle      |
| `sunsubscribe()`   | Public instance API        | `sunsubscribe(channels)`                   | `Promise<number>`                         |
| `ssubscribeJSON()` | Public instance API        | `ssubscribeJSON(channels, handler)`        | Callable JSON sharded-subscription handle |
| `spublish()`       | Public instance API        | `spublish(channel, message, options = {})` | Main-connection command Promise           |
| `pubsub`           | Public manager integration | `PubSubManager` instance                   | Manager state and advanced operations     |

`PubSubManager` is also exported from the package root. This chapter documents it only where its behavior defines the client’s subscription integration.

## **4.2 Methods not implemented on `RawNodeRedis`**

The client does not provide:

```txt
message()
pmessage()
smessage()
subscribeOnce()
unsubscribeHandleById()
waitForAllSubscriptions()
```

Messages are delivered through the supplied handlers or client events.

---

# **5. Subscription Connection Architecture**

## **5.1 Connections are created lazily**

Constructing `RawNodeRedis` creates the `PubSubManager`, but it does not create a subscriber socket.

The first subscription assigned to a connection slot causes the manager to:

1. Construct a subscriber `RedisConnection`.
2. Attach Pub/Sub listeners.
3. Call `connect()` immediately.
4. Send current subscriptions after the connection becomes ready.

## **5.2 Subscriber connection options**

Each subscriber connection is created from the parent client’s normalized options, with these overrides:

```txt
role = "subscriber"
writeOnly = false
clientReplyOff = false
autoConnect = false
lazyConnect = true
publisher.enabled = false
roles.enabled = false
```

The manager then explicitly calls `connect()`.

> **Lazy-client boundary**
>
> Even when the parent is configured with `autoConnect: false` and `lazyConnect: true`, calling a subscription method starts the required subscriber connection. Subscription connection ownership is independent from the main connection’s explicit-connect policy.

## **5.3 Main readiness does not include subscriber readiness**

```js
await redis.connectAsync();
```

waits for the main connection only.

It does not wait for:

* A subscriber connection.
* A subscription acknowledgement.
* Resubscription after a subscriber reconnect.
* JSON worker readiness.

Use:

```js
await subscription.ready();
```

for initial subscription acknowledgement.

## **5.4 Subscription pool size**

The manager computes:

```js
poolSize = Math.max(1, Number(pubsub.poolSize) || 1);
```

The normalized client default is:

```txt
pubsub.poolSize = 1
```

A slot record is allocated for every pool position during manager construction. The corresponding `RedisConnection` remains `null` until a subscription hashes to that slot.

## **5.5 Slot assignment**

Channel and pattern values are assigned using a local FNV-1a hash:

```txt
slotIndex = fnv1a(name) % poolSize
```

The same byte sequence maps consistently within the manager.

> **Not Redis Cluster routing**
>
> This local slot index distributes subscription records among the manager’s own subscriber connections. It is unrelated to Redis Cluster’s 16,384 hash slots and does not select a Cluster node.

## **5.6 Maximum subscriber connection count**

The manager can eventually create up to:

```txt
pubsub.poolSize
```

subscriber connections.

The actual number is the number of connection slots that have received at least one subscription.

The total client socket footprint can therefore include:

```txt
1 main connection
+ 0..pubsub.poolSize subscriber connections
+ 1 optional publisher connection
+ role-pool clients
```

## **5.7 Empty slots are not closed automatically**

Removing the last subscription record from a slot does not close its connection.

That connection remains available for later subscriptions and remains owned by the manager until:

* `PubSubManager.close()`
* `PubSubManager.disconnect()`
* Parent-client shutdown

---

# **6. Name Normalization and Shared Subscription Records**

## **6.1 Accepted subscription-name forms**

The manager accepts either one value or an array.

Source-supported values include:

* Strings.
* Buffers.
* Other `Uint8Array` values.
* Values convertible with `String()`.

`null` and `undefined` entries are ignored.

```js
const handle = redis.subscribe(
  ['orders', null, 'orders', 'billing'],
  handler,
);
```

The effective names are:

```txt
orders
billing
```

## **6.2 Deduplication**

Names are deduplicated before a handle is created.

Identity is calculated as:

| Input              | Deduplication identity |
| ------------------ | ---------------------- |
| Buffer             | Base64 of its bytes    |
| Other `Uint8Array` | Base64 of its bytes    |
| Other value        | `String(value)`        |

String and binary identities are kept distinct with internal prefixes.

## **6.3 Binary-name retention**

For wire storage:

* A Buffer input is copied with `Buffer.from(value)`.
* A non-Buffer `Uint8Array` becomes a Buffer view over the supplied byte range.
* Other values become strings.

Do not mutate a supplied typed-array backing store while the subscription command can still be encoded or written.

## **6.4 One record per unique kind and name**

Records are independent across subscription kinds.

These create separate records:

```txt
SUBSCRIBE events
PSUBSCRIBE events
SSUBSCRIBE events
```

Within one kind, several handles can share one record.

```txt
Redis wire subscription: SUBSCRIBE orders
                     │
                     ▼
             one channel record
               ┌─────┴─────┐
               ▼           ▼
           handle A     handle B
```

## **6.5 A second handle can become ready immediately**

When a record is already acknowledged, a newly attached handle marks that name acknowledged locally without sending another Redis subscription command.

For a multi-name handle, readiness still waits for every name.

---

# **7. Callable Subscription Handle**

Every subscription method returns a function with attached properties and methods.

```js
const subscription = redis.subscribe('orders', handler);
```

The handle is both:

* A callable unsubscription function.
* A controller object.

## **7.1 Handle shape**

| Member                    | Kind              | Return             | Meaning                                     |
| ------------------------- | ----------------- | ------------------ | ------------------------------------------- |
| `subscription()`          | Callable function | `Promise<boolean>` | Unsubscribe this complete handle            |
| `id`                      | Getter            | Number             | Internal subscription identifier            |
| `kind`                    | Getter            | String             | `channel`, `pattern`, or `sharded`          |
| `names`                   | Getter            | Array              | Names registered by this handle             |
| `paused`                  | Getter            | Boolean            | Whether handler dispatch is paused          |
| `closed`                  | Getter            | Boolean            | Whether the local handle is closed          |
| `ready()`                 | Method            | `Promise<handle>`  | Wait for all initial acknowledgements       |
| `pause()`                 | Method            | Same handle        | Stop this handle’s handler dispatch locally |
| `resume()`                | Method            | Same handle        | Resume this handle’s handler dispatch       |
| `unsubscribe()`           | Method            | `Promise<boolean>` | Remove this complete handle                 |
| `close()`                 | Method            | `Promise<boolean>` | Alias of `unsubscribe()`                    |
| `on()`                    | Method            | Same handle        | Add a handle event listener                 |
| `once()`                  | Method            | Same handle        | Add a one-shot handle listener              |
| `off()`                   | Method            | Same handle        | Remove a handle event listener              |
| `[Symbol.asyncDispose]()` | Method            | `Promise<boolean>` | Delegates to unsubscription                 |

The internal `handle` property exists as a non-enumerable reference to the underlying state object. It is 🔒 **internal / unstable** and should not be used.

## **7.2 The handle is not a readiness Promise**

This does not wait for Redis:

```js
const subscription = await redis.subscribe('orders', handler);
```

The returned function is not thenable, so `await` returns it immediately.

Use:

```js
const subscription = redis.subscribe('orders', handler);
await subscription.ready();
```

## **7.3 Multi-name readiness**

```js
const subscription = redis.subscribe(
  ['orders', 'billing', 'inventory'],
  handler,
);

await subscription.ready();
```

Readiness resolves after acknowledgements for all three effective names.

## **7.4 Readiness is one-shot**

`ready()` represents the initial acknowledgement state.

It is not reset to a new Promise after subscriber reconnect. The manager resubscribes retained records automatically, but the original handle readiness Promise remains settled.

## **7.5 Closing before readiness**

Closing a handle before all acknowledgements:

* Marks it closed.
* Clears its pending acknowledgement set.
* Resolves its `ready()` Promise with the closed public handle.
* Emits the handle’s `close` event in the normal unsubscription path.

It does not reject readiness merely because the application closed the handle.

## **7.6 Connection failure**

A subscriber-connection error calls the handle’s failure path:

* `ready()` rejects with the connection error if it was still pending.
* The handle emits its own `error` event.
* The handle remains registered unless separately closed.

> **Required operational precaution**
>
> The handle uses Node.js `EventEmitter` semantics. An `error` event without a handle-level `error` listener can throw. Consume `ready()` and attach a handle error listener.

```js
const subscription = redis.subscribe('orders', handler);

subscription.on('error', (error) => {
  console.error('Subscription error:', error);
});

await subscription.ready();
```

## **7.7 Handle state flow**

```txt
created
   │
   ├─► subscription acknowledgements
   │         │
   │         ▼
   │       ready
   │
   ├─► pause ─► paused ─► resume
   │
   ├─► connection error
   │      ├─ ready Promise rejects when pending
   │      └─ handle emits "error"
   │
   └─► unsubscribe / close / call handle
              │
              ▼
            closed
```

---

# **8. Channel Pub/Sub**

## **8.1 `subscribe()`**

### **Signature**

```js
subscribe(channels, handler)
```

| Parameter  | Runtime behavior                                     |             Required |
| ---------- | ---------------------------------------------------- | -------------------: |
| `channels` | One channel value or an array                        |                  Yes |
| `handler`  | Function, otherwise treated as no per-handle handler | Not runtime-enforced |

The method returns a callable subscription handle immediately.

## **8.2 Handler signature**

```js
handler(payload, channel)
```

| Argument  | Shape                                     |
| --------- | ----------------------------------------- |
| `payload` | String by default; Buffer when configured |
| `channel` | String                                    |

The handler can return a Promise. The manager waits for that Promise within its handler scheduler.

## **8.3 Basic channel subscription**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Main Redis error:', error);
});

redis.on('pubsub:error', (error, context) => {
  console.error('Redis Pub/Sub error:', {
    code: error?.code,
    message: error?.message,
    context,
  });
});

let resolveMessage;
const received = new Promise((resolve) => {
  resolveMessage = resolve;
});

let subscription;

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  subscription = redis.subscribe(
    'events:orders',
    (payload, channel) => {
      const text = Buffer.isBuffer(payload)
        ? payload.toString('utf8')
        : String(payload);

      resolveMessage({ channel, text });
    },
  );

  subscription.on('error', (error) => {
    console.error('Subscription-handle error:', error);
  });

  await subscription.ready();

  const subscriberCount = await redis.publish(
    'events:orders',
    'order-created',
  );

  console.log({
    subscriberCount,
    received: await received,
  });
} finally {
  await subscription?.unsubscribe().catch(() => {});
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* The main connection is used for `PUBLISH`.
* A separate subscriber connection is used for `SUBSCRIBE`.
* The handle becomes ready after Redis sends the acknowledgement.
* The handler runs asynchronously through the Pub/Sub handler scheduler.
* `publish()` completing does not prove that the handler has completed.

## **8.4 Handler omitted**

A non-function handler becomes `null`.

The underlying subscription is still established, and client-level `message` events can be used:

```js
const subscription = redis.subscribe('events:orders');

redis.on('message', (channel, payload) => {
  console.log({ channel, payload });
});

await subscription.ready();
```

A regular client-level message event is emitted even when the handle has no handler.

---

# **9. `unsubscribe()`**

## **9.1 Signature**

```js
unsubscribe(channels): Promise<number>
```

When `channels` is omitted or null, the manager selects all current channel records.

The Promise resolves with the number of distinct local subscription handles that were closed.

It does not return:

* Redis’s subscription count.
* The number of channel names.
* An acknowledgement frame.
* A boolean describing server-side unsubscription.

## **9.2 Shared-subscription behavior**

When one of several handles is removed, the underlying Redis subscription remains active:

```js
const first = redis.subscribe('orders', firstHandler);
const second = redis.subscribe('orders', secondHandler);

await Promise.all([
  first.ready(),
  second.ready(),
]);

await first.unsubscribe();
// Redis subscription remains because `second` still owns the record.

await second.unsubscribe();
// The final local owner is removed; the manager writes UNSUBSCRIBE.
```

## **9.3 Targeted unsubscription closes complete handles**

Consider one handle containing two channels:

```js
const subscription = redis.subscribe(
  ['orders', 'billing'],
  handler,
);
```

Calling:

```js
await redis.unsubscribe('orders');
```

finds every handle attached to `orders` and closes each complete handle.

For this example, the same handle is also removed from `billing`.

> **Important**
>
> `unsubscribe(channel)` is handle-oriented, not a partial-name mutation of an existing handle. Use separate handles when channels must be independently removable.

## **9.4 No acknowledgement wait**

When the last local owner is removed and its connection is ready, the manager writes:

```txt
UNSUBSCRIBE <channel...>
```

The returned Promise resolves after local state removal and the write attempt. It does not wait for Redis’s unsubscription acknowledgement.

---

# **10. Pattern Pub/Sub**

## **10.1 `psubscribe()`**

### **Signature**

```js
psubscribe(patterns, handler)
```

The method returns the same callable handle shape as `subscribe()`.

## **10.2 Pattern handler signature**

```js
handler(payload, channel, pattern)
```

| Argument  | Shape                                           |
| --------- | ----------------------------------------------- |
| `payload` | String by default; Buffer when configured       |
| `channel` | String for the channel that carried the message |
| `pattern` | String for the matched subscription pattern     |

## **10.3 Pattern example**

```js
const subscription = redis.psubscribe(
  'user:*',
  async (payload, channel, pattern) => {
    const text = Buffer.isBuffer(payload)
      ? payload.toString('utf8')
      : String(payload);

    console.log({
      pattern,
      channel,
      payload: text,
    });
  },
);

subscription.on('error', console.error);

await subscription.ready();

// Main-connection publish:
await redis.publish('user:42', 'updated');

// Cleanup:
await subscription.unsubscribe();
```

## **10.4 `punsubscribe()`**

### **Signature**

```js
punsubscribe(patterns): Promise<number>
```

When patterns are omitted, all pattern handles are selected.

As with `unsubscribe()`:

* The result counts closed handles.
* Removing a matching multi-pattern handle removes all names owned by that handle.
* The Promise does not wait for Redis’s `punsubscribe` acknowledgement.

---

# **11. Sharded Pub/Sub**

## **11.1 Methods**

```js
ssubscribe(channels, handler)
sunsubscribe(channels)
ssubscribeJSON(channels, handler)
spublish(channel, message, options = {})
```

The subscription manager maps them to:

```txt
SSUBSCRIBE
SUNSUBSCRIBE
```

Incoming sharded messages are recognized as:

```txt
smessage
```

## **11.2 Sharded handler signature**

```js
handler(payload, channel)
```

The signature matches ordinary channel handlers.

## **11.3 Sharded example**

> **Prerequisite**
>
> The Redis endpoint must support the sharded Pub/Sub commands. Command support, routing, and server delivery are ⚠️ **external Redis behavior**.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  protocol: 3,
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);
redis.on('pubsub:error', console.error);

let subscription;

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  subscription = redis.ssubscribe(
    'tenant:{42}:events',
    (payload, channel) => {
      console.log({
        channel,
        payload: Buffer.isBuffer(payload)
          ? payload.toString('utf8')
          : payload,
      });
    },
  );

  subscription.on('error', console.error);
  await subscription.ready();

  const subscriberCount = await redis.spublish(
    'tenant:{42}:events',
    'changed',
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ subscriberCount });
} finally {
  await subscription?.unsubscribe().catch(() => {});
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **11.4 No local protocol or server check**

`ssubscribe()` and `spublish()` do not locally verify:

* Redis version.
* Command availability.
* Server configuration.
* Cluster node ownership.
* Configured RESP protocol.

The client’s `capabilities().shardedPubSub` field is derived from:

```js
this.options.protocol === 3
```

That capability flag is not independent server verification.

## **11.5 Base-client routing boundary**

The base `RawNodeRedis` Pub/Sub manager connects each subscription slot to the same configured standalone endpoint.

Its local `poolSize` hashing is not sharded Redis routing.

This chapter does not establish Cluster-node routing for `SSUBSCRIBE` or `SPUBLISH` in the base class.

---

# **12. Payload and Name Conversion**

## **12.1 Effective `returnBuffers` default**

The normalized client configuration creates a `pubsub.returnBuffers` property whose default is `undefined`.

The manager evaluates a present value as:

```js
config.returnBuffers === true
```

For a normal `RawNodeRedis` client, the effective default is therefore:

```txt
false
```

Set:

```js
pubsub: {
  returnBuffers: true,
}
```

to receive Buffer payloads.

## **12.2 Payload conversion table**

| Raw parser value     | `returnBuffers: false`         | `returnBuffers: true`             |
| -------------------- | ------------------------------ | --------------------------------- |
| Buffer               | UTF-8 string                   | Same Buffer                       |
| Other `Uint8Array`   | String conversion              | Buffer view over its byte range   |
| String               | Same string through `String()` | New UTF-8 Buffer                  |
| `null` / `undefined` | Empty string                   | Empty Buffer                      |
| Other value          | `String(value)`                | Buffer containing `String(value)` |

## **12.3 Channel and pattern values**

Handler channel and pattern arguments are always converted to strings.

```txt
channel handler: channel is string
pattern handler: channel and pattern are strings
sharded handler: channel is string
```

The handle’s `names` getter retains its stored wire values, which can be strings or Buffers.

## **12.4 Buffer retention**

With parser defaults, a bulk string contained wholly inside one incoming socket chunk can be returned as a Buffer subarray view.

When `pubsub.returnBuffers` is true, the manager returns an existing Buffer without copying it.

Application code that retains small payloads for a long time can make a defensive copy:

```js
const retained = Buffer.from(payload);
```

The parser also has a separate `copyBulkStringsBelowBytes` option for configuring parser-level copying.

## **12.5 Handler and client-event argument order**

The per-subscription handler and client-level events use different argument orders.

| Delivery surface             | Signature                     |
| ---------------------------- | ----------------------------- |
| Channel handler              | `(payload, channel)`          |
| Client `message` event       | `(channel, payload)`          |
| Pattern handler              | `(payload, channel, pattern)` |
| Client `pmessage` event      | `(pattern, channel, payload)` |
| Sharded handler              | `(payload, channel)`          |
| Client `smessage` event      | `(channel, payload)`          |
| Channel JSON handler         | `(parsed, channel)`           |
| Client `message:json` event  | `(channel, parsed)`           |
| Pattern JSON handler         | `(parsed, channel, pattern)`  |
| Client `pmessage:json` event | `(pattern, channel, parsed)`  |
| Sharded JSON handler         | `(parsed, channel)`           |
| Client `smessage:json` event | `(channel, parsed)`           |

---

# **13. Handler Execution, Concurrency, and Backlog**

## **13.1 Handlers are scheduled asynchronously**

A non-serial handler is not called inline as a direct parser-frame callback.

The manager schedules it through:

```js
Promise.resolve().then(task)
```

This supports both synchronous and Promise-returning handlers.

The client-level `message`, `pmessage`, or `smessage` event can fire before the corresponding subscription handler has completed.

## **13.2 Global non-serial concurrency**

The manager maintains one active-handler counter across its subscription handles.

The normalized default is:

```txt
pubsub.maxHandlerConcurrency = 64
```

When fewer than 64 non-serial handlers are active, a new task begins immediately.

When the limit is reached, the task can enter the backlog.

## **13.3 Backlog limit**

The normalized default is:

```txt
pubsub.maxBacklog = 10000
```

A value of zero disables backlog storage.

The backlog is shared across non-serial subscription handlers in the manager.

## **13.4 Handler overflow policy**

The effective setting is selected in this order:

```txt
pubsub.handlerOverflow
pubsub.overflow
"drop-oldest"
```

| Policy or condition                             | Current behavior                                        |
| ----------------------------------------------- | ------------------------------------------------------- |
| Capacity available                              | Start handler immediately                               |
| Backlog below limit                             | Append task                                             |
| `drop-oldest` and backlog is full and non-empty | Remove the oldest queued task, then append the new task |
| Any other policy at capacity                    | Drop the incoming task and emit `pubsub:overflow`       |
| `maxBacklog: 0`                                 | Incoming task is dropped and overflow is emitted        |

The policy string is not validated against a fixed list. Values other than `drop-oldest` currently use the incoming-drop branch.

## **13.5 Overflow event**

A dropped incoming task emits:

```txt
Event: pubsub:overflow
Error code: REDIS_PUBSUB_HANDLER_OVERFLOW
Message: Redis Pub/Sub handler backlog limit exceeded.
```

The handler caller does not receive a Promise rejection from `subscribe()`.

## **13.6 Handler timeout**

Set globally:

```js
pubsub: {
  handlerTimeoutMs: 5_000,
}
```

The default is zero, which disables timeout reporting.

When enabled, the manager races the handler Promise against a timer.

Timeout produces:

```txt
Code: REDIS_PUBSUB_HANDLER_TIMEOUT
Message: Redis Pub/Sub handler timed out after <milliseconds>ms.
```

It is reported through:

```txt
pubsub:handler_error
```

> **Timeout is not cancellation**
>
> The underlying handler Promise is not canceled. It can continue running after the timeout event while the manager decrements its active-handler count and starts additional backlog work.

## **13.7 Handler failures**

A synchronous throw or Promise rejection:

* Increments handler-error statistics.
* Is caught by the manager.
* Emits `pubsub:handler_error`.
* Does not close the subscription.
* Does not reject the original `subscribe()` call.
* Does not directly become the parent client’s `error` event.

## **13.8 Pause and resume**

```js
subscription.pause();
subscription.resume();
```

Pause is local:

* No Redis `UNSUBSCRIBE` is sent.
* The underlying record remains active.
* Other handles continue receiving messages.
* Client-level message events continue.
* Handler tasks reached while paused are skipped.
* Backlogged tasks can be skipped when they are later drained.

## **13.9 Per-handle serial execution**

`PubSubManager` accepts:

```js
{
  serial: true,
}
```

as a per-subscription option.

The `RawNodeRedis.subscribe()` convenience method does not forward a third options argument. Use the manager integration explicitly:

```js
const subscription = redis.pubsub.subscribe(
  'events:ordered',
  async (payload, channel) => {
    await processMessage(payload, channel);
  },
  {
    serial: true,
  },
);
```

A serial handle uses its own Promise chain, so one invocation for that handle completes before the next begins.

> **Concurrency boundary**
>
> The serial path calls the handler runner directly from the per-handle chain rather than entering through the normal backlog admission gate. It is sequential per handle, but it does not use the initial global non-serial concurrency check.

## **13.10 Client wrapper ignores a third argument**

This does not enable serial execution:

```js
redis.subscribe(
  'events',
  handler,
  { serial: true },
);
```

The `RawNodeRedis.subscribe()` method forwards only `channels` and `handler`. The third JavaScript argument is ignored.

---

# **14. JSON Subscription Methods**

## **14.1 APIs**

```js
subscribeJSON(channels, handler)
psubscribeJSON(patterns, handler)
ssubscribeJSON(channels, handler)
```

These methods create normal subscription handles with the internal JSON flag enabled.

## **14.2 JSON handler signatures**

| Method             | Handler signature                 |
| ------------------ | --------------------------------- |
| `subscribeJSON()`  | `(parsedValue, channel)`          |
| `psubscribeJSON()` | `(parsedValue, channel, pattern)` |
| `ssubscribeJSON()` | `(parsedValue, channel)`          |

## **14.3 JSON parsing is shared per record message**

When a record has several JSON handles, the manager:

1. Parses the raw message once.
2. Delivers the same parsed value to all active JSON handles.

A record can simultaneously contain:

* Raw handlers.
* JSON handlers.

Raw handlers receive the decoded payload through the ordinary scheduler. JSON handlers receive the parsed value after JSON processing.

## **14.4 JSON methods do not require `pubsub.json.enabled`**

The manager stores:

```js
jsonEnabled = json.enabled === true
```

but no current execution branch uses that field to authorize or disable `subscribeJSON()`.

Therefore:

```js
redis.subscribeJSON(...)
```

performs JSON handling even when:

```txt
pubsub.json.enabled is omitted or false
```

The JSON subscription method itself activates JSON parsing for that handle.

## **14.5 Detection behavior**

The computed default is:

```txt
pubsub.json.detect = true
```

With detection enabled, the manager inspects the first non-whitespace byte or character.

It attempts parsing only when the payload begins with:

```txt
{
[
```

Consequences:

| JSON payload     | Default detection result |
| ---------------- | ------------------------ |
| Object           | Parsed                   |
| Array            | Parsed                   |
| String literal   | Ignored                  |
| Number           | Ignored                  |
| `true` / `false` | Ignored                  |
| `null`           | Ignored                  |

Set:

```js
pubsub: {
  json: {
    detect: false,
  },
}
```

to attempt parsing JSON primitives.

## **14.6 Parsed `null` is suppressed**

After parsing, the manager executes:

```js
if (parsed === null) return;
```

A payload whose JSON result is `null` does not invoke:

* The JSON subscription handler.
* `message:json`.
* `pmessage:json`.
* `smessage:json`.

This remains true even when detection is disabled.

## **14.7 Small-message path**

When the raw payload is below `json.thresholdBytes`, the manager uses:

```js
JSON.parse()
```

on the main JavaScript thread.

The parse is started from an asynchronous task, but the actual JSON parsing remains synchronous once that task runs.

## **14.8 Worker path**

When the raw payload byte length is at least the threshold, the manager uses the lazily created `JsonParsePool`.

The default threshold is:

```txt
65536 bytes
```

The comparison is inclusive:

```txt
payload bytes >= thresholdBytes
```

## **14.9 Lazy worker creation**

No JSON parse worker exists when:

* The client is constructed.
* JSON subscriptions are created.
* Only messages below the threshold arrive.

The first offloaded parse constructs the pool and immediately spawns its configured worker count.

With no explicit worker count, the pool computes:

```txt
min(4, max(1, available CPU count - 1))
```

## **14.10 Worker input ownership**

The JSON pool does not transfer Buffer-backed parser slices by default.

Structured cloning copies the payload safely for the worker rather than detaching a socket chunk that other parser values could still reference.

## **14.11 JSON parse order**

The computed default is:

```txt
pubsub.json.preserveOrder = true
```

The manager maintains one JSON task chain per channel string.

For a single channel, parse and dispatch scheduling occur in received order.

This does not by itself guarantee handler-completion order because ordinary JSON handles still use the non-serial handler scheduler.

For completion ordering, use a manager-level subscription with:

```js
{
  json: true,
  serial: true,
}
```

## **14.12 JSON subscription example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  pubsub: {
    json: {
      thresholdBytes: 64 * 1024,
      detect: true,
      overflow: 'reject',
      preserveOrder: true,
    },
  },
});

redis.on('error', console.error);

redis.on('pubsub:json_error', (error, context) => {
  console.error('JSON subscription error:', {
    code: error?.code,
    message: error?.message,
    context,
  });
});

let subscription;

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  subscription = redis.subscribeJSON(
    'events:json',
    (value, channel) => {
      console.log({
        channel,
        type: value?.type,
      });
    },
  );

  subscription.on('error', console.error);
  await subscription.ready();

  await redis.publish(
    'events:json',
    JSON.stringify({
      type: 'account.updated',
      accountId: 42,
    }),
  );
} finally {
  await subscription?.unsubscribe().catch(() => {});
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **14.13 JSON client events require an active JSON handler**

The manager creates a JSON parse task only when at least one active, unpaused JSON handle has a function handler.

This is different from ordinary raw message events.

Creating a JSON subscription with no handler does not independently produce `message:json` events:

```js
redis.subscribeJSON('events:json');
```

At least one callable JSON handler must be active for parsing and the parsed client event to occur.

---

# **15. Pub/Sub JSON Configuration**

| Option                       | Accepted form |              Computed default | Effect                                              |
| ---------------------------- | ------------- | ----------------------------: | --------------------------------------------------- |
| `pubsub.json.enabled`        | Boolean       |                       `false` | Stored, but does not gate JSON subscription methods |
| `pubsub.json.thresholdBytes` | Number        |                       `65536` | Offload threshold                                   |
| `pubsub.json.detect`         | Boolean       |                        `true` | Parse only object/array-looking payloads            |
| `pubsub.json.overflow`       | String        |                      `reject` | Worker-pool pressure behavior                       |
| `pubsub.json.maxInFlight`    | Number        |         `4096`, minimum `128` | Maximum pool-wide in-flight parse jobs              |
| `pubsub.json.workers`        | Number        | Pool-computed CPU-based count | Worker count on lazy pool creation                  |
| `pubsub.json.preserveOrder`  | Boolean       |                        `true` | Maintain per-channel parse/dispatch chains          |

## **15.1 Worker overflow behavior**

| Policy   | Current pool behavior                                  |
| -------- | ------------------------------------------------------ |
| `reject` | Reject the parse job with `JSON_POOL_OVERFLOW`         |
| `drop`   | Reject the dropped parse job with `JSON_POOL_OVERFLOW` |
| `sync`   | Fall back to main-thread `JSON.parse()`                |
| `queue`  | Attempt to queue the job                               |

The manager catches all of these parse rejections and emits:

```txt
pubsub:json_error
```

The corresponding JSON handler is skipped.

## **15.2 Queue-policy limitation**

`PubSubManager` constructs the pool with only:

```txt
workers
maxInFlight
overflow
```

It does not forward a positive `maxQueued`.

`JsonParsePool` defaults `maxQueued` to zero. Consequently, selecting JSON overflow policy `queue` through the current Pub/Sub manager leaves the parse queue disabled and produces an overflow rejection when queueing is required.

## **15.3 Offloaded payload size**

The lazily constructed pool retains its default:

```txt
maxPayloadBytes = 32 MiB
```

An offloaded message above that limit can reject with:

```txt
JSON_PAYLOAD_TOO_LARGE
```

The small main-thread path does not use the pool’s payload-size check.

## **15.4 Worker references**

The Pub/Sub manager does not pass `unrefWorkers: true` to `JsonParsePool`.

The pool’s workers can therefore keep the Node.js process active until the Pub/Sub manager is closed or disconnected.

---

# **16. Reconnect and Resubscription**

## **16.1 Subscriber reconnect behavior**

A subscriber connection inherits the parent’s connection and reconnect settings except for the explicit subscriber overrides.

On a subscriber connection’s `ready` event, the manager:

1. Reads every current record assigned to that slot.
2. Marks each record unacknowledged.
3. Sends one subscription command per non-empty kind:

   * `SUBSCRIBE`
   * `PSUBSCRIBE`
   * `SSUBSCRIBE`

## **16.2 Retained handles**

Local handles and records remain registered across an ordinary subscriber reconnect.

Messages can resume after the new subscription acknowledgements arrive.

## **16.3 Reconnect events**

The manager forwards:

```txt
pubsub:reconnecting
pubsub:disconnect
```

with the connection slot included in the payload.

## **16.4 Readiness is not renewed**

`handle.ready()` is the initial one-shot readiness Promise.

It does not become pending again during reconnect and does not provide a separate “resubscribed” Promise.

Applications that need reconnect visibility should observe the client’s Pub/Sub lifecycle and acknowledgement events.

## **16.5 Error before initial readiness**

A subscriber connection error can:

* Reject a pending `handle.ready()`.
* Emit the handle’s `error` event.
* Leave the local handle registered.
* Allow the underlying connection’s reconnect policy to continue.

Because the readiness Promise is already rejected, a later successful reconnect does not make that same Promise resolve.

## **16.6 Subscription write failure boundary**

The manager catches synchronous encoding or write errors from `_writeSubscription()` and emits:

```txt
pubsub:error
```

That catch path does not directly call each handle’s failure method.

A handle’s `ready()` Promise can therefore remain pending if a subscription write fails synchronously without a subsequent connection error or acknowledgement.

---

# **17. Client and Handle Events**

The Pub/Sub integration has two event-delivery mechanisms:

1. Most manager events use direct `client.emit(event, ...args)`.
2. Main-connection RESP3 `pubsub:push` uses the client’s defensive `_emitSafe()` path.

These mechanisms have different listener-error behavior.

## **17.1 Manager-forwarded client events**

| Event                  | Listener signature                  | Origin                                 | When it fires                                |
| ---------------------- | ----------------------------------- | -------------------------------------- | -------------------------------------------- |
| `subscribe`            | `(channel, count)`                  | Subscription acknowledgement           | `SUBSCRIBE` acknowledgement arrives          |
| `unsubscribe`          | `(channel, count)`                  | Unsubscription acknowledgement         | `UNSUBSCRIBE` acknowledgement arrives        |
| `psubscribe`           | `(pattern, count)`                  | Pattern acknowledgement                | `PSUBSCRIBE` acknowledgement arrives         |
| `punsubscribe`         | `(pattern, count)`                  | Pattern unsubscription acknowledgement | `PUNSUBSCRIBE` acknowledgement arrives       |
| `ssubscribe`           | `(channel, count)`                  | Sharded acknowledgement                | `SSUBSCRIBE` acknowledgement arrives         |
| `sunsubscribe`         | `(channel, count)`                  | Sharded unsubscription acknowledgement | `SUNSUBSCRIBE` acknowledgement arrives       |
| `message`              | `(channel, payload)`                | Raw channel message                    | `message` frame arrives                      |
| `pmessage`             | `(pattern, channel, payload)`       | Raw pattern message                    | `pmessage` frame arrives                     |
| `smessage`             | `(channel, payload)`                | Raw sharded message                    | `smessage` frame arrives                     |
| `message:json`         | `(channel, parsed)`                 | Parsed channel message                 | JSON parse succeeds                          |
| `pmessage:json`        | `(pattern, channel, parsed)`        | Parsed pattern message                 | JSON parse succeeds                          |
| `smessage:json`        | `(channel, parsed)`                 | Parsed sharded message                 | JSON parse succeeds                          |
| `pubsub:reconnecting`  | `({ slot, delay, attempt, error })` | Subscriber connection                  | Reconnect is scheduled                       |
| `pubsub:disconnect`    | `({ slot, ...connectionInfo })`     | Subscriber connection                  | Subscriber connection is lost                |
| `pubsub:error`         | `(error, context)`                  | Connection or subscription write       | Pub/Sub connection or write reports an error |
| `pubsub:json_error`    | `(error, context)`                  | JSON parsing                           | JSON parsing or pool dispatch fails          |
| `pubsub:handler_error` | `(error, context)`                  | Handler scheduler                      | Handler throws, rejects, or times out        |
| `pubsub:overflow`      | `(error, context)`                  | Handler scheduler                      | Incoming handler task is dropped             |

### **Listener-error behavior**

These events are forwarded with ordinary:

```js
this.emit(event, ...args);
```

They do not use `_emitSafe()`.

Therefore:

* Listener exceptions are not suppressed by `RawNodeRedis`.
* A thrown client event listener can propagate into Pub/Sub frame processing.
* These events are not automatically forwarded through the client’s `redis:<event>` observability dispatcher path.

Keep manager-forwarded event listeners non-throwing.

## **17.2 Low-level `pubsub:push` event**

When the main connection’s protocol demultiplexer recognizes a RESP3 Pub/Sub push, it:

1. Passes the list to `PubSubManager._handlePushFrame()`.
2. Emits:

```js
{
  type,
  data,
}
```

through the client’s safe event path:

```txt
pubsub:push
```

Listener exceptions for this event are suppressed by `_emitSafe()`.

> **Normal dedicated-connection behavior**
>
> Messages arriving through the manager’s dedicated subscriber connections are handled directly by `PubSubManager`; they do not first emit the client’s low-level `pubsub:push` event.

## **17.3 Subscription-handle events**

| Handle event | Payload             | When it fires                           | Listener behavior                 |
| ------------ | ------------------- | --------------------------------------- | --------------------------------- |
| `ready`      | Subscription handle | All initial names are acknowledged      | Standard `EventEmitter`           |
| `pause`      | None                | `pause()` is called                     | Standard `EventEmitter`           |
| `resume`     | None                | `resume()` is called                    | Standard `EventEmitter`           |
| `close`      | None                | Normal local unsubscription completes   | Standard `EventEmitter`           |
| `error`      | Error               | Subscriber connection reports a failure | Special Node error-event behavior |

The handle’s `error` event requires a listener to prevent the normal unhandled-`error` throw.

## **17.4 Raw and JSON events can both fire**

For a JSON subscription message:

* The ordinary raw `message`, `pmessage`, or `smessage` event is emitted.
* JSON parsing occurs separately.
* The parsed `*:json` event is emitted after successful parsing.

Applications can observe both forms.

---

# **18. Error Inventory**

| Error / Code                                                         | Origin                            | Trigger                                                   | Delivery                                                    |
| -------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------- |
| `TypeError` / `SUBSCRIBE requires at least one channel or pattern.`  | `PubSubManager`                   | No effective channel remains after normalization          | Synchronous throw                                           |
| `TypeError` / `PSUBSCRIBE requires at least one channel or pattern.` | `PubSubManager`                   | No effective pattern remains                              | Synchronous throw                                           |
| `TypeError` / `SSUBSCRIBE requires at least one channel or pattern.` | `PubSubManager`                   | No effective sharded channel remains                      | Synchronous throw                                           |
| `Error` / `Redis Pub/Sub manager is closing.`                        | `PubSubManager`                   | New subscription attempted after shutdown begins          | Synchronous throw                                           |
| Connection error                                                     | Subscriber `RedisConnection`      | Connect, bootstrap, parser, socket, or reconnect failure  | `pubsub:error`; pending readiness rejection; handle `error` |
| Encoder or write error                                               | Subscription write helper         | Subscription or unsubscription write fails synchronously  | `pubsub:error`                                              |
| `REDIS_PUBSUB_HANDLER_OVERFLOW`                                      | Handler scheduler                 | Incoming task cannot enter the bounded backlog            | `pubsub:overflow`; task dropped                             |
| `REDIS_PUBSUB_HANDLER_TIMEOUT`                                       | Handler scheduler                 | Handler exceeds configured reporting timeout              | `pubsub:handler_error`; underlying task continues           |
| Original handler error                                               | Handler scheduler                 | Handler throws or rejects                                 | `pubsub:handler_error`                                      |
| Native `SyntaxError`                                                 | Main-thread JSON path             | `JSON.parse()` fails                                      | `pubsub:json_error`; JSON handler skipped                   |
| `JSON_PARSE_ERROR`                                                   | JSON worker or sync pool fallback | Worker-side or pool-side parsing fails                    | `pubsub:json_error`; JSON handler skipped                   |
| `JSON_POOL_OVERFLOW`                                                 | JSON parse pool                   | Pool is saturated under reject/drop/disabled queue policy | `pubsub:json_error`; JSON handler skipped                   |
| `JSON_PAYLOAD_TOO_LARGE`                                             | JSON parse pool                   | Offloaded payload exceeds pool limit                      | `pubsub:json_error`; JSON handler skipped                   |
| `JSON_POOL_CLOSED` / `JSON_POOL_DESTROYED`                           | JSON parse pool                   | Parse is attempted during or after pool shutdown          | `pubsub:json_error`                                         |

## **18.1 No subscription-readiness timeout**

The callable handle has no built-in:

```txt
timeoutMs
AbortSignal
```

for `ready()`.

It can remain pending when no acknowledgement or terminal error reaches it.

## **18.2 Handler errors are not readiness errors**

A handler failure does not:

* Reject `ready()`.
* Close the handle.
* Unsubscribe the channel.
* Reject a prior subscription API call.

It is asynchronous delivery-time behavior.

---

# **19. Redis Request/Reply Separation**

## **19.1 Channel subscription**

| Layer                  | Behavior                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `SUBSCRIBE <channel...>` through a dedicated subscriber connection                                         |
| Redis normally replies | ⚠️ **External Redis behavior:** one subscription acknowledgement per channel, followed by message frames   |
| RawNode Redis exposes  | Callable handle immediately; `ready()` after all acknowledgements; handlers and client events for messages |

## **19.2 Pattern subscription**

| Layer                  | Behavior                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `PSUBSCRIBE <pattern...>`                                                              |
| Redis normally replies | ⚠️ **External Redis behavior:** pattern acknowledgements and matched `pmessage` frames |
| RawNode Redis exposes  | Handle readiness plus `(payload, channel, pattern)` handler calls                      |

## **19.3 Sharded subscription**

| Layer                  | Behavior                                                                       |
| ---------------------- | ------------------------------------------------------------------------------ |
| RawNode Redis sends    | `SSUBSCRIBE <channel...>`                                                      |
| Redis normally replies | ⚠️ **External Redis behavior:** sharded acknowledgements and `smessage` frames |
| RawNode Redis exposes  | Handle readiness plus `(payload, channel)` handler calls                       |

## **19.4 Unsubscription**

| Layer                  | Behavior                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | The appropriate unsubscribe command when the final local owner of each record is removed and the connection is ready              |
| Redis normally replies | ⚠️ **External Redis behavior:** unsubscribe acknowledgement frames                                                                |
| RawNode Redis exposes  | Local `Promise<boolean>` from a handle or `Promise<number>` from a manager-wide removal; it does not wait for the acknowledgement |

## **19.5 JSON subscription**

| Layer                  | Behavior                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| RawNode Redis receives | Raw Pub/Sub message payload                                                                           |
| Redis normally sends   | ⚠️ **External Redis behavior:** an ordinary Pub/Sub payload; Redis does not parse JSON for the client |
| RawNode Redis exposes  | Parsed JavaScript value to JSON handlers, or `pubsub:json_error` when parsing fails                   |

---

# **20. Unsubscription and Resource Cleanup**

## **20.1 Handle-level cleanup**

```js
await subscription.unsubscribe();
```

The handle:

* Becomes closed.
* Is removed from the manager’s handle registry.
* Is removed from every name it owns.
* Emits `close`.
* Returns `true`.

Calling it again returns `false`.

## **20.2 Callable cleanup**

The handle itself performs the same operation:

```js
await subscription();
```

## **20.3 Final local owner**

The Redis unsubscription command is written only when a record’s final local handle is removed.

This prevents one local consumer from removing a subscription still needed by another.

## **20.4 Parent-client graceful close**

`RawNodeRedis.close()` invokes:

```js
await this.pubsub.close({ timeoutMs })
```

The manager then:

1. Marks itself closing.
2. Removes current handles.
3. Writes unsubscription commands where connections are ready.
4. Closes all subscriber connections with `drain: false`.
5. Clears records, active sets, handlers, and backlog.
6. Clears JSON ordering chains.
7. Destroys the JSON parse pool and workers.

Normal handle removal during this path emits each handle’s `close` event.

## **20.5 Hard disconnect**

`RawNodeRedis.disconnect()` calls:

```js
this.pubsub.disconnect()
```

The manager:

* Disconnects subscriber connections immediately.
* Marks handles closed.
* Resolves pending readiness Promises.
* Clears local registries.
* Drops the handler backlog.
* Destroys the JSON parse pool.

The hard cleanup path does not call `_removeHandle()` for every handle and therefore does not emit each normal handle `close` event.

## **20.6 Reconnection after parent shutdown**

After `PubSubManager.close()` or `disconnect()`:

```txt
_closing = true
```

New subscription attempts throw:

```txt
Redis Pub/Sub manager is closing.
```

A later `RawNodeRedis.connect()` call does not reconstruct the manager. Create a new client instance for a fresh complete lifecycle after shutdown.

---

# **21. Operational Inspection**

The manager exposes source-backed operational methods through `client.pubsub`.

| Method       | Return                                                                 |
| ------------ | ---------------------------------------------------------------------- |
| `pressure()` | Current subscription, handler, JSON-chain, and JSON-pool pressure      |
| `snapshot()` | Pressure plus connection slots and accumulated statistics              |
| `health()`   | Status, pressure ratio, required/ready connection counts, and snapshot |

## **21.1 Pressure shape**

```js
{
  subscriptions,
  channels,
  patterns,
  shardedChannels,
  handlerActive,
  handlerBacklog,
  handlerConcurrency,
  jsonChains,
  jsonPool,
}
```

## **21.2 Connection snapshot**

Each slot includes:

```js
{
  index,
  status,
  channels,
  patterns,
  shardedChannels,
  connection,
}
```

An unused slot reports:

```txt
status = "idle"
```

## **21.3 Manager statistics**

The manager tracks:

```txt
subscriptionsCreated
subscriptionsClosed
messages
patternMessages
shardedMessages
handlerRuns
handlerErrors
handlerTimeouts
handlerDropped
jsonParsed
jsonErrors
reconnects
```

These manager statistics are the source-backed Pub/Sub delivery counters.

> **Current client-metric boundary**
>
> `RawNodeRedis` defines a top-level `pubsubMessages` metric field, but the current Pub/Sub delegation does not increment it. Use `client.pubsub.snapshot().stats` for current message counters.

---

# **22. Additional Usage Patterns**

## **22.1 Pause without unsubscribing**

```js
const subscription = redis.subscribe(
  'events:maintenance',
  (payload) => {
    console.log(payload);
  },
);

await subscription.ready();

subscription.pause();

// Redis subscription remains active.
// This handle skips message processing.

subscription.resume();

await subscription.unsubscribe();
```

Client-level `message` events and other handles remain unaffected by this handle’s pause state.

## **22.2 Two independent handlers on one wire subscription**

```js
const audit = redis.subscribe(
  'orders',
  (payload) => {
    console.log('audit:', payload);
  },
);

const projection = redis.subscribe(
  'orders',
  (payload) => {
    console.log('projection:', payload);
  },
);

await Promise.all([
  audit.ready(),
  projection.ready(),
]);

await audit.unsubscribe();
// `projection` continues receiving messages.

await projection.unsubscribe();
// The final local owner is removed.
```

## **22.3 Buffer payloads**

```js
const redis = new RawNodeRedis({
  pubsub: {
    returnBuffers: true,
  },
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);
redis.on('pubsub:error', console.error);

const subscription = redis.subscribe(
  'events:binary',
  (payload, channel) => {
    if (!Buffer.isBuffer(payload)) {
      throw new TypeError('Expected a Buffer payload.');
    }

    const retained = Buffer.from(payload);

    console.log({
      channel,
      bytes: retained.length,
    });
  },
);

subscription.on('error', console.error);

try {
  await subscription.ready();
} finally {
  await subscription.unsubscribe();
  await redis.close({
    drain: false,
  });
}
```

The subscriber connection starts even though the main connection was not explicitly connected.

## **22.4 Per-handle serial JSON processing**

```js
const subscription = redis.pubsub.subscribeJSON(
  'events:ordered-json',
  async (value, channel) => {
    await storeInOrder(channel, value);
  },
  {
    serial: true,
  },
);

subscription.on('error', console.error);
await subscription.ready();
```

This uses the package-public manager integration because the `RawNodeRedis.subscribeJSON()` convenience method does not forward per-handle options.

---

# **23. Performance and Resource Characteristics**

## **23.1 Shared wire subscriptions**

For one kind and one normalized name, the manager stores one Redis subscription record regardless of the number of local handles.

Adding another handler to an acknowledged record does not send another subscription command.

## **23.2 Name routing cost**

Connection-slot selection applies FNV-1a over the subscription name.

Its cost grows linearly with the channel or pattern byte length.

## **23.3 Handler scheduling**

Non-serial handler admission is constant-time apart from backlog-array operations.

The backlog uses:

```js
shift()
```

for oldest-task removal and draining. Removing the first item from a large JavaScript array can require moving remaining entries.

## **23.4 JSON parse allocation**

Small JSON payloads:

* Convert Buffers to UTF-8 strings.
* Use main-thread `JSON.parse()`.

Large JSON payloads:

* Are structured-cloned to a worker.
* Are parsed in `JsonParsePool`.
* Return the parsed JavaScript value through worker messaging.

## **23.5 JSON worker creation**

Worker creation is lazy but occurs as a group when the pool is first constructed.

The default worker count is CPU-derived and capped at four.

## **23.6 Handler timeout overhead**

A configured handler timeout creates one timer for every running handler task. Timers are unreferenced when supported.

## **23.7 Socket and queue memory**

Memory can be retained by:

* Subscriber connection offline queues.
* Subscriber write batches.
* Subscription records.
* Handler backlog entries.
* Parser Buffer views.
* JSON ordering chains.
* In-flight JSON jobs.
* Worker message copies.

## **23.8 Subscription connections stay open**

Unsubscribing all names does not close their previously created connection slots. This favors reuse but preserves socket resources until manager or client cleanup.

## **23.9 No benchmark claim**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **24. Security and Operational Safety**

## **24.1 Pub/Sub payloads are untrusted input**

Raw payloads can contain arbitrary bytes or text.

Handlers must validate payload structure before using it in:

* Application state.
* Logs.
* File paths.
* Commands.
* HTML or other output contexts.

## **24.2 JSON parsing is not schema validation**

A successful JSON parse proves only syntactic JSON validity.

The manager does not validate:

* Required fields.
* Field types.
* Object depth on the main-thread path.
* Application authorization.
* Message origin.

## **24.3 JSON sync overflow can block the event loop**

When:

```js
pubsub: {
  json: {
    overflow: 'sync',
  },
}
```

worker saturation can cause main-thread `JSON.parse()`.

Large payloads can delay the event loop.

## **24.4 Handler timeouts do not stop side effects**

A handler can time out locally and continue:

* Running code.
* Performing I/O.
* Mutating application state.
* Completing later.

Do not interpret `REDIS_PUBSUB_HANDLER_TIMEOUT` as cancellation.

## **24.5 Sharded Pub/Sub is not locally authorized or routed**

The client sends the commands. Redis controls command permission and delivery.

## **24.6 Binary channel display**

Binary channel and pattern names are converted to UTF-8 strings for:

* Handler channel arguments.
* Client events.
* Active-name display sets.

Arbitrary non-UTF-8 names may not round-trip through those display strings. The internal record identity remains byte-based.

## **24.7 Event listeners must not throw**

Manager-forwarded client events use standard `EventEmitter` behavior. A thrown listener can interrupt Pub/Sub processing.

## **24.8 Handle error listeners**

Attach a handle-level `error` listener because `SubscriptionState` emits the special Node.js `error` event.

---

# **25. Confirmed Limitations and Edge Cases**

## **25.1 Client convenience methods expose no per-subscription options**

`serial` can be selected through `client.pubsub`, not through the two-argument client wrappers.

## **25.2 `subscribe()` returns before Redis acknowledgement**

Use `handle.ready()`.

## **25.3 `ready()` has no timeout or AbortSignal**

It can remain pending when acknowledgements never arrive.

## **25.4 Readiness is not renewed after reconnect**

It represents initial acknowledgement only.

## **25.5 Closing before readiness resolves rather than rejects readiness**

Inspect `handle.closed` after such cleanup when relevant.

## **25.6 Unsubscription does not await Redis acknowledgement**

The returned Promise represents local removal and the write attempt.

## **25.7 Targeting one channel can close a multi-channel handle completely**

Use separate handles for independently removable names.

## **25.8 Empty subscriber slots are not closed automatically**

Connections remain until manager cleanup.

## **25.9 Pausing does not stop the Redis subscription**

It only suppresses that handle’s handler dispatch.

## **25.10 Pausing does not suppress client-level raw message events**

Those events are emitted independently of handle pause state.

## **25.11 Handler timeout is not cancellation**

The underlying handler can continue after the timeout event.

## **25.12 Serial handles do not enter through the normal concurrency admission gate**

They are sequential per handle but use a separate scheduling route.

## **25.13 Default JSON detection accepts only object- or array-looking payloads**

JSON primitives are ignored unless detection is disabled.

## **25.14 Parsed JSON `null` is never delivered**

The manager returns before handler and parsed-event dispatch.

## **25.15 `pubsub.json.enabled` does not gate JSON methods**

Calling a JSON subscription method is sufficient to activate parsing for that handle.

## **25.16 JSON queue overflow is not fully configurable through this manager**

The manager does not forward a positive parse-pool queue size.

## **25.17 JSON client events require at least one active JSON handler**

A JSON handle without a function does not cause parsing.

## **25.18 Pub/Sub manager events do not use `_emitSafe()`**

Listener exceptions can propagate, and those events do not use the `redis:<event>` dispatcher bridge.

## **25.19 Subscription-handle `error` is a standard EventEmitter error event**

Omitting its listener can throw.

## **25.20 Synchronous subscription-write errors do not directly reject readiness**

The manager emits `pubsub:error`; the handle can remain pending.

## **25.21 Sharded methods have no local support check**

Redis determines whether `SSUBSCRIBE`, `SUNSUBSCRIBE`, and `SPUBLISH` are accepted.

## **25.22 The local subscription pool is not Redis Cluster routing**

Every base-client slot uses the configured standalone endpoint.

## **25.23 Client-level `pubsubMessages` is not updated**

Use the manager’s own statistics.

## **25.24 Hard disconnect does not emit each handle’s normal `close` event**

It marks and clears handles through the manager cleanup path.

## **25.25 Main `connectAsync()` does not wait for subscription readiness**

Main connection readiness and subscriber connection readiness are independent.

---

# **26. Chapter Summary**

`RawNodeRedis` keeps subscription traffic separate from its normal command/reply FIFO by delegating to `PubSubManager`.

The core ownership flow is:

```txt
subscribe / psubscribe / ssubscribe
                │
                ▼
       callable local handle
                │
                ▼
  shared record for kind + name
                │
                ▼
 deterministic local pool slot
                │
                ▼
  lazy subscriber RedisConnection
                │
                ├─► subscription acknowledgement
                │        └─► handle.ready()
                │
                ├─► raw message
                │        ├─► scheduled handler
                │        └─► client message event
                │
                └─► JSON message
                         ├─► detection
                         ├─► main-thread or worker parse
                         ├─► scheduled JSON handler
                         └─► parsed client event
```

The primary operational rules are:

```txt
Subscription calls return handles, not readiness Promises.

Use handle.ready() before assuming Redis acknowledged a subscription.

Several handles can share one underlying wire subscription.

Unsubscribing one shared handle leaves other handlers active.

A multi-name handle is removed as one unit.

Subscriber connections are separate from the main command connection.

Handler failures are reported asynchronously and do not close subscriptions.

Handler timeouts do not cancel handler execution.

JSON parsing is main-thread below the threshold and worker-backed above it.

JSON detection accepts objects and arrays by default.

Parsed JSON null is suppressed.

Reconnect retains local records and resends subscription commands.

Client close owns subscriber connections, backlogs, records, and JSON workers.
```

Reply: “Begin Chapter 10” to continue.
