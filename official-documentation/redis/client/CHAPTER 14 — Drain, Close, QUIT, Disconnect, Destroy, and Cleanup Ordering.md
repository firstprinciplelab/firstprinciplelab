# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 14 — Drain, Close, QUIT, Disconnect, Destroy, and Cleanup Ordering**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/pubsub.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/utils/streams.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/utils/json-pool.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/utils/scripts.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` provides five distinct termination-related operations:

```txt
drain()
close()
quit()
disconnect()
destroy()
```

They are not interchangeable.

* `drain()` waits for local main-connection writes and committed command replies but leaves the client open.
* `close()` performs staged, mostly awaited cleanup and can attempt graceful draining.
* `quit()` conditionally sends Redis `QUIT`, then always runs `close()`.
* `disconnect()` performs immediate hard cleanup without awaiting several delegated resources.
* `destroy()` marks the client destroyed, increments its destroy metric, and delegates to `disconnect()`.

The shutdown path coordinates more than the main socket. It can own Stream consumers, Pub/Sub subscriber connections, pooled role clients, a tracking cache, Redis Function state, JSON worker threads, an optional publisher connection, command tickets, timeout tombstones, and the main `RedisConnection`.

---

# **2. What Problem Does the Shutdown Layer Solve?**

A high-level Redis client cannot terminate safely by merely destroying one socket.

## **2.1 Challenge 1 — Written commands can still be waiting for replies**

A command can have:

* Entered the main connection’s write batch.
* Been committed into the wire-reply FIFO.
* Been handed to `socket.write()`.
* Timed out locally while its Redis reply is still outstanding.

A graceful shutdown must account for both transport writes and pending reply ownership.

## **2.2 Challenge 2 — Offline commands are not in the pending-reply queue**

Commands queued while the connection is not ready remain in `RedisConnection.offlineQueue`.

They have not committed and therefore do not appear in:

```js
client.pendingQueue
```

A shutdown path must separately settle them through the connection’s queue cleanup.

## **2.3 Challenge 3 — The client can own several independent Redis connections**

Depending on configuration and use, one `RawNodeRedis` instance can own:

* The main command connection.
* An optional dedicated publisher connection.
* Pub/Sub subscriber connections.
* Blocking-role clients.
* Transaction-role clients.
* Monitor-role clients.
* Arbitrary custom role clients.

Closing only the main connection would leave those resources active.

## **2.4 Challenge 4 — Some owned resources are not sockets**

The client can also own:

* Active Stream consumer loops.
* In-flight Stream handlers.
* A JSON stringify worker pool.
* A Pub/Sub JSON parse worker pool.
* A tracking-cache listener and stored values.
* Role-pool waiter timers.
* Tombstone-pressure timers.
* Function loaded-state and in-flight maps.

These require subsystem-specific cleanup.

## **2.5 Challenge 5 — Fast termination and graceful termination have different goals**

Graceful termination attempts to preserve replies and write completion.

Hard termination prioritizes immediate local cleanup and rejects outstanding work as potentially written where appropriate.

The client therefore exposes separate APIs rather than making every termination method behave identically.

---

# **3. Shutdown API Comparison**

| API              | Return          |            Sends Redis `QUIT` |                   Waits main write batch |                  Waits committed replies | Stops Stream consumers |                          Closes delegated resources | Intended use                                      |
| ---------------- | --------------- | ----------------------------: | ---------------------------------------: | ---------------------------------------: | ---------------------: | --------------------------------------------------: | ------------------------------------------------- |
| `drain(options)` | `Promise<true>` |                            No |                                      Yes |                                      Yes |                     No |                                                  No | Quiesce current main-command work without closing |
| `close(options)` | `Promise<void>` |                            No |                            When graceful |                            When graceful |       Yes, best effort |                                 Yes, mostly awaited | Normal application shutdown                       |
| `quit()`         | `Promise<void>` | When main connection is ready | According to subsequent `close()` policy | According to subsequent `close()` policy |                    Yes |                                                 Yes | Request Redis-side `QUIT`, then close             |
| `disconnect()`   | `undefined`     |                            No |                                       No |                                       No |                 **No** | Immediate; role-pool close continues asynchronously | Emergency or hard shutdown                        |
| `destroy()`      | `undefined`     |                            No |                                       No |                                       No |                 **No** |                    Same hard path as `disconnect()` | Mark destroyed and hard-disconnect                |

> **Important**
>
> `close()` does not send `QUIT`.
> `disconnect()` and `destroy()` do not send `QUIT`.
> Only `quit()` attempts the Redis `QUIT` command.

---

# **4. Public API Classification**

| Surface                        | Classification          | Purpose                                                         | Stability                                 |
| ------------------------------ | ----------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| `drain()`                      | Public instance API     | Wait for main transport drain and an empty committed reply FIFO | Public                                    |
| `close()`                      | Public instance API     | Perform staged shutdown and release owned resources             | Public                                    |
| `quit()`                       | Public instance API     | Send `QUIT` when ready, then close                              | Public                                    |
| `disconnect()`                 | Public instance API     | Hard, synchronous initiation of cleanup                         | Public                                    |
| `destroy()`                    | Public instance API     | Mark destroyed and hard-disconnect                              | Public                                    |
| `_rejectAllPending()`          | 🔒 Internal machinery   | Reject and clear committed command tickets                      | Internal / unstable                       |
| `_closeJsonStringifyPool()`    | 🔒 Internal machinery   | Close or destroy the lazy stringify pool                        | Internal / unstable                       |
| `_clearTombstoneTimer()`       | 🔒 Internal machinery   | Clear the tombstone age timer                                   | Internal / unstable                       |
| `RedisConnection.close()`      | Delegated subsystem API | Close one transport connection                                  | Not a substitute for client-level cleanup |
| `RedisConnection.disconnect()` | Delegated subsystem API | Hard-disconnect one transport connection                        | Not a substitute for client-level cleanup |

---

# **5. Shutdown Mental Model**

## **5.1 Graceful close**

```txt
client.close({ drain: true })
          │
          ▼
stop Stream consumers
          │
          ▼
client status = closing
          │
          ▼
drain main connection
  ├─ write batch becomes empty
  └─ committed pending FIFO becomes empty
          │
          ├─ success ───────────────┐
          │                         │
          └─ failure                │
               ├─ record failure    │
               └─ reject pending    │
                                    ▼
close Pub/Sub manager
          │
          ▼
close all role pools
          │
          ▼
clear tracking cache
          │
          ▼
close Function manager
          │
          ▼
close JSON stringify pool
          │
          ▼
close dedicated publisher
          │
          ▼
close main RedisConnection
          │
          ▼
client status = closed
          │
          └─► emit close
```

## **5.2 Hard disconnect**

```txt
client.disconnect()
          │
          ▼
client status = closed
          │
          ▼
reject committed pending tickets
          │
          ▼
start role-pool close operations
without awaiting them
          │
          ▼
clear tracking cache
close Function manager
          │
          ▼
disconnect publisher
disconnect Pub/Sub
disconnect main connection
destroy JSON stringify pool
          │
          ▼
record hard disconnect
emit close { hard: true }
```

## **5.3 `quit()`**

```txt
client.quit()
     │
     ├─ already closed/destroyed?
     │       └─► resolve without work
     │
     ├─ main connection ready?
     │       ├─ yes ─► sendCommand(['QUIT'])
     │       └─ no  ─► skip Redis command
     │
     └─ finally
          └─► close({ timeoutMs: 1000 })
```

---

# **6. Client State During Shutdown**

The high-level client uses these public status strings during the relevant paths:

```txt
wait
connecting
ready
reconnecting
ended
disconnected
closing
closed
```

It also maintains three separate internal Boolean flags:

```txt
_closed
_closing
_destroyed
```

## **6.1 State effects by operation**

| Operation                       |       `_closing` |                      `_closed` |     `_destroyed` | High-level `status` |
| ------------------------------- | ---------------: | -----------------------------: | ---------------: | ------------------- |
| Initial construction            |          `false` |                        `false` |          `false` | `wait`              |
| `close()` in progress           |           `true` | `false` until final completion |        Unchanged | `closing`           |
| Completed `close()`             |          `false` |                         `true` |        Unchanged | `closed`            |
| `disconnect()`                  |        Unchanged |                         `true` |        Unchanged | `closed`            |
| First `destroy()`               |        Unchanged |          Set by `disconnect()` |           `true` | `closed`            |
| `connect()` after close/destroy | Reset to `false` |               Reset to `false` | Reset to `false` | `connecting`        |

## **6.2 Readiness during `close()`**

`close()` sets the high-level status to `closing`, but it does not immediately change the underlying main connection’s status.

During the early shutdown stages:

```js
client.status === 'closing'
```

can coexist with:

```js
client.isReady() === true
```

Nevertheless, ordinary direct command dispatch through `_sendEncoded()` rejects while `_closing` is true.

## **6.3 Reopening after termination**

`connect()` resets all three client-level flags:

```txt
_closed = false
_destroyed = false
_closing = false
```

and reconnects the existing main `RedisConnection`.

It does **not** reconstruct every resource removed or permanently closed during shutdown.

After a completed `close()` or `disconnect()`:

* The publisher object has been removed.
* The original Pub/Sub manager remains in its closing state.
* The Function manager remains closed.
* Existing role pools have been removed.
* Existing tracking-cache state has been removed.
* The JSON stringify pool has been removed.

> **Lifecycle boundary**
>
> Although the main connection can be reopened by executable code, a closed client is not reconstructed into its original complete feature graph. Create a new `RawNodeRedis` instance for a fresh full lifecycle.

---

# **7. `drain()`**

## **7.1 Signature**

```js
async drain({
  timeoutMs = this.options.gracefulShutdown?.timeoutMs || 15_000,
  signal,
} = {}): Promise<true>
```

## **7.2 Purpose**

`drain()` waits for two main-connection conditions:

1. The low-level connection write batch is empty and socket backpressure is cleared.
2. The high-level committed `pendingQueue` reaches zero.

It does not close the client.

## **7.3 Drain phases**

```txt
drain()
  │
  ▼
await connection.drain()
  │
  ├─ waits queued online write parts
  └─ waits socket drain when backpressured
  │
  ▼
pendingQueue.length === 0?
  │
  ├─ yes ─► return true
  │
  └─ no
       │
       ├─ wait pending:empty
       ├─ watch client disconnect
       ├─ watch AbortSignal
       └─ optional timer
```

## **7.4 What the low-level drain waits for**

`RedisConnection.drain()` waits until:

```txt
writeBatch parts = 0
and
socket backpressure flag = false
```

It can force an immediate write-batch flush.

It does not wait for Redis replies. That second responsibility belongs to the high-level `pendingQueue` phase.

## **7.5 What `drain()` does not wait for**

`drain()` does not wait for:

* Commands retained only in the offline queue.
* Pub/Sub message handlers.
* Stream consumer handlers.
* Role-pool operations.
* Publisher writes.
* JSON worker jobs.
* Tracking-cache loaders.
* Redis Function loads on duplicate clients.
* Application work outside the client.

> **Offline-queue boundary**
>
> An offline command has no committed reply ticket. A client can report an empty `pendingQueue` while `RedisConnection.offlineQueue` still contains commands.

## **7.6 Default timeout**

The computed profile defaults are:

| Profile      | `gracefulShutdown.timeoutMs` | Direct `drain()` default |
| ------------ | ---------------------------: | -----------------------: |
| `compat`     |                     `5000ms` |                 `5000ms` |
| `enterprise` |                    `15000ms` |                `15000ms` |

Passing:

```js
{ timeoutMs: 0 }
```

directly to `drain()` disables both drain-stage timeout timers.

## **7.7 Return value**

Successful drain resolves with:

```js
true
```

It does not return the client or a metrics object.

## **7.8 Direct use does not block new commands**

Calling `drain()` directly does not set `_closing`.

Other application code can continue admitting commands while the drain is waiting.

For a deterministic drain:

1. Stop accepting new application work.
2. Stop long-lived producers.
3. Call and await `drain()`.

## **7.9 Timeout and abort stages**

The error can depend on which drain phase was active.

| Phase                        | Condition                          | Error code                                           |
| ---------------------------- | ---------------------------------- | ---------------------------------------------------- |
| Connection write-batch phase | Socket/write batch disconnects     | Usually connection error or `REDIS_DRAIN_DISCONNECT` |
| Connection write-batch phase | Signal aborts                      | `REDIS_COMMAND_ABORTED`                              |
| Connection write-batch phase | Timer expires                      | `REDIS_DRAIN_TIMEOUT`                                |
| Pending-reply phase          | Client disconnect fallback is used | `REDIS_DRAIN_DISCONNECT`                             |
| Pending-reply phase          | Signal aborts                      | `REDIS_DRAIN_ABORTED`                                |
| Pending-reply phase          | Timer expires                      | `REDIS_DRAIN_TIMEOUT`                                |

The two phases therefore do not use the same abort code.

## **7.10 Disconnect-ordering nuance**

On a main-connection disconnect, the high-level connection handler performs:

```txt
reject all pending tickets
emit pending:empty
emit disconnect
```

A `drain()` already waiting in its pending-reply phase listens for both events.

Because `pending:empty` is emitted first, that drain can resolve with `true` before its `disconnect` listener receives the later event.

> **Event-Ordering Limitation**
>
> In the pending-reply phase, a disconnect can currently satisfy the drain through `pending:empty` rather than reject it. A `true` result should therefore be interpreted as “the local write/pending structures became empty,” not as proof that Redis returned every reply normally.

## **7.11 Pre-aborted signal limitation**

When the connection write batch is already empty and the pending queue is already empty, `drain()` returns `true` before consulting the signal.

When the pending phase is entered, the high-level implementation adds an abort listener but does not first check:

```js
signal.aborted
```

A signal that was already aborted before that phase may not trigger its abort handler.

Use a fresh, non-aborted signal for a new drain operation.

---

# **8. Drain Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const operations = [
    redis.sendCommand(['SET', 'shutdown:a', '1']),
    redis.sendCommand(['GET', 'shutdown:a']),
  ];

  // Stop admitting new application commands before draining.
  await Promise.all(operations);

  await redis.drain({
    timeoutMs: 5_000,
  });
} finally {
  await redis.close({
    drain: false,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* `drain()` sends no Redis command.
* It waits for the main write batch and committed reply FIFO.
* It does not close the client.
* The final `close()` releases owned resources.

---

# **9. `close()`**

## **9.1 Signature**

```js
async close(options = {}): Promise<void>
```

Supported client-level options are:

| Option      | Type                            |                          Computed default | Meaning                                     |
| ----------- | ------------------------------- | ----------------------------------------: | ------------------------------------------- |
| `drain`     | Boolean                         |                `gracefulShutdown.enabled` | Whether to attempt main-command draining    |
| `timeoutMs` | Number-compatible               | `gracefulShutdown.timeoutMs`, then `5000` | Timeout passed to several shutdown stages   |
| `signal`    | `AbortSignal`-compatible object |                               `undefined` | Passed only to the main `drain()` operation |

## **9.2 Profile defaults**

| Profile      | Graceful close by default | Default timeout |
| ------------ | ------------------------: | --------------: |
| `compat`     |                        No |        `5000ms` |
| `enterprise` |                       Yes |       `15000ms` |

## **9.3 Per-call override**

```js
await redis.close({
  drain: true,
  timeoutMs: 10_000,
});
```

forces graceful behavior regardless of profile.

```js
await redis.close({
  drain: false,
});
```

skips main-command drain regardless of profile.

## **9.4 `timeoutMs: 0` behavior**

`close()` selects its timeout using `||`:

```js
Number(
  options.timeoutMs ||
  configuredTimeout ||
  5_000
)
```

A numeric `0` does not disable the close timeout. It falls through to the configured/default value.

This differs from calling `drain({ timeoutMs: 0 })` directly.

## **9.5 Guard behavior**

At entry:

```js
if (this._closing || this._closed) return;
```

Because `close()` is async, an already closing or closed call resolves with `undefined`.

It does not emit another `close` event.

## **9.6 Concurrency boundary**

The client does not retain and return one shared close Promise.

A second call made after `_closing` is set resolves immediately rather than waiting for the first close operation to finish.

Also, `_closing` is set only **after** `streams.stopAll()` completes. Two close calls started during that initial Stream-stop stage can both pass the entry guard.

> **Operational rule**
>
> Coordinate shutdown through one application-owned Promise and have all callers await that same Promise.

---

# **10. Exact `close()` Cleanup Order**

The current executable order is:

## **Stage 1 — Stop Stream consumers**

```js
await this.streams.stopAll({ timeoutMs })
```

Errors are suppressed.

This occurs before:

```txt
_closing = true
status = closing
```

`StreamManager.stopAll()` calls every active consumer’s `stop()` concurrently and uses `Promise.allSettled()`.

The consumer stop default is:

```txt
drain = true
```

Therefore even:

```js
close({ drain: false })
```

first performs a best-effort drain of Stream handlers and read loops.

## **Stage 2 — Enter closing state**

```txt
_closing = true
status = "closing"
```

Direct `_sendEncoded()` command paths reject after this point with `REDIS_CLIENT_CLOSED`.

## **Stage 3 — Drain or reject committed pending commands**

### Graceful path

```js
await this.drain({
  timeoutMs,
  signal: options.signal,
});
```

When drain succeeds, committed tickets have already left `pendingQueue` through normal reply processing.

When drain rejects:

1. A `close:drain-failed` flight record is written.
2. Every remaining committed ticket is rejected with:

```txt
Message: Redis client closing before all replies completed.
Code: REDIS_CLIENT_CLOSED
Delivery: possibly_written
Ambiguous: true
Fatal: true
```

### Non-graceful path

The client immediately rejects every committed ticket with:

```txt
Message: Redis client closing.
Code: REDIS_CLIENT_CLOSED
Delivery: possibly_written
Ambiguous: true
Fatal: true
```

## **Stage 4 — Close Pub/Sub**

The client awaits:

```js
pubsub.close({ timeoutMs })
```

and falls back to:

```js
pubsub.disconnect()
```

if that close rejects.

`PubSubManager.close()`:

1. Removes every local subscription handle.
2. Attempts appropriate unsubscribe writes for final record owners.
3. Resolves pending handle-readiness state.
4. Emits normal handle `close` events.
5. Closes subscriber connections concurrently with `drain: false`.
6. Clears records, handlers, backlog, and active-name sets.
7. Destroys its JSON parse pool.

It does not wait for Redis unsubscription acknowledgements.

## **Stage 5 — Close role pools**

All currently created role pools are closed concurrently:

```js
await Promise.allSettled(
  rolePools.map((pool) => pool.close({
    force: !graceful,
  })),
);
```

The role-pool map is then cleared.

A pool close:

* Rejects waiting borrowers with `REDIS_POOL_CLOSED`.
* Destroys idle resources.
* Destroys active leased resources.
* Stops its idle-sweep timer.
* Awaits its configured resource destroyer.

> **Code/Integration Mismatch**
>
> `RawNodeRedis` passes `force`, but the current `ConnectionPool.close()` implementation does not inspect that field. Resource destruction follows the pool’s ordinary destroyer in both graceful and non-graceful client close paths.

## **Stage 6 — Close tracking cache**

```js
trackingCache.close();
trackingCache = null;
```

The cache:

* Removes its `tracking:invalidate` listener.
* Clears cached entries.
* Clears its in-flight Promise map.

It does not cancel the underlying loader Promises. A loader already running can still finish after cache close.

## **Stage 7 — Close Function manager**

```js
functions.close();
```

This:

* Marks the manager closed.
* Clears in-flight load tracking.
* Clears loaded-state tracking.
* Retains registered Function-library manifests.

It does not cancel Redis commands that were already submitted.

## **Stage 8 — Close JSON stringify pool**

The client awaits:

```js
jsonStringifyPool.close({ timeoutMs })
```

When the pool has no close method or close fails, the client calls:

```js
jsonStringifyPool.destroy()
```

The pool’s graceful close:

* Rejects new jobs.
* Drains queued and in-flight jobs.
* Terminates workers after drain.
* On timeout, rejects queued and in-flight jobs and terminates workers.

The pool reference is set to `null`.

Worker `terminate()` calls are initiated but their returned termination Promises are not individually awaited by the pool.

## **Stage 9 — Close dedicated publisher**

When present, the client awaits:

```js
publisher.close({
  timeoutMs,
  drain: graceful,
});
```

and falls back to `publisher.disconnect()` on failure.

The publisher reference is then set to `null`.

A graceful publisher drain waits for its local write batch and socket backpressure, not for individual Redis command replies. Fast publisher writes have no command tickets.

## **Stage 10 — Close main connection**

The client awaits:

```js
connection.close({
  timeoutMs,
  drain: false,
});
```

and falls back to `connection.disconnect()` on failure.

The high-level client always passes `drain: false` here because any requested main-command drain was handled earlier.

## **Stage 11 — Final client state**

After delegated cleanup succeeds:

```txt
closes metric increments
_closed = true
status = "closed"
```

The client records:

```txt
client:close
```

and emits:

```js
close
```

with:

```js
{
  status: 'closed',
  graceful,
}
```

Finally:

```txt
_closing = false
```

---

# **11. `close()` Is Not One Global Deadline**

The same `timeoutMs` is reused by several shutdown stages, but it is not enforced as one wall-clock deadline for the complete shutdown.

The stages run sequentially.

Potential consumers of the value include:

* Each Stream consumer’s `stop()`.
* Main `drain()`.
* Pub/Sub subscriber connection closes.
* JSON stringify pool close.
* Publisher close.
* Main connection close.

Role-pool close does not receive this timeout.

A Stream consumer can use the timeout while draining handlers and then use another timeout while waiting for its read loop. Role-pool clients can use their own client close defaults.

> **Operational consequence**
>
> Total `close()` duration can exceed `options.timeoutMs`.

---

# **12. Stream-Consumer Shutdown Behavior**

`close()` always starts by calling:

```js
streams.stopAll({ timeoutMs })
```

## **12.1 Handler drain**

Each controller normally waits for its current in-flight handlers.

When that wait reaches its timeout:

* The consumer marks its stop reason as `timeout`.
* Its internal `AbortController` is aborted.
* It then waits for the loop again, bounded by another timeout race.

## **12.2 Blocking read limitation**

A Stream read already waiting in Redis is not sent the controller’s abort signal by the current Stream integration.

A consumer with a long or indefinite:

```txt
XREADGROUP ... BLOCK ...
```

can outlive the controller’s stop timeout until the Redis command settles or its connection closes.

`client.close()` eventually closes the role pools and main connection, which can settle that outstanding read through connection failure.

## **12.3 Hard shutdown difference**

`disconnect()` and `destroy()` do **not** call `streams.stopAll()`.

Active consumer loops can continue:

* Retrying commands against the closed client.
* Sleeping on referenced retry timers.
* Keeping the Node.js process alive.

Stop consumer controllers before choosing the hard path.

---

# **13. What Happens to Commands During `close()`?**

## **13.1 Committed pending commands**

Committed tickets reside in:

```js
client.pendingQueue
```

| Close condition                      | Result                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Graceful drain receives reply        | Promise resolves or rejects from Redis normally                                                  |
| Graceful drain fails                 | Remaining Promise rejects with high-level `REDIS_CLIENT_CLOSED`, `possibly_written`, ambiguous   |
| Non-graceful close                   | Promise rejects immediately with high-level `REDIS_CLIENT_CLOSED`, `possibly_written`, ambiguous |
| Main socket disconnects during close | Client disconnect handling rejects any remaining committed tickets                               |

## **13.2 Offline-queued commands**

Offline envelopes are not in `pendingQueue`.

They are settled later by `RedisConnection.close()`:

```txt
Code: REDIS_CONNECTION_CLOSED
Delivery: not_written
Ambiguous: false
```

A graceful high-level drain does not wait for the connection to become ready and flush those offline envelopes.

## **13.3 Online but uncommitted commands**

An envelope in the online write batch but not yet committed has no pending FIFO position.

If the low-level connection closes before it commits, it is rejected as:

```txt
delivery = not_written
```

## **13.4 Committed or partly written online envelopes**

A committed envelope is conservatively treated as potentially written.

The high-level client rejects its ticket through `pendingQueue` with:

```txt
delivery = possibly_written
ambiguous = true
```

## **13.5 Timed-out tombstones**

A committed ticket whose caller already timed out remains in the pending FIFO as a tombstone.

Bulk pending rejection:

* Settles its wire side.
* Removes its queue position.
* Does not reject its caller again.

## **13.6 Shared bulk-error object**

`WireReplyQueue.rejectAll()` supplies the same Error object to every ticket in one bulk rejection.

Ticket augmentation mutates fields such as:

```txt
ticketId
delivery
retryClass
```

Do not rely on unique Error object identity or permanently unique per-ticket fields when several commands are rejected by one shutdown operation.

---

# **14. Offline Queue and Graceful Close**

A graceful close does not mean every locally accepted offline command will be sent.

Consider:

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

const pending = redis.sendCommand(['SET', 'a', '1']);

await redis.close({
  drain: true,
});
```

The command is initially retained in the connection’s offline queue.

The high-level `pendingQueue` is empty because no ticket committed.

The drain can therefore complete immediately, after which low-level connection close rejects the offline command as not written.

```js
try {
  await pending;
} catch (error) {
  console.log({
    code: error.code,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
  });
}
```

Typical delivery classification:

```txt
delivery = not_written
ambiguous = false
```

---

# **15. Close-Signal Behavior**

`close()` passes `options.signal` only into:

```js
this.drain(...)
```

It is not passed to:

* Stream-controller stop.
* Pub/Sub close.
* Role-pool close.
* Tracking-cache close.
* Function-manager close.
* JSON stringify pool close.
* Publisher close.
* Main connection close.

If the signal aborts the drain:

1. The drain rejects.
2. `close()` records `close:drain-failed`.
3. Remaining committed tickets are rejected as possibly written.
4. Cleanup continues.
5. `close()` does not reject merely because the drain was aborted.

> **Shutdown meaning**
>
> The signal controls the graceful-drain attempt. It does not cancel the complete shutdown.

---

# **16. `close()` Error Handling**

Most expected delegated failures are suppressed or converted into fallback cleanup.

| Stage                  | Failure handling                                      |
| ---------------------- | ----------------------------------------------------- |
| Stream `stopAll()`     | Suppressed                                            |
| Main drain             | Recorded; pending tickets rejected; cleanup continues |
| Pub/Sub close          | Falls back to Pub/Sub disconnect                      |
| Role-pool close        | Collected with `Promise.allSettled()`                 |
| Tracking-cache close   | No explicit catch                                     |
| Function-manager close | No explicit catch                                     |
| JSON stringify close   | Falls back to pool destroy                            |
| Publisher close        | Falls back to publisher disconnect                    |
| Main connection close  | Falls back to main disconnect                         |

Unexpected exceptions from an uncaught delegated cleanup method can still reject `close()`.

In that case, the `finally` block clears `_closing`, but the client may remain partially cleaned with:

```txt
status = closing
_closed = false
```

until another cleanup action is taken.

---

# **17. Graceful Close Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

let shutdownPromise = null;

function shutdown() {
  shutdownPromise ??= redis.close({
    drain: true,
    timeoutMs: 10_000,
  });

  return shutdownPromise;
}

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand([
    'SET',
    'service:state',
    'ready',
  ]);

  // Application work...
} finally {
  await shutdown();
}
```

### **Why retain one shutdown Promise?**

The client does not return the active close operation to later `close()` callers.

An application-owned Promise ensures every shutdown caller waits for the same cleanup sequence.

---

# **18. `quit()`**

## **18.1 Signature**

```js
async quit(): Promise<void>
```

## **18.2 Behavior**

```txt
closed or destroyed
    └─► return

otherwise:
    main connection ready?
        ├─ yes ─► await sendCommand(['QUIT'])
        └─ no  ─► skip command

finally:
    await close({ timeoutMs: 1000 })
```

## **18.3 Return value**

`quit()` resolves with:

```js
undefined
```

It does not return Redis’s `QUIT` reply.

## **18.4 Redis request/reply separation**

| Layer                  | Behavior                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `QUIT` only when the main connection is currently ready                                             |
| Redis normally replies | ⚠️ **External Redis behavior:** Redis ordinarily sends an acknowledgement and closes the connection |
| RawNode Redis exposes  | No Redis reply; the method resolves after the subsequent client close                               |

## **18.5 Failure behavior**

A failure from the `QUIT` command is wrapped as:

```txt
Class: RawNodeRedisError
Code: REDIS_QUIT_FAILED
Message: Original error message, or "Redis QUIT failed."
Cause: Original command error
```

The `finally` block still runs:

```js
close({ timeoutMs: 1000 })
```

## **18.6 `quit()` close mode**

`quit()` supplies only:

```js
{ timeoutMs: 1000 }
```

It does not supply `drain`.

The configured graceful-shutdown mode still determines whether the subsequent close attempts a drain:

| Profile      | `quit()` follow-up close |
| ------------ | ------------------------ |
| `compat`     | Non-graceful by default  |
| `enterprise` | Graceful by default      |

## **18.7 Not-ready behavior**

When the main connection is not ready but the client is not closed:

* No `QUIT` command is sent.
* The method proceeds directly to `close()`.

---

# **19. `quit()` Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['PING']);
} finally {
  try {
    await redis.quit();
  } catch (error) {
    console.error('Redis QUIT failed:', {
      code: error.code,
      message: error.message,
    });
  }
}
```

### **Limitations**

* The method exposes no Redis acknowledgement.
* Redis controls the server-side `QUIT` behavior.
* A `QUIT` failure does not prevent local cleanup from being attempted.

---

# **20. `disconnect()`**

## **20.1 Signature**

```js
disconnect(): void
```

The method is synchronous.

It initiates delegated hard cleanup but does not await every resource.

## **20.2 Exact cleanup order**

```txt
1. _closed = true
2. status = "closed"
3. reject committed pending tickets
4. start every role-pool close without awaiting
5. clear role-pool map
6. close and clear tracking cache
7. close Function manager
8. disconnect publisher and clear reference
9. disconnect Pub/Sub manager
10. disconnect main RedisConnection
11. destroy JSON stringify pool and clear reference
12. record client:disconnect
13. emit close { hard: true }
```

## **20.3 Pending-command rejection**

Committed tickets reject with:

```txt
Message: Redis client disconnected.
Code: REDIS_CLIENT_CLOSED
Fatal: true
Delivery: possibly_written
Ambiguous: true
```

Offline envelopes are subsequently rejected by the low-level connection with `not_written`.

## **20.4 Role pools are not awaited**

The method starts:

```js
void pool.close({ force: true }).catch(() => {});
```

and immediately removes each pool from the client’s map.

Pool cleanup can continue after `disconnect()` returns.

Because `ConnectionPool.close()` does not consume `force`, its ordinary resource destroyer is used.

## **20.5 Pub/Sub hard cleanup**

`PubSubManager.disconnect()`:

* Disconnects subscriber connections.
* Marks local handles closed.
* Resolves pending readiness Promises.
* Clears records and handlers.
* Drops handler backlog.
* Destroys the Pub/Sub JSON parse pool.

The hard path does not run each handle through the normal `_removeHandle()` flow, so normal handle `close` events are not emitted for every handle.

## **20.6 JSON stringify hard cleanup**

The stringify pool’s `destroy()`:

* Rejects queued jobs.
* Rejects tracked in-flight jobs.
* Initiates worker termination.
* Does not wait for each worker termination Promise.

## **20.7 Main transport**

`RedisConnection.disconnect()`:

* Destroys the socket.
* Rejects offline envelopes as `not_written`.
* Clears the online batch.
* Resets the parser.
* Sets the connection status to `closed`.

It does not perform a TCP half-close or send Redis `QUIT`.

## **20.8 No Stream stop**

`disconnect()` does not call:

```js
streams.stopAll()
```

This is its most significant long-lived-resource limitation.

---

# **21. Hard Disconnect Example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

let consumer;

try {
  await redis.connectAsync();

  consumer = await redis.streams.process(
    {
      stream: 'jobs:{worker-1}',
      group: 'workers',
      consumer: 'worker-1',
      blockMs: 1_000,
    },
    async () => {
      // Process one message.
    },
  );

  // Application work...
} finally {
  // Hard client disconnect does not stop Stream controllers.
  await consumer?.stop({
    drain: false,
    timeoutMs: 1_000,
  }).catch(() => {});

  redis.disconnect();
}
```

`disconnect()` returns immediately. No additional `await` is available on the method itself.

---

# **22. `destroy()`**

## **22.1 Signature**

```js
destroy(): void
```

## **22.2 Behavior**

On the first call:

```txt
_destroyed = true
destroys metric increments
disconnect()
```

A later call returns immediately because:

```js
if (this._destroyed) return;
```

## **22.3 Idempotence**

`destroy()` itself is idempotent with respect to:

* The `_destroyed` flag.
* The `destroys` counter.
* Repeating its own hard-disconnect call.

`disconnect()` does not have the same guard and can be invoked repeatedly, producing repeated close records/events.

## **22.4 No destroy event**

The client does not emit an event named:

```txt
destroy
```

It emits the hard close event generated by `disconnect()`:

```js
{
  status: 'closed',
  hard: true,
}
```

## **22.5 Destroy is not a permanent executable terminal state**

`connect()` explicitly resets:

```txt
_destroyed = false
```

and can reopen the main connection.

However, it does not reconstruct all previously destroyed or closed resources.

Treat `destroy()` as terminal for application ownership and discard the instance afterward.

---

# **23. Cleanup Matrix**

| Resource or state                | `drain()`       | Graceful `close()`                                                           | Non-graceful `close()`                 | `disconnect()` / `destroy()`            |
| -------------------------------- | --------------- | ---------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------- |
| Main online write batch          | Waits           | Waits before close                                                           | Does not wait                          | Cleared immediately                     |
| Main committed pending tickets   | Waits           | Waits; rejects if drain fails                                                | Rejects immediately                    | Rejects immediately                     |
| Main offline queue               | Does not wait   | Rejected during connection close                                             | Rejected during connection close       | Rejected immediately by connection      |
| Tombstone timer                  | Not necessarily | Cleared when pending is bulk-rejected; naturally absent after complete drain | Cleared                                | Cleared                                 |
| Stream consumers                 | Unchanged       | `stopAll()` awaited best effort                                              | `stopAll()` still awaited best effort  | **Not stopped**                         |
| Pub/Sub handles                  | Unchanged       | Normal local removal, then connection close                                  | Same                                   | Marked closed through hard cleanup      |
| Pub/Sub subscriber connections   | Unchanged       | Closed concurrently                                                          | Closed concurrently                    | Disconnected synchronously              |
| Pub/Sub JSON parse workers       | Unchanged       | Destroyed by manager cleanup                                                 | Destroyed by manager cleanup           | Destroyed                               |
| Role pools                       | Unchanged       | Closed and awaited with `allSettled()`                                       | Closed and awaited with `allSettled()` | Close started, not awaited              |
| Active pool leases               | Unchanged       | Pool destroys active resources                                               | Pool destroys active resources         | Pool close destroys them asynchronously |
| Tracking cache                   | Unchanged       | Listener removed; entries cleared                                            | Same                                   | Same                                    |
| Function manager                 | Unchanged       | Closed; loaded/in-flight state cleared                                       | Same                                   | Same                                    |
| Script manager                   | Unchanged       | **Not closed**                                                               | **Not closed**                         | **Not closed**                          |
| JSON stringify pool              | Unchanged       | Graceful close with fallback destroy                                         | Same                                   | Immediate destroy                       |
| Dedicated publisher              | Unchanged       | Closed; optionally drains local writes                                       | Closed without publisher drain         | Disconnected                            |
| Main connection                  | Left open       | Closed after all preceding stages                                            | Closed after all preceding stages      | Disconnected immediately                |
| Primitive lock leases            | Unchanged       | **Not released automatically**                                               | **Not released automatically**         | **Not released automatically**          |
| EnterpriseStreams facade         | Unchanged       | No direct cleanup; relies on Stream consumers                                | Same                                   | No direct cleanup                       |
| Observability and health objects | Unchanged       | No close operation                                                           | No close operation                     | No close operation                      |

---

# **24. Resources Not Closed by the Client**

## **24.1 Script manager**

`RawNodeRedis.close()` and `disconnect()` do not call:

```js
scripts.close()
```

The local Lua script registry remains open and retains its source definitions.

Redis operations attempted through it still fail because the client transport is closed.

## **24.2 Fenced lock leases**

An acquired `FencedLockLease` is caller-owned.

Client shutdown does not:

* Call `release()`.
* Clear its renewal timer directly.
* Delete the Redis lock key.
* Stop an auto-renew interval until that interval later fails or the caller releases the lease.

Auto-renew intervals are unreferenced, but explicit release remains required.

## **24.3 Manual duplicate clients**

Clients returned by:

```js
duplicate()
publisherClient()
subscriberClient()
```

are caller-owned unless a `ConnectionPool` created them.

Closing the parent does not close manually created duplicates.

## **24.4 External application work**

Shutdown does not cancel:

* Handler code outside managed Stream consumers.
* Application timers.
* HTTP requests.
* File operations.
* Custom Promises retained by the application.

---

# **25. Event and Observability Behavior**

## **25.1 Relevant client events**

| Event                  | Payload                       | Origin                                | When it fires                             | Listener-error behavior                      |
| ---------------------- | ----------------------------- | ------------------------------------- | ----------------------------------------- | -------------------------------------------- |
| `pending:empty`        | `{ pending: 0 }`              | Reply shift or bulk pending rejection | Pending FIFO reaches or is forced to zero | `_emitSafe()` suppresses listener exceptions |
| `disconnect`           | `{ hadError, status, error }` | Main connection integration           | Main connection emits `disconnect`        | `_emitSafe()`                                |
| `publisher:disconnect` | `{ hadError }`                | Publisher integration                 | Publisher connection disconnects          | `_emitSafe()`                                |
| `end`                  | `undefined`                   | Main connection                       | Socket readable side ends                 | `_emitSafe()`                                |
| `close`                | `{ status, graceful }`        | Completed `close()`                   | Final high-level close                    | `_emitSafe()`                                |
| `close`                | `{ status, hard: true }`      | `disconnect()` / `destroy()`          | Hard local cleanup initiated              | `_emitSafe()`                                |

## **25.2 Manual connection close can emit `disconnect`**

When an active main socket is closed through `RedisConnection.close()`, its socket-close handler emits a low-level `disconnect`.

The high-level client forwards that event before it emits its final high-level `close`.

A normal close can therefore produce:

```txt
disconnect
close
```

The exact socket event sequence still depends on the active transport state.

## **25.3 Repeated `pending:empty`**

Bulk pending rejection emits `pending:empty` even when the queue was already empty.

Additional disconnect processing during connection shutdown can emit it again.

Treat this event as a condition notification, not a one-shot shutdown event.

## **25.4 Flight-recorder records**

| Record               | When written                             |
| -------------------- | ---------------------------------------- |
| `close:drain-failed` | Graceful drain rejects                   |
| `client:close`       | High-level `close()` reaches final state |
| `client:disconnect`  | Hard `disconnect()` runs                 |

`destroy()` uses the `client:disconnect` record through its call to `disconnect()`.

There is no separate:

```txt
client:destroy
```

record.

---

# **26. Shutdown Error Inventory**

| Error / Code                    | Origin                                | Trigger                                                                | Delivery                                                   |
| ------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| `REDIS_DRAIN_DISCONNECT`        | High-level or connection drain        | Disconnect while a drain stage is waiting                              | Drain Promise rejection, subject to pending-event ordering |
| `REDIS_DRAIN_ABORTED`           | High-level pending phase              | Drain signal aborts while pending replies remain                       | Drain Promise rejection                                    |
| `REDIS_COMMAND_ABORTED`         | Low-level connection drain            | Signal aborts while waiting for write-batch drain                      | Drain Promise rejection                                    |
| `REDIS_DRAIN_TIMEOUT`           | High-level or connection drain        | Relevant drain timer expires                                           | Drain Promise rejection                                    |
| `REDIS_CLIENT_CLOSED`           | High-level close                      | Non-graceful close or graceful-drain failure rejects committed tickets | Command Promise rejection                                  |
| `REDIS_CLIENT_CLOSED`           | High-level disconnect                 | Hard disconnect rejects committed tickets                              | Command Promise rejection                                  |
| `REDIS_CONNECTION_CLOSED`       | Low-level connection close/disconnect | Offline or uncommitted work cannot be written                          | Command Promise rejection                                  |
| `REDIS_QUIT_FAILED`             | `quit()`                              | `QUIT` command rejects                                                 | `quit()` Promise rejection after cleanup attempt           |
| `REDIS_POOL_CLOSED`             | Role pool                             | Pool close rejects queued borrowers                                    | Acquisition Promise rejection                              |
| `JSON_STRINGIFY_POOL_CLOSED`    | JSON stringify pool                   | Graceful pool close times out                                          | Outstanding stringify jobs reject                          |
| `JSON_STRINGIFY_POOL_DESTROYED` | JSON stringify pool                   | Hard pool destruction                                                  | Outstanding stringify jobs reject                          |
| `JSON_POOL_DESTROYED`           | Pub/Sub JSON parse pool               | Pub/Sub cleanup destroys the pool                                      | Outstanding parse jobs reject                              |

## **26.1 Drain errors do not make `close()` fail by themselves**

A main drain rejection is caught inside `close()`.

It causes:

* Diagnostic recording.
* Ambiguous rejection of committed tickets.
* Continued resource cleanup.

The original drain error is attached as the cause of the bulk `REDIS_CLIENT_CLOSED` error.

## **26.2 Redis server messages**

The exact Redis `QUIT` error or acknowledgement is ⚠️ **external Redis behavior** and can vary by Redis version, configuration, and connection state.

---

# **27. Request/Reply Separation**

## **27.1 `drain()`**

| Layer                  | Behavior                                                                          |
| ---------------------- | --------------------------------------------------------------------------------- |
| RawNode Redis sends    | No new Redis command                                                              |
| Redis normally replies | Existing committed commands may continue returning replies                        |
| RawNode Redis exposes  | `true` when local write and pending structures become empty, or a drain rejection |

## **27.2 `close()`**

| Layer                  | Behavior                                                                          |
| ---------------------- | --------------------------------------------------------------------------------- |
| RawNode Redis sends    | No `QUIT`; may attempt Pub/Sub unsubscribe writes during manager cleanup          |
| Redis normally replies | Existing commands and optional unsubscribe acknowledgements are external behavior |
| RawNode Redis exposes  | `Promise<void>`; pending command Promises settle independently                    |

## **27.3 `quit()`**

| Layer                  | Behavior                                                               |
| ---------------------- | ---------------------------------------------------------------------- |
| RawNode Redis sends    | `QUIT` when the main connection is ready                               |
| Redis normally replies | ⚠️ Usually an acknowledgement followed by server-side connection close |
| RawNode Redis exposes  | No command reply; resolves after local close                           |

## **27.4 `disconnect()` and `destroy()`**

| Layer                  | Behavior                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| RawNode Redis sends    | No shutdown command                                                          |
| Redis normally replies | No reply is awaited                                                          |
| RawNode Redis exposes  | Immediate `undefined`; command and worker Promises can reject asynchronously |

---

# **28. Cleanup Performance and Resource Characteristics**

## **28.1 Pending rejection**

Rejecting all committed tickets is O(N) in the pending FIFO length.

Every ticket receives transport settlement and has its timers and signal listener cleaned.

## **28.2 Role-pool cleanup**

Role pools close concurrently with one another.

Within each pool, resource destruction uses a default concurrency of eight.

The pool closes both idle and active resources.

## **28.3 Pub/Sub cleanup**

Subscriber connections are closed concurrently.

Local handle removal is processed sequentially before connection close.

A large number of handles therefore increases the synchronous/asynchronous work before subscriber sockets are released.

## **28.4 Stream cleanup**

All Stream consumers are stopped concurrently.

Each controller can wait for:

* In-flight handlers.
* The current read loop.
* Its own timeout races.

## **28.5 Worker cleanup**

Graceful JSON stringify close waits for queued and in-flight jobs until its timeout.

Hard JSON pool destruction rejects tracked jobs immediately and initiates worker termination.

Neither JSON worker pool awaits every individual `Worker.terminate()` Promise.

## **28.6 Shutdown timers**

Timers used by drain are unreferenced.

The JSON stringify pool’s close timer follows its pool-level `unrefTimers` option. The current client does not forward an unref setting to that pool, so the pool default is used.

## **28.7 No single shutdown-time guarantee**

Because cleanup is staged and several subsystems use separate timeout windows, no source-established maximum overall close duration follows from one `timeoutMs` value.

> No benchmark result is established by this module. Measure shutdown latency, pending-command volume, worker termination, socket pressure, and event-loop delay in the deployment environment.

---

# **29. Production Shutdown Pattern**

A source-aligned application shutdown sequence is:

```txt
stop accepting new work
        │
        ▼
stop application producers
        │
        ▼
release caller-owned leases and locks
        │
        ▼
stop explicitly owned Stream controllers when needed
        │
        ▼
await one shared client.close() Promise
        │
        ▼
terminate the process
```

Example:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

let shutdownPromise = null;

async function shutdown() {
  if (!shutdownPromise) {
    shutdownPromise = redis.close({
      drain: true,
      timeoutMs: 15_000,
    });
  }

  await shutdownPromise;
}

process.once('SIGTERM', () => {
  void shutdown().catch((error) => {
    console.error('Redis shutdown error:', error);
  });
});

process.once('SIGINT', () => {
  void shutdown().catch((error) => {
    console.error('Redis shutdown error:', error);
  });
});
```

The signal callbacks initiate shutdown but do not make the process wait automatically. The surrounding application must keep ownership of its complete termination sequence.

---

# **30. Confirmed Limitations and Edge Cases**

## **30.1 Graceful drain ignores offline-queued commands**

An empty pending FIFO does not mean the offline queue is empty.

## **30.2 `close({ timeoutMs: 0 })` cannot disable timeouts**

Zero falls through to the configured/default timeout.

## **30.3 The close timeout is not a total deadline**

Several sequential stages can each consume a timeout window.

## **30.4 Non-graceful close still waits for Stream stopping first**

`streams.stopAll()` runs before the graceful/non-graceful branch.

## **30.5 Hard disconnect does not stop Stream consumers**

Active loops can continue retrying and can keep the process alive.

## **30.6 `close()` has no shared in-progress Promise**

A later caller can resolve before the active shutdown completes.

## **30.7 The close guard is set after Stream stopping begins**

Overlapping calls started during that initial stage can both enter shutdown work.

## **30.8 A drain can resolve during disconnect**

`pending:empty` is emitted before the client-level `disconnect` event in current disconnect processing.

## **30.9 A pre-aborted drain signal is not always detected**

Immediate empty-state paths can return successfully without checking it.

## **30.10 `close()` abort does not abort cleanup**

The signal controls the drain attempt only.

## **30.11 Pub/Sub unsubscription acknowledgements are not awaited**

Subscriber connections are closed with their drain option disabled.

## **30.12 Role-pool `force` is currently ignored**

Both graceful and hard pool closes use the ordinary destroyer.

## **30.13 Hard role-pool cleanup continues after return**

`disconnect()` clears the client’s pool map before those close Promises settle.

## **30.14 JSON worker termination is initiated, not individually awaited**

This applies to both stringify and Pub/Sub parse worker pools.

## **30.15 Tracking-cache close does not cancel loaders**

An already running loader can complete after cleanup.

## **30.16 Function-manager close does not cancel Redis commands**

It clears only manager-side tracking.

## **30.17 ScriptManager is not closed**

Its local definitions remain after client shutdown.

## **30.18 Lock leases are not released automatically**

Callers retain release and fencing responsibilities.

## **30.19 `quit()` exposes no Redis reply**

It resolves with `undefined`.

## **30.20 `quit()` skips `QUIT` when not ready**

It still closes the client.

## **30.21 `disconnect()` is not event-idempotent**

Repeated calls can emit repeated hard `close` events and diagnostic records.

## **30.22 `destroy()` has no dedicated event**

It emits the hard close event through `disconnect()`.

## **30.23 `destroy()` is not irreversible in executable state**

`connect()` resets the destroyed flag, but does not reconstruct every removed subsystem.

## **30.24 Reusing a closed client produces a partial lifecycle**

A fresh client is required for restored publisher, Pub/Sub, and Function-manager behavior.

## **30.25 Unexpected cleanup errors can leave partial state**

Most expected failures are handled, but an uncaught delegated exception can reject `close()` before `_closed` becomes true.

---

# **31. Chapter Summary**

The shutdown APIs serve different purposes:

```txt
drain()
    └─► wait for local main writes and committed replies
         keep the client open

close()
    └─► stop Streams
         optionally drain
         close Pub/Sub
         close role pools
         clear tracking
         close Functions and workers
         close publisher
         close main connection

quit()
    └─► send QUIT when ready
         always follow with close()

disconnect()
    └─► reject pending work
         initiate hard cleanup
         do not wait for role pools
         do not stop Stream consumers

destroy()
    └─► mark destroyed
         increment destroy metric
         run disconnect()
```

The most important operational rules are:

```txt
close() does not send QUIT.

drain() does not wait for offline commands.

Graceful close waits for committed replies, not future connection recovery.

Drain failure does not stop close; pending commands become ambiguous rejections.

close() always tries to stop Stream consumers first.

disconnect() and destroy() do not stop Stream consumers.

Hard role-pool and worker cleanup can continue after the method returns.

The close timeout is reused per stage, not enforced as one total deadline.

Caller-owned duplicate clients and lock leases require caller cleanup.

A terminated client should be replaced rather than reused for a complete new lifecycle.
```

Reply: “Begin Chapter 15” to continue.
