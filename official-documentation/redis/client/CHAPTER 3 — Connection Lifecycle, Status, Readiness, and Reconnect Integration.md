# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 3 — Connection Lifecycle, Status, Readiness, and Reconnect Integration**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/utils/scripts.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Lifecycle Overview**

`RawNodeRedis` owns a high-level lifecycle summary around the main `RedisConnection`. It can start the main connection automatically or explicitly, wait asynchronously for readiness, expose readiness predicates, respond to connection loss, coordinate automatic reconnect events, reject commands whose replies can no longer be correlated safely, invalidate connection-dependent script and Function state, and independently supervise an optional publisher connection.

The most important lifecycle distinction is:

> `RawNodeRedis.status` is a client-maintained summary. `RawNodeRedis.connection.status` is the detailed transport state.

They are related, but they are not guaranteed to contain the same value at the same time.

---

# **2. What Lifecycle Problem Does `client.js` Solve?**

Opening a Redis socket is not equivalent to having a usable Redis client.

A connection may still need to complete:

* TCP or TLS establishment.
* RESP3 `HELLO`, when configured.
* Authentication.
* Client naming.
* Database selection.
* Client metadata configuration.
* Read-only configuration.
* Client-tracking configuration.
* Custom bootstrap commands.
* Optional publisher reply suppression.

The client must also distinguish:

```txt
socket connected
        │
        ▼
bootstrap in progress
        │
        ▼
application commands may be written safely
        │
        ▼
client is ready
```

When the connection is lost, it must additionally separate:

```txt
commands already committed to the old socket
        │
        └─► reject as potentially written

commands still retained in the offline queue
        │
        └─► may wait for the next connection

new connection
        │
        └─► bootstrap again before readiness
```

`RawNodeRedis` provides the application-facing summary and events for this lifecycle while delegating socket creation, bootstrap, reconnect scheduling, transport queues, and parser reset to `RedisConnection`.

---

# **3. Two Lifecycle Layers**

## **3.1 Client-level state**

The public `status` property belongs to `RawNodeRedis`.

It is assigned these values by current executable code:

| Client status  | Assignment point                     | Meaning                                         |
| -------------- | ------------------------------------ | ----------------------------------------------- |
| `wait`         | Constructor                          | Initial client summary                          |
| `connecting`   | `connect()`                          | Explicit connection start was requested         |
| `ready`        | Main connection emits `ready`        | Main connection completed bootstrap             |
| `reconnecting` | Main connection emits `reconnecting` | A reconnect delay has been scheduled            |
| `ended`        | Main connection emits `end`          | The socket’s readable side ended                |
| `disconnected` | Main connection emits `disconnect`   | The active connection was lost or restarted     |
| `closing`      | `close()`                            | Awaited shutdown is in progress                 |
| `closed`       | `close()` or `disconnect()`          | Client shutdown path reached its closed summary |

There is no client status string named `destroyed`. Destruction is represented by the internal `_destroyed` flag.

## **3.2 Connection-level state**

The main `RedisConnection` has a more detailed status model:

| Connection status | Meaning in the current connection implementation                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `wait`            | Initial state or intermediate state before a new connection attempt                                     |
| `resolving`       | Defined and included in `isConnecting()`, but not assigned by the current connection code               |
| `connecting`      | A non-TLS socket is being opened                                                                        |
| `tls_connecting`  | A TLS socket is being opened                                                                            |
| `bootstrapping`   | A bootstrap command such as RESP3 `HELLO` is active                                                     |
| `authenticating`  | An `AUTH` bootstrap command is active                                                                   |
| `selecting`       | A `SELECT` bootstrap command is active                                                                  |
| `configuring`     | Client naming, metadata, tracking, read-only, or custom bootstrap configuration is active               |
| `ready`           | Bootstrap is complete and application writes are enabled                                                |
| `reconnecting`    | A reconnect timer is waiting to open another socket                                                     |
| `closing`         | Graceful transport closure is in progress                                                               |
| `closed`          | Transport has been closed                                                                               |
| `ended`           | Defined and recognized by `RedisConnection.isClosed()`, but not assigned by the current connection code |

The socket’s `end` event does not set `connection.status` to `ended`. It emits an `end` event, which causes the higher-level client to assign its own `status = 'ended'`.

## **3.3 Why the distinction matters**

The following combinations are possible:

| Situation                                     | `client.status` | `connection.status`                      |        `isReady()` | `isConnecting()` | `isClosed()` |
| --------------------------------------------- | --------------- | ---------------------------------------- | -----------------: | ---------------: | -----------: |
| Manually managed client, before connect       | `wait`          | `wait`                                   |            `false` |          `false` |      `false` |
| Constructor-triggered auto-connect            | `wait`          | `connecting` or another connecting phase |            `false` |           `true` |      `false` |
| Explicit `connect()`                          | `connecting`    | Connecting/bootstrap phase               |            `false` |           `true` |      `false` |
| Fully ready                                   | `ready`         | `ready`                                  |             `true` |          `false` |      `false` |
| Reconnect delay                               | `reconnecting`  | `reconnecting`                           |            `false` |           `true` |      `false` |
| Unexpected loss with reconnect disabled       | `disconnected`  | `closed`                                 |            `false` |          `false` |       `true` |
| Socket emitted `end`, before close processing | `ended`         | Potentially still `ready`                | Potentially `true` |  Usually `false` |      `false` |
| `connect()` called while already ready        | `connecting`    | `ready`                                  |             `true` |          `false` |      `false` |
| Client shutdown complete                      | `closed`        | `closed`                                 |            `false` |          `false` |       `true` |

> **Guidance**
>
> Use `isReady()`, `isConnecting()`, and `isClosed()` for operational decisions. Treat the visible `status` string as a summary rather than a complete transport-state machine.

---

# **4. Lifecycle Configuration**

The following options directly affect connection startup and reconnect behavior.

| Option                 |                           Effective default | Consumer                              | Lifecycle effect                                                                         |
| ---------------------- | ------------------------------------------: | ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `autoConnect`          |                                      `true` | `RawNodeRedis`                        | Starts the main and optional publisher connections during construction                   |
| `lazyConnect`          |                                     `false` | `RawNodeRedis`                        | When `true`, suppresses constructor-triggered connection                                 |
| `connectTimeout`       |              `10000ms` in `RedisConnection` | Client wait and transport             | Controls transport connection timeout; also supplies the client `connectAsync()` default |
| `autoReconnect`        |                                      `true` | `RedisConnection`                     | Schedules another connection attempt after an unexpected socket close                    |
| `retryStrategy`        |      `times => Math.min(times * 100, 3000)` | `RedisConnection`                     | Calculates the reconnect delay                                                           |
| `reconnectJitter`      |                                      `true` | `RedisConnection`                     | Applies randomized reconnect delay variation                                             |
| `reconnectJitterRatio` |                                      `0.15` | `RedisConnection`                     | Uses approximately ±15% delay variation                                                  |
| `maxReconnectAttempts` |                                  `Infinity` | `RedisConnection`                     | Limits reconnect scheduling attempts                                                     |
| `socketTimeout`        |                                         `0` | `RedisConnection`                     | Socket inactivity timeout; `0` disables it                                               |
| `idleTimeout`          |                                         `0` | `RedisConnection`                     | Used as the socket timeout when `socketTimeout` is falsy                                 |
| `unrefTimers`          | `false` in `compat`; `true` in `enterprise` | `RedisConnection` and command tickets | Controls whether connection and reconnect timers keep the process active                 |
| `failFastWhenOffline`  |                                     `false` | `RedisConnection`                     | Rejects new transport envelopes instead of retaining them while not ready                |
| `maxOfflineQueue`      |                                      `1000` | `RedisConnection`                     | Maximum offline envelope count                                                           |
| `maxOfflineQueueBytes` |                                  `67108864` | `RedisConnection`                     | Maximum offline encoded bytes                                                            |
| `offlineQueueStrategy` |                                     `error` | `RedisConnection`                     | Controls overflow behavior for the offline queue                                         |

## **4.1 Exact boolean handling**

The option normalizer applies:

```js
options.autoConnect = options.autoConnect !== false;
options.lazyConnect = options.lazyConnect === true;
```

Consequently:

* Only the boolean `false` disables `autoConnect`.
* Only the boolean `true` enables `lazyConnect`.
* String values such as `"false"` are not equivalent to the boolean `false`.

## **4.2 Auto-connect matrix**

| `autoConnect` | `lazyConnect` | Main starts during construction? | Publisher starts during construction? |
| ------------: | ------------: | -------------------------------: | ------------------------------------: |
|        `true` |       `false` |                              Yes |                  Yes, when configured |
|       `false` |       `false` |                               No |                                    No |
|        `true` |        `true` |                               No |                                    No |
|       `false` |        `true` |                               No |                                    No |

There is no separate nested publisher auto-connect option in `client.js`. The publisher follows the top-level `autoConnect` and `lazyConnect` decision.

---

# **5. Construction and Automatic Connection**

The constructor creates the main connection in the `wait` state and later calls `_init()`.

`_init()`:

1. Installs main connection listeners.
2. Installs optional publisher listeners.
3. Starts the publisher when automatic connection is enabled.
4. Installs main disconnect and response handlers.
5. Starts the main connection when automatic connection is enabled.

## **5.1 Publisher starts before the main connection**

When both connections are enabled for automatic startup, the publisher’s `connect()` call occurs before the main connection’s `connect()` call.

The two connection attempts remain independent.

## **5.2 Auto-connect does not assign client status `connecting`**

Automatic startup calls:

```js
this.connection.connect();
```

directly from `_init()`.

It does not call the public client method:

```js
this.connect();
```

Therefore, during constructor-triggered connection:

```txt
client.status     = "wait"
connection.status = "connecting" / "tls_connecting" / bootstrap phase
isConnecting()    = true
```

The client summary changes to `ready` only when the main connection emits `ready`.

## **5.3 Listener-first construction**

Use manual/lazy construction when application listeners must be registered before network activity begins:

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('ready', ({ status }) => {
  console.log('Redis client:', status);
});

redis.on('error', (error) => {
  console.error('Redis connection error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync();
} finally {
  await redis.close({ drain: true });
}
```

---

# **6. Main Connection State Flow**

```txt
new RawNodeRedis()
        │
        ▼
client.status = "wait"
connection.status = "wait"
        │
        ├─ automatic startup
        │      client.status remains "wait"
        │
        └─ explicit connect()
               client.status = "connecting"
                         │
                         ▼
            connection.connect()
                         │
          ┌──────────────┴──────────────┐
          │                             │
          ▼                             ▼
   "connecting"                 "tls_connecting"
          │                             │
          └──────────────┬──────────────┘
                         ▼
                transport connected
                         │
                         ▼
               optional bootstrap
      ┌──────────────────┼────────────────────┐
      │                  │                    │
      ▼                  ▼                    ▼
"bootstrapping"   "authenticating"      "selecting"
      │                  │                    │
      └──────────────────┴─────────┬──────────┘
                                  ▼
                           "configuring"
                                  │
                                  ▼
                     connection.status = "ready"
                                  │
                     connection emits "ready"
                                  │
                                  ▼
                       client.status = "ready"
                                  │
                                  ▼
                     offline queue is flushed
```

Not every bootstrap phase is entered. The sequence depends on normalized options.

---

# **7. What “Ready” Means**

The main connection sets itself to `ready` after:

1. The TCP or TLS transport has connected.
2. Its configured bootstrap commands have completed or been accepted as optional unsupported commands.
3. An optional `CLIENT REPLY OFF` write has been issued.
4. Write-only mode has removed the parser, when configured.
5. The connection has emitted its `ready` event.

The high-level client then:

```js
this.status = 'ready';
this._emitSafe('ready', { status: 'ready' });
```

## **7.1 What readiness confirms**

`isReady() === true` confirms that:

* The main `RedisConnection` currently has status `ready`.
* Its startup bootstrap path has reached `_finishBootstrap()`.
* The main connection is no longer in a connecting or bootstrap phase.

## **7.2 What readiness does not confirm**

It does not confirm that:

* The optional publisher is ready.
* Any Pub/Sub connection is ready.
* A role-pool client has been created.
* Redis Functions or Lua scripts are currently loaded on the connected server process.
* Every optional Redis feature is supported.
* The pending command queue is empty.
* Every health or capability flag has been verified against the server.
* A future socket loss will not occur.

## **7.3 Bootstrap request/reply separation**

| Layer                  | Behavior                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Depending on options: `HELLO 3`, `AUTH`, `CLIENT SETNAME`, `SELECT`, `CLIENT SETINFO`, `READONLY`, `CLIENT TRACKING ON`, and configured custom bootstrap commands |
| Redis normally replies | ⚠️ **External Redis behavior:** each command returns a command-specific success or error reply                                                                    |
| RawNode Redis exposes  | The high-level client exposes readiness or an error; bootstrap replies are not returned by `connectAsync()`                                                       |

The lower-level connection emits `bootstrap:command`, `bootstrap:reply`, and `bootstrap:warning`, but `RawNodeRedis` does not forward those as client-level events.

## **7.4 Optional bootstrap failures**

A bootstrap command marked optional can be ignored when:

* `bootstrap.ignoreUnsupported !== false`, and
* the error text matches the connection’s unsupported-command test.

The test currently recognizes messages containing patterns such as:

```txt
unknown command
unsupported
syntax error
wrong number of arguments
NOPERM
```

A non-optional bootstrap failure produces a `RedisConnectionError` with code:

```txt
REDIS_BOOTSTRAP_FAILED
```

The connection emits the error and destroys the current socket. Automatic reconnect can then begin.

---

# **8. Public Lifecycle API**

| Member                   | Kind   | Return                  | Main purpose                                            | Stability           |
| ------------------------ | ------ | ----------------------- | ------------------------------------------------------- | ------------------- |
| `ready`                  | Getter | `boolean`               | Alias for `isReady()`                                   | Public instance API |
| `isReady()`              | Method | `boolean`               | Check main connection readiness                         | Public instance API |
| `isConnecting()`         | Method | `boolean`               | Check detailed main connection startup/reconnect phases | Public instance API |
| `isClosed()`             | Method | `boolean`               | Check client flags or main connection closure           | Public instance API |
| `connect()`              | Method | `this`                  | Start existing main and publisher connections           | Public instance API |
| `connectAsync(options?)` | Method | `Promise<RawNodeRedis>` | Start and wait for main readiness                       | Public instance API |

---

# **9. `ready` Getter**

## **9.1 Signature**

```js
get ready(): boolean
```

The getter returns:

```js
this.isReady()
```

It is a boolean, not a readiness Promise.

```js
if (redis.ready) {
  console.log('The main Redis connection is ready.');
}
```

The property does not include publisher, Pub/Sub, pool, tracking-cache, or worker readiness.

---

# **10. `isReady()`**

## **10.1 Signature**

```js
isReady(): boolean
```

## **10.2 Behavior**

The method performs this exact comparison:

```js
this.connection?.status === 'ready'
```

It does not delegate to `connection.isReady()`, although the effective test currently matches that lower-level method.

## **10.3 Return conditions**

| Main connection state |  Return |
| --------------------- | ------: |
| `ready`               |  `true` |
| Any other state       | `false` |
| Missing connection    | `false` |

No Redis command is sent.

---

# **11. `isConnecting()`**

## **11.1 Signature**

```js
isConnecting(): boolean
```

The client delegates to:

```js
this.connection?.isConnecting?.()
```

## **11.2 Connection states counted as connecting**

The lower connection returns `true` for:

```txt
resolving
connecting
tls_connecting
bootstrapping
authenticating
selecting
configuring
reconnecting
```

This makes `isConnecting()` more reliable than checking whether `client.status === 'connecting'`.

For example, during constructor-triggered auto-connect:

```js
console.log(redis.status);         // may still be "wait"
console.log(redis.isConnecting()); // true
```

---

# **12. `isClosed()`**

## **12.1 Signature**

```js
isClosed(): boolean
```

The method returns true when any of these conditions holds:

```txt
client._closed === true
client._destroyed === true
main connection status === "closed"
```

## **12.2 Important distinction**

The high-level client does not delegate to `connection.isClosed()`.

The lower connection considers both `closed` and `ended` closed, while the client checks only the exact connection status `closed` plus its own flags.

The current connection code does not assign its own status to `ended`; the client instead assigns `client.status = 'ended'` when the socket emits `end`.

---

# **13. `connect()`**

## **13.1 Signature**

```js
connect(): this
```

## **13.2 Behavior**

`connect()`:

1. Clears the client’s closed flag.
2. Clears the destroyed flag.
3. Clears the closing flag.
4. Assigns `client.status = 'connecting'`.
5. Calls `connection.connect()`.
6. Starts the existing publisher when it is neither ready nor connecting.
7. Returns the same client instance.

```js
redis.connect() === redis; // true
```

## **13.3 Promise behavior**

`connect()` is synchronous and chainable.

It does not:

* Wait for TCP or TLS establishment.
* Wait for bootstrap.
* Return a Promise.
* Reject on a later connection failure.
* Wait for publisher readiness.

Use `connectAsync()` when the caller needs a readiness Promise.

## **13.4 Lower-level duplicate-call behavior**

`RedisConnection.connect()` returns without opening another socket when the connection is already:

* `ready`
* In any connecting state
* `closing`

This protects the transport from ordinary duplicate connection attempts.

> **Current client-status caveat**
>
> `RawNodeRedis.connect()` assigns `client.status = 'connecting'` before calling the lower-level method. If the main connection is already `ready`, the lower method returns immediately and does not emit another `ready` event. The result can be:
>
> ```txt
> client.status = "connecting"
> connection.status = "ready"
> isReady() = true
> isConnecting() = false
> ```
>
> `connectAsync()` avoids this particular mismatch because it returns immediately when the client is already ready.

## **13.5 Reopening a closed object**

`connect()` clears `_closed` and `_destroyed`, and the lower connection also clears its internal destroyed flag when it starts another socket.

However, shutdown paths can remove or close other client-owned resources, including:

* The publisher connection.
* Tracking cache.
* Role pools.
* Pub/Sub state.
* JSON worker pool.

`connect()` starts existing connection objects; it does not reconstruct every constructor-owned subsystem.

---

# **14. `connectAsync()`**

## **14.1 Signature**

```js
connectAsync({
  timeoutMs = this.options.connectTimeout || 10_000,
  signal,
} = {}): Promise<RawNodeRedis>
```

| Option      | Type                            |                 Default | Meaning                                 |        |                                      |
| ----------- | ------------------------------- | ----------------------: | --------------------------------------- | ------ | ------------------------------------ |
| `timeoutMs` | Number                          | `options.connectTimeout |                                         | 10000` | Maximum time for this readiness wait |
| `signal`    | `AbortSignal`-compatible object |             `undefined` | Rejects the readiness wait when aborted |        |                                      |

## **14.2 Resolution**

The Promise resolves with the same `RawNodeRedis` instance when the main client emits `ready`.

```js
const connected = await redis.connectAsync();

console.log(connected === redis); // true
```

If the client is already ready, the method returns:

```js
Promise.resolve(this)
```

without calling `connect()` again.

## **14.3 Already-ready precedence**

The readiness check occurs before the pre-aborted-signal check.

Therefore:

```txt
client already ready + signal already aborted
                │
                └─► resolves with the client
```

The already-ready fast path wins.

## **14.4 Abort behavior**

If the client is not ready and `signal.aborted` is already true, the method rejects with:

```txt
Class: RawNodeRedisError
Code: REDIS_CONNECT_ABORTED
Message: Redis connect aborted.
Delivery: not_admitted
```

If the signal aborts while waiting, it rejects with the same error.

> **Abort does not cancel the underlying connection**
>
> Aborting `connectAsync()` settles only the caller’s readiness Promise. It does not call `disconnect()`, destroy the socket, or disable reconnect. The connection attempt can continue and may later emit `ready`.

## **14.5 Timeout behavior**

When `timeoutMs > 0`, the method creates a timer and rejects with:

```txt
Class: RawNodeRedisError
Code: REDIS_CONNECT_TIMEOUT
Message: Redis connect timeout after <timeoutMs>ms.
Delivery: not_admitted
```

The client-level timer is unreferenced whenever the runtime supports `timer.unref()`.

This occurs regardless of the configured `unrefTimers` option.

> **Timeout does not cancel the underlying connection**
>
> The readiness Promise can time out while the socket, bootstrap, or reconnect process continues. A later `ready` event remains possible.

## **14.6 `connectTimeout: 0` nuance**

The default expression is:

```js
this.options.connectTimeout || 10_000
```

Because it uses `||`, a configured numeric value of `0` produces a client `connectAsync()` default of `10000ms`.

To disable the client-level readiness timer explicitly:

```js
await redis.connectAsync({
  timeoutMs: 0,
});
```

The lower `RedisConnection` separately supports `connectTimeout: 0` as a disabled transport-connect timer.

## **14.7 Two timeout layers**

| Timeout layer                       | Starts                         | Ends                                            | Covers bootstrap? |           Cancels connection? |
| ----------------------------------- | ------------------------------ | ----------------------------------------------- | ----------------: | ----------------------------: |
| `RawNodeRedis.connectAsync()` timer | When readiness wait is created | Client `ready`, client `error`, abort, or timer |               Yes |                            No |
| `RedisConnection` connect timer     | When socket is opened          | TCP `connect` or TLS `secureConnect`            |                No | Destroys socket when it fires |

The same option value can therefore influence two separate timeout mechanisms.

The transport timer is cleared as soon as TCP or TLS connects. The client readiness timer continues until bootstrap reaches `ready`.

## **14.8 Error behavior**

While waiting, `connectAsync()` subscribes to:

```txt
ready
error
AbortSignal abort
timeout
```

The first settling condition removes all listeners and clears the timer.

A connection or bootstrap error passed to the client’s `error` event rejects the Promise as-is.

Transport failures are normally `RedisConnectionError` or another wrapped public Redis error, rather than the module-local `RawNodeRedisError` used for the client’s own abort and timeout cases.

## **14.9 Disconnect behavior**

`connectAsync()` does not subscribe directly to:

```txt
disconnect
close
end
```

A disconnect that produces no client `error` event does not directly settle the readiness Promise. The Promise continues waiting for:

* A later `ready`.
* An `error`.
* Abort.
* Its timeout.

With `timeoutMs: 0`, such a wait can remain pending if none of those conditions occurs.

## **14.10 Automatic reconnect after rejection**

An error can reject `connectAsync()` while the lower connection continues with automatic reconnect.

This sequence is possible:

```txt
connectAsync()
      │
      ▼
socket error
      │
      ├─► connectAsync() rejects
      │
      ▼
connection schedules reconnect
      │
      ▼
later connection reaches ready
```

Applications that do not want the connection to continue after a rejected startup wait should close or disconnect the client explicitly.

---

# **15. Readiness Event Ordering**

The lower connection completes bootstrap in this order:

```js
this._setStatus('ready');
this.emit('ready');
this._flushOfflineQueue();
```

The high-level client emits its own `ready` event synchronously while processing the lower connection’s event.

Therefore:

```txt
connection becomes ready
        │
        ▼
client "ready" listeners run
        │
        ▼
previously offline-queued envelopes are flushed
```

> **Source-order implication**
>
> A command submitted synchronously inside a `ready` listener can be admitted to the online write batch before commands that were queued offline prior to readiness.

An `await connectAsync()` continuation runs as a Promise continuation after the current synchronous event stack, so the offline queue has normally been flushed before execution resumes after the `await`.

For ordering-sensitive startup code, prefer:

```js
await redis.connectAsync();
await redis.sendCommand(['PING']);
```

over submitting the command synchronously from a `ready` listener.

---

# **16. Lifecycle Events**

The following events are emitted by `RawNodeRedis` through its defensive `_emitSafe()` path.

## **16.1 Main connection events**

| Event          | Payload                                                                | Origin                         | When it fires                                    | Notes                                                     |
| -------------- | ---------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------ | --------------------------------------------------------- |
| `ready`        | `{ status: 'ready' }`                                                  | Main connection `ready`        | Main bootstrap completes                         | Main connection only                                      |
| `reconnecting` | `{ delay, attempt, error }`                                            | Main connection `reconnecting` | A reconnect delay is scheduled                   | Sets client status to `reconnecting`                      |
| `end`          | `undefined`                                                            | Main socket `end`              | Remote readable side ends                        | Sets client status to `ended`; close normally follows     |
| `error`        | Error object                                                           | Main connection error          | Connection or bootstrap reports an error         | Client emits it only when an `error` listener exists      |
| `disconnect`   | `{ hadError, status, error }`                                          | Main connection `disconnect`   | Socket is lost or connection is restarted        | Rejects all committed pending commands first              |
| `close`        | `{ status: 'closed', graceful }` or `{ status: 'closed', hard: true }` | Client shutdown methods        | High-level client shutdown path emits completion | Not a direct forwarding of the connection’s `close` event |

## **16.2 Publisher events**

| Event                    | Payload                         | When it fires                                                      | Main-client state impact |
| ------------------------ | ------------------------------- | ------------------------------------------------------------------ | ------------------------ |
| `publisher:ready`        | `{ writeOnly, replyOff, name }` | Publisher bootstrap completes                                      | None                     |
| `publisher:reconnecting` | `{ delay, attempt, error }`     | Publisher schedules reconnect                                      | None                     |
| `publisher:end`          | `undefined`                     | Publisher socket emits `end`                                       | None                     |
| `publisher:disconnect`   | `{ hadError }`                  | Publisher connection is lost                                       | None                     |
| `publisher:drain`        | `undefined`                     | Publisher exits socket backpressure                                | None                     |
| `publisher:error`        | Error object                    | Publisher connection reports an error and this event has listeners | None                     |

The publisher’s readiness and reconnect lifecycle do not change `client.status`.

## **16.3 Safe-listener behavior**

For these client-originated events, `_emitSafe()`:

1. Reads the event’s raw listeners.
2. Invokes each listener inside `try/catch`.
3. Suppresses exceptions thrown by listeners.
4. Optionally forwards `redis:<event>` to the configured dispatcher.
5. Suppresses synchronous and Promise-based dispatcher failures.

This differs from ordinary `EventEmitter.emit()` exception propagation.

For the main `error` event, the client first checks:

```js
this.listenerCount('error') > 0
```

If there is no client `error` listener:

* The failure is still recorded in client metrics and observability.
* The high-level client does not emit `error`.
* The connection’s own error does not become an unhandled client `EventEmitter` error through this path.

`connectAsync()` temporarily installs its own client `error` listener, allowing transport errors to reject its Promise.

## **16.4 Publisher error routing**

A publisher error is routed in this order:

```txt
publisher:error listener exists
        │
        └─► emit publisher:error

otherwise, general error listener exists
        │
        └─► emit error

otherwise
        │
        └─► record error without a client event
```

## **16.5 Publisher name payload nuance**

`publisher:ready.name` is populated from the explicitly configured nested:

```txt
publisher.name
```

If the actual publisher connection inherited the main client name instead, the event’s `name` field can still be `undefined`.

---

# **17. Connection Events Not Forwarded by `RawNodeRedis`**

The main `RedisConnection` emits additional events that `RawNodeRedis` does not promote to its own public event layer:

| Connection event    | Client forwarding      |
| ------------------- | ---------------------- |
| `connect`           | Not forwarded          |
| `state`             | Not forwarded          |
| `close`             | Not directly forwarded |
| `endpoint`          | Not forwarded          |
| `bootstrap:command` | Not forwarded          |
| `bootstrap:reply`   | Not forwarded          |
| `bootstrap:warning` | Not forwarded          |
| `queue:overflow`    | Not forwarded          |
| `backpressure`      | Not forwarded          |
| `batch:flushed`     | Not forwarded          |
| `batch:empty`       | Not forwarded          |

The `connection` property is runtime-visible, but it is a lower-level subsystem. Direct event contracts on it should be treated as visible but unstable from the perspective of `RawNodeRedis`.

---

# **18. Unexpected Disconnect Flow**

When the main socket closes unexpectedly, `RedisConnection`:

1. Clears its connect timer.
2. Captures the previous connection status.
3. Removes its active socket reference.
4. Creates a `RedisConnectionError`.
5. Marks the error as:

   * `delivery: 'possibly_written'`
   * `ambiguous: true`
6. Clears the active write batch.
7. Resets the parser.
8. Emits `disconnect`.
9. Either closes permanently or schedules reconnect.

The high-level client processes that `disconnect` event synchronously.

```txt
socket closes
     │
     ▼
RedisConnection clears online batch
     │
     ▼
RedisConnection resets parser
     │
     ▼
RedisConnection emits "disconnect"
     │
     ├─► client.status = "disconnected"
     ├─► disconnect metric increments
     ├─► script loaded-state is cleared
     ├─► Function loaded-state is invalidated
     ├─► committed pending tickets are rejected
     └─► client emits "disconnect"
     │
     ▼
autoReconnect enabled?
     │
     ├─ no ─► connection.status = "closed"
     │
     └─ yes
          │
          ▼
     calculate retry delay
          │
          ▼
 connection.status = "reconnecting"
          │
          ▼
 client.status = "reconnecting"
          │
          ▼
       reconnect timer
          │
          ▼
     open and bootstrap new socket
```

---

# **19. Pending Commands on Disconnect**

The client calls:

```js
this._rejectAllPending(err);
```

for every main-connection `disconnect` event.

This affects tickets already committed to the wire-reply FIFO.

## **19.1 Delivery classification**

When the disconnect error does not already contain delivery information, the client assigns:

```txt
delivery = possibly_written
ambiguous = true
```

The command might have been partly or fully written before the connection was lost.

## **19.2 No automatic replay of committed commands**

Committed pending commands are rejected. `RawNodeRedis` does not replay them automatically after reconnect.

This avoids silently repeating commands that Redis may already have executed.

## **19.3 Offline commands are different**

Commands accepted while the connection is not ready can remain in `RedisConnection.offlineQueue`.

They have not yet entered the high-level pending wire-reply FIFO.

During automatic reconnect:

* Existing offline envelopes remain queued.
* New commands can be queued offline when `failFastWhenOffline` is false.
* They are flushed after the next successful bootstrap.
* They are rejected as not written when reconnect is abandoned and the connection closes.

This preserves the distinction between:

```txt
committed to old socket
        └─► reject as ambiguous

never committed
        └─► may wait for next ready connection
```

---

# **20. Script and Function State After Disconnect**

On every main disconnect, the client calls:

```js
this.scripts?.markUnloaded?.();
this.functions?.invalidate?.();
```

## **20.1 Script manager**

Calling `markUnloaded()` without a script name marks all registered script definitions as not loaded in their tracked scopes.

This is local client state. It does not send a Redis command during disconnect handling.

## **20.2 Function manager**

Calling `invalidate()` without a library name clears the Function manager’s local loaded-state map and increments its invalidation metric.

It does not send `FUNCTION FLUSH`, reload a library, or otherwise mutate Redis during disconnect handling.

## **20.3 Reason for invalidation**

A reconnect can reach a different Redis process or a process whose script/Function state differs from the previous connection.

The client therefore stops treating previous local loaded-state records as current.

---

# **21. Reconnect Scheduling**

## **21.1 Default delay**

The connection’s default strategy is:

```js
(times) => Math.min(times * 100, 3_000)
```

Before jitter, the sequence begins:

```txt
attempt 1: 100ms
attempt 2: 200ms
attempt 3: 300ms
...
attempt 30+: 3000ms
```

## **21.2 Strategy signature**

A custom strategy is invoked as:

```js
retryStrategy(attempt, error, connection)
```

| Argument     | Meaning                                   |
| ------------ | ----------------------------------------- |
| `attempt`    | One-based reconnect scheduling attempt    |
| `error`      | Error associated with the connection loss |
| `connection` | The current `RedisConnection` instance    |

## **21.3 Stopping reconnect**

Reconnect stops when:

* `autoReconnect` is false.
* The close was manual.
* The connection was destroyed.
* The next attempt exceeds `maxReconnectAttempts`.
* `retryStrategy()` returns `null` or `undefined`.

When attempts are exhausted, the connection emits:

```txt
Class: RedisConnectionError
Code: REDIS_RECONNECT_EXHAUSTED
Message: Redis reconnect attempts were exhausted.
```

When `retryStrategy()` returns `null`, the connection closes and rejects its offline queue without constructing that exhaustion error.

## **21.4 Jitter**

When enabled, reconnect delay is varied around the raw delay by the configured ratio.

With the default ratio of `0.15`, the effective delay is approximately:

```txt
raw delay ± 15%
```

The final value is non-negative and rounded down to an integer.

## **21.5 Timer referencing**

The reconnect timer is unreferenced only when:

```js
connection.options.unrefTimers === true
```

The normalized default is:

```txt
compat profile: false
enterprise profile: true
```

An unreferenced reconnect timer does not by itself keep the Node.js process active.

---

# **22. Reconnect Attempt Counter Nuance**

The reconnect-attempt counter is reset here:

```js
_handleSocketConnected() {
  // ...
  this._reconnectAttempts = 0;
  this.emit('connect', this.endpoint());
  this._startBootstrap();
}
```

It resets after TCP or TLS establishment and before Redis bootstrap completes.

> **Operational consequence**
>
> A deployment that repeatedly establishes a socket but fails during authentication or another bootstrap command can reset the reconnect counter on each transport connection. `maxReconnectAttempts` therefore does not necessarily cap a sequence of repeated post-connect bootstrap failures.

The client-level readiness state remains false until bootstrap completes.

---

# **23. Reconnect State Transitions**

```txt
connection status: ready
client status: ready
        │
        ▼
unexpected socket close
        │
        ▼
client status: disconnected
        │
        ├─ committed tickets rejected
        ├─ scripts marked unloaded
        └─ Function state invalidated
        │
        ▼
connection status: reconnecting
client status: reconnecting
        │
        ▼
delay expires
        │
        ▼
connection status:
connecting / tls_connecting
        │
        ▼
bootstrap phases
        │
        ▼
connection status: ready
client status: ready
        │
        ▼
offline queue flush
```

During the reconnect timer and subsequent bootstrap:

```js
redis.isReady();      // false
redis.isConnecting(); // true
redis.isClosed();     // false
```

---

# **24. Manual Connection Restart**

`RawNodeRedis` does not expose a public `reconnect()` method.

The visible lower-level connection has:

```js
client.connection.reconnect({ reason });
```

but `connection` is a visible, unstable subsystem rather than the preferred high-level API.

The client itself uses the lower reconnect operation internally when timeout tombstones exceed the configured safety policy.

A lower-level restart:

1. Clears connection timers.
2. Constructs `REDIS_CONNECTION_RESTARTED`.
3. Clears the active online batch.
4. Resets the parser.
5. Emits `disconnect`.
6. Destroys the old socket.
7. Sets connection status to `wait`.
8. Opens another socket.

Because the client observes the lower-level `disconnect`, a restart also:

* Rejects committed pending tickets.
* Invalidates script and Function loaded-state.
* Emits the client `disconnect` event.

---

# **25. Socket End, Disconnect, and Close Are Different**

## **25.1 `end`**

The Node socket emitted `end`.

The client:

```js
this.status = 'ended';
this._emitSafe('end');
```

The connection has not necessarily processed the final `close` event yet.

## **25.2 `disconnect`**

The connection has lost or intentionally restarted the active transport.

The client:

* Sets status to `disconnected`.
* Rejects pending tickets.
* Invalidates connection-dependent manager state.
* Emits `disconnect`.

## **25.3 `close`**

At the high-level client API, `close` is emitted by the client’s own graceful or hard shutdown methods.

The client does not directly forward the main connection’s `close` event.

## **25.4 Transient `ended` readiness**

Because the lower connection does not change its status when the socket emits `end`, this transient combination can occur:

```txt
client.status = "ended"
connection.status = "ready"
isReady() = true
```

The subsequent socket `close` normally produces `disconnect` and removes that state.

---

# **26. Optional Publisher Lifecycle**

The dedicated publisher is another `RedisConnection`, with its own:

* Socket.
* Bootstrap.
* Status.
* Reconnect timer.
* Offline queue.
* Backpressure state.
* Error path.

It does not share main-connection readiness or pending-command correlation.

## **26.1 Construction**

When publisher support is enabled, the client constructs it with:

```txt
role = "publisher"
writeOnly = true unless explicitly disabled
clientReplyOff = true unless explicitly disabled
```

Its remaining lifecycle and reconnect settings are inherited from the top-level normalized client options, except for publisher-specific overrides applied by `client.js`.

## **26.2 Explicit connection**

`RawNodeRedis.connect()` starts the publisher only when it is currently:

```txt
not ready
and
not connecting
```

## **26.3 `connectAsync()` waits only for the main connection**

A successful:

```js
await redis.connectAsync();
```

does not prove that the publisher is ready.

Applications that require both must wait for `publisher:ready` separately.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: true,
    useForPublish: true,
  },
});

redis.on('error', (error) => {
  console.error('Main Redis error:', error);
});

try {
  const publisherReady = new Promise((resolve, reject) => {
    redis.once('publisher:ready', resolve);
    redis.once('publisher:error', reject);
  });

  await Promise.all([
    redis.connectAsync({ timeoutMs: 5_000 }),
    publisherReady,
  ]);
} finally {
  await redis.close({ drain: true });
}
```

## **26.4 Publisher failure isolation**

A publisher disconnect:

* Does not change `client.status`.
* Does not change `isReady()`.
* Does not reject main pending commands.
* Does not invalidate main script or Function state.
* Can reconnect independently.

A main connection can remain ready while the publisher is reconnecting or closed.

---

# **27. One-Shot Startup Pattern**

Set `autoReconnect: false` when startup should represent a single connection attempt rather than an independently continuing reconnect loop.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  autoReconnect: false,
});

redis.on('error', (error) => {
  console.error('Redis startup failed:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  console.log({
    status: redis.status,
    ready: redis.isReady(),
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* No socket is opened by the constructor.
* `connectAsync()` starts the main connection.
* The Promise resolves with `redis` when ready.
* A connection error rejects the Promise.
* An unexpected socket close is not automatically retried.
* Cleanup is awaited.

---

# **28. Abortable Startup Pattern**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

const controller = new AbortController();
const abortTimer = setTimeout(() => {
  controller.abort();
}, 2_000);

abortTimer.unref?.();

try {
  await redis.connectAsync({
    timeoutMs: 10_000,
    signal: controller.signal,
  });
} catch (error) {
  if (error.code === 'REDIS_CONNECT_ABORTED') {
    console.error('The readiness wait was aborted.');
  } else {
    throw error;
  }
} finally {
  clearTimeout(abortTimer);

  // Aborting connectAsync() does not stop the underlying connection.
  await redis.close({
    drain: false,
    timeoutMs: 1_000,
  });
}
```

---

# **29. Reconnect-Observation Pattern**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  autoReconnect: true,
  maxReconnectAttempts: 20,
  retryStrategy(attempt) {
    return Math.min(250 * (2 ** Math.min(attempt - 1, 4)), 4_000);
  },
  reconnectJitter: true,
  reconnectJitterRatio: 0.2,
  unrefTimers: true,
});

redis.on('ready', ({ status }) => {
  console.log('Redis lifecycle:', status);
});

redis.on('disconnect', ({ hadError, status, error }) => {
  console.error('Redis disconnected:', {
    hadError,
    previousConnectionStatus: status,
    code: error?.code,
  });
});

redis.on('reconnecting', ({ attempt, delay, error }) => {
  console.error('Redis reconnect scheduled:', {
    attempt,
    delay,
    code: error?.code,
  });
});

redis.on('error', (error) => {
  console.error('Redis connection error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  // Application work...
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* The initial `connectAsync()` wait can still reject on the first client `error`.
* Automatic reconnect can continue after such a rejection.
* Later reconnects re-run the connection bootstrap path.
* Committed commands pending at connection loss are rejected rather than replayed.
* Commands retained offline may be written after a later `ready`.

---

# **30. Connection-Related Errors**

| Error / Code                                              | Origin                        | Trigger                                                | Delivery                                 |
| --------------------------------------------------------- | ----------------------------- | ------------------------------------------------------ | ---------------------------------------- |
| `RawNodeRedisError` / `REDIS_CONNECT_ABORTED`             | `RawNodeRedis.connectAsync()` | AbortSignal is already aborted or aborts while waiting | Rejected Promise                         |
| `RawNodeRedisError` / `REDIS_CONNECT_TIMEOUT`             | `RawNodeRedis.connectAsync()` | Client readiness timer expires                         | Rejected Promise                         |
| `RedisConnectionError` / `REDIS_CONNECT_TIMEOUT`          | `RedisConnection`             | TCP/TLS connect timer expires                          | Connection error; socket destroyed       |
| `RedisConnectionError` / `REDIS_BOOTSTRAP_FAILED`         | `RedisConnection`             | Required bootstrap command fails                       | Connection error; socket destroyed       |
| `RedisConnectionError` / `REDIS_SOCKET_TIMEOUT`           | `RedisConnection`             | Configured socket/idle timeout fires                   | Connection error; socket destroyed       |
| `RedisConnectionError` / `REDIS_SOCKET_CLOSED`            | `RedisConnection`             | Socket closes without `hadError`                       | Disconnect payload                       |
| `RedisConnectionError` / `REDIS_SOCKET_CLOSED_WITH_ERROR` | `RedisConnection`             | Socket closes with `hadError`                          | Disconnect payload                       |
| `RedisConnectionError` / `REDIS_CONNECTION_RESTARTED`     | `RedisConnection.reconnect()` | Lower-level connection is deliberately restarted       | Disconnect payload                       |
| `RedisConnectionError` / `REDIS_RECONNECT_EXHAUSTED`      | `RedisConnection`             | Reconnect attempts exceed configured maximum           | Connection error                         |
| Error / `REDIS_DISCONNECT`                                | `RawNodeRedis` fallback       | A disconnect event provides no error object            | Pending rejection and disconnect payload |

Operating-system socket errors can retain platform-provided codes and messages after wrapping. Their exact values are environment-dependent.

---

# **31. Confirmed Lifecycle Limitations and Caveats**

## **31.1 Client status is not a mirror of connection status**

The high-level `status` property tracks selected lifecycle events only. It does not mirror every lower connection phase.

## **31.2 Constructor auto-connect can begin before listeners are added**

Use `autoConnect: false` or `lazyConnect: true` when listener registration must precede network activity.

## **31.3 `connect()` is not a readiness wait**

It returns `this` immediately and reports later failures through lifecycle events.

## **31.4 Calling `connect()` while ready can leave summary status as `connecting`**

The lower connection remains ready, but no second ready event corrects the client summary.

## **31.5 `connectAsync()` timeout and abort do not cancel transport activity**

The connection can continue, reconnect, and become ready after the Promise rejects.

## **31.6 `connectAsync()` waits for main readiness only**

Publisher, Pub/Sub, role-client, and worker readiness are outside its completion condition.

## **31.7 A disconnect event alone is not a `connectAsync()` settlement condition**

Without a ready event, error, abort, or timeout, the Promise can remain pending.

## **31.8 Main connection `close` is not forwarded directly**

The high-level `close` event comes from the client’s own shutdown methods.

## **31.9 `end` can be transiently inconsistent with readiness**

The socket can emit `end` before the connection processes `close`, leaving `isReady()` temporarily true.

## **31.10 The ready event precedes offline-queue flushing**

Commands submitted synchronously by a ready listener can be admitted before previously offline-queued commands.

## **31.11 Reconnect rejects committed work rather than replaying it**

This avoids automatically duplicating commands whose execution state is ambiguous.

## **31.12 Reconnect-attempt counting resets before bootstrap completes**

Repeated bootstrap failures after successful transport establishment can repeatedly reset the attempt counter.

## **31.13 No stable high-level `reconnect()` API exists**

The lower connection method is visible but not a public `RawNodeRedis` method.

## **31.14 Reconnecting a shut-down instance does not rebuild every resource**

`connect()` can restart surviving connection objects, but it does not recreate resources that shutdown set to `null` or cleared.

---

# **32. Chapter Summary**

`RawNodeRedis` exposes a high-level lifecycle around a more detailed `RedisConnection` state machine.

The reliable operational predicates are:

```txt
ready        ─► main connection status is exactly "ready"
isConnecting ─► main connection is connecting, bootstrapping, or reconnecting
isClosed     ─► client closed/destroyed flag or connection status "closed"
```

Startup can be automatic or explicit:

```txt
autoConnect=true + lazyConnect=false
        └─► constructor starts connections

all other combinations
        └─► connect() or connectAsync() is required
```

`connectAsync()` waits for main readiness and supports timeout and abort, but neither condition cancels the underlying connection attempt. The publisher has a separate lifecycle and must be observed independently.

On unexpected connection loss, the client:

```txt
sets disconnected state
rejects committed pending commands
marks script state unloaded
invalidates Function loaded-state
emits disconnect
allows RedisConnection to schedule reconnect
```

Offline commands that were never committed can remain queued for the next ready connection, while committed commands are rejected as potentially written and are not automatically replayed.

Reply: “Begin Chapter 4” to continue.
