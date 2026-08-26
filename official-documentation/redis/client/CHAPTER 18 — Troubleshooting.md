# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 18 — Troubleshooting**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/pubsub.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/commands/metadata.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/utils/json-stringify-worker.js`, `src/redis/utils/json-pool.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/features/codecs/index.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/features/primitives/index.js`, `src/redis/features/streams/EnterpriseStreams.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Troubleshooting Model**

Most `RawNodeRedis` failures belong to one of six layers:

```txt
configuration
     │
     ▼
connection / bootstrap
     │
     ▼
command validation and policy
     │
     ▼
transport admission and writing
     │
     ▼
Redis reply and protocol routing
     │
     ▼
higher-level manager or application handler
```

Identify the failing layer before changing timeouts, queue limits, retry behavior, or connection counts.

| Layer                              | Typical evidence                                                              |                     Redis received the command? |
| ---------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------: |
| Configuration                      | Constructor throws `RedisConfigurationError`                                  |                                              No |
| Shape, policy, or encoding         | Rejected Promise with `delivery: not_admitted`                                |                                              No |
| Offline admission                  | Ticket reports `queued_offline`, or connection snapshot shows offline entries |                                         Not yet |
| Online admission before commitment | Ticket reports `admitted`                                                     |                                  Not yet proven |
| Committed or writing               | `ambiguous: true`, often `possibly_written` or `written_reply_missing`        |                                        Possibly |
| Redis reply                        | `delivery: reply_received`                                                    |                    Yes, Redis returned a result |
| Pub/Sub, Stream, or worker handler | Manager event such as `pubsub:handler_error` or `loop:error`                  | Command-level behavior depends on the operation |

> **Primary retry rule**
>
> Do not decide whether to retry from the error code alone. Inspect `delivery`, `ambiguous`, and `retryClass`. The base client does not automatically replay an ordinary failed command.

---

# **2. First-Response Diagnostic Procedure**

When an incident occurs:

1. Preserve the original Error object.
2. Record the client and connection status.
3. Inspect offline, online-batch, and committed-pending state separately.
4. Check subsystem snapshots.
5. Determine whether the failure occurred before or after commitment.
6. Stop admitting new work before resetting a connection whose reply alignment is uncertain.

## **2.1 Error fields to capture**

```js
function summarizeRedisError(error) {
  return {
    name: error?.name,
    code: error?.code,
    message: error?.message,
    command: error?.command,
    delivery: error?.delivery,
    ambiguous: error?.ambiguous,
    retryClass: error?.retryClass,
    ticketId: error?.ticketId,
    fatal: error?.fatal,
    status: error?.status,
    pending: error?.pending,
    details: error?.details,
  };
}
```

`cause` can contain useful lower-level information, but it can also contain configuration or server details. Do not export it to an untrusted log destination without filtering.

## **2.2 Operational snapshot**

```js
import {
  RawNodeRedis,
  safeRedisOptions,
} from 'rawnode-redis';

function captureRedisIncident(redis, error) {
  const snapshot = redis.snapshot();
  const health = redis.health();

  return {
    error: summarizeRedisError(error),

    // Selectively redacted. Application-defined custom fields and bootstrap
    // arguments still require review before external logging.
    options: safeRedisOptions(redis.options),

    client: {
      status: snapshot.status,
      ready: snapshot.ready,
      connecting: snapshot.connecting,
      closed: snapshot.closed,
      pending: snapshot.pending,
    },

    connection: {
      status: snapshot.connection?.status,
      endpoint: snapshot.connection?.endpoint,
      needDrain: snapshot.connection?.needDrain,
      offlineQueueLength:
        snapshot.connection?.offlineQueueLength,
      offlineQueueBytes:
        snapshot.connection?.offlineQueueBytes,
      writeBatchParts:
        snapshot.connection?.writeBatchParts,
      writeBatchBytes:
        snapshot.connection?.writeBatchBytes,
      bootstrap:
        snapshot.connection?.bootstrap,
      lastError:
        snapshot.connection?.metrics?.lastError,
    },

    focusedPressure:
      health.probes?.pressure,

    protocol:
      snapshot.protocol,

    pools:
      snapshot.pools,

    pubsub:
      snapshot.pubsub,

    streams:
      snapshot.streams,

    jsonStringify:
      snapshot.jsonStringify,

    recent:
      redis.diagnostics().recent(25),
  };
}
```

> **Current pressure integration**
>
> `redis.pressure().connection` and `redis.pressure().publisher` are `undefined` under the current base implementation because `RedisConnection` does not expose a `pressure()` method. Use `snapshot().connection`, `health().connection`, and `health().probes.pressure` for main-connection diagnosis.

## **2.3 Attach listeners before connecting**

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis client error:', summarizeRedisError(error));
});

redis.on('reconnecting', ({ delay, attempt, error }) => {
  console.error('Redis reconnect scheduled:', {
    delay,
    attempt,
    error: summarizeRedisError(error),
  });
});

redis.on('disconnect', ({ hadError, status, error }) => {
  console.error('Redis disconnected:', {
    hadError,
    previousStatus: status,
    error: summarizeRedisError(error),
  });
});

redis.on('command:timeout', ({ command, error }) => {
  console.error('Redis command timeout:', {
    command,
    error: summarizeRedisError(error),
  });
});

redis.on('tombstone:pressure', (details) => {
  console.error('Redis timeout tombstone pressure:', details);
});

redis.on('pending:underflow', ({ error }) => {
  console.error('Redis reply alignment underflow:', {
    error: summarizeRedisError(error),
  });
});

await redis.connectAsync();
```

Client events emitted through `_emitSafe()` suppress listener exceptions. Most events forwarded from `PubSubManager` use ordinary `EventEmitter.emit()` instead; keep those listeners non-throwing.

---

# **3. Interpreting Delivery and Ambiguity**

`delivery` describes how far the command had progressed when the caller-facing result settled.

| Delivery value          | Confirmed meaning                                                                       | Retry interpretation                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `not_admitted`          | The command never entered a transport queue                                             | Correct the local failure before retrying                                                                |
| `queued_offline`        | Retained in the connection’s offline queue; no socket write had occurred                | At timeout or abort before commitment, the envelope becomes abandoned and is skipped rather than written |
| `admitted`              | Accepted into the online batch but not yet committed                                    | No socket write is proven; a pre-commit timeout is not ambiguous                                         |
| `committed`             | Entered the wire-reply FIFO immediately before writing                                  | Treated as ambiguous because a committed command can be written                                          |
| `not_written`           | Transport rejected or discarded the operation before writing                            | Redis did not receive the command through this attempt                                                   |
| `possibly_written`      | Some or all command bytes may have reached Redis                                        | Do not blindly retry a mutation                                                                          |
| `written_reply_missing` | The command was handed through the complete write path, but its reply was still missing | Redis execution remains uncertain until a reply arrives                                                  |
| `reply_received`        | Redis returned a reply or Redis error                                                   | The command reached Redis and produced a server response                                                 |

## **3.1 `retryClass`**

| Retry class            | Typical commands                             | Important limitation                                        |
| ---------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| `read`                 | `GET`, `MGET`, `INFO`                        | A repeated read can observe newer state                     |
| `idempotent-write`     | Selected writes such as `SET`, `DEL`, `HSET` | Application semantics can still make repetition undesirable |
| `non-idempotent-write` | `INCR`, `XADD`, `PUBLISH`, `EVAL`, `FCALL`   | Repeating an ambiguous operation can duplicate effects      |

The metadata is advisory. The base client does not perform automatic command replay.

---

# **4. Fast Symptom Matrix**

| Symptom                                                            | Likely cause                                                                                                   | How to confirm                                                                                    | Fix                                                                                                                   |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Client remains in `wait`                                           | `autoConnect: false` or `lazyConnect: true`                                                                    | Check `snapshot().status` and `snapshot().connection.status`                                      | Call and await `connectAsync()`                                                                                       |
| Command Promise remains pending while status is `wait`             | Command was queued offline, but no connection attempt was started                                              | Inspect `snapshot().connection.offlineQueueLength`                                                | Explicitly call `connectAsync()`; `lazyConnect` does not connect on the first command                                 |
| `connectAsync()` rejects, but reconnect events continue            | The connect wait ended; the underlying connection was not canceled                                             | Observe later `reconnecting` or `ready` events                                                    | Call `close()` or `disconnect()` when the background attempt must stop                                                |
| `REDIS_CONNECT_TIMEOUT`                                            | Main connection did not reach `ready` before the local wait deadline                                           | Inspect connection status, bootstrap state, and last Error                                        | Correct endpoint/bootstrap failure; increase the wait only when expected connection time is longer                    |
| `REDIS_CONNECT_ABORTED`                                            | The supplied signal aborted the caller’s wait                                                                  | Inspect the signal and Error code                                                                 | Use a new signal for another wait; close/disconnect to stop the underlying attempt                                    |
| `REDIS_BOOTSTRAP_FAILED`                                           | Required `HELLO`, `AUTH`, `SELECT`, tracking, or custom bootstrap command failed                               | Inspect `snapshot().connection.bootstrap.current` and `error.cause`                               | Correct credentials, database, protocol, command, or Redis permissions                                                |
| `REDIS_RECONNECT_EXHAUSTED`                                        | Reconnect attempts exceeded the configured maximum                                                             | Inspect reconnect count and final connection Error                                                | Correct the root connection failure, then call `connectAsync()` again on the still-open client or create a new client |
| `Redis command must be a non-empty array.`                         | `sendCommand()` received an empty or non-array input                                                           | Error code is `REDIS_COMMAND_INVALID`                                                             | Pass a non-empty command array                                                                                        |
| `Redis command argument is undefined`                              | Canonical encoder rejected an undefined argument                                                               | Top-level code is `REDIS_COMMAND_ENCODE_FAILED`; cause code is `RESP_ENCODER_UNDEFINED_ARGUMENT`  | Remove the undefined value or supply an intentional Redis argument                                                    |
| Object stored as `[object Object]`                                 | Raw command encoding used compatibility `String(value)` conversion                                             | Read the stored value back                                                                        | Serialize explicitly or use a codec/JSON helper                                                                       |
| `REDIS_COMMAND_DENIED`                                             | Active policy denied a recognized dangerous command                                                            | Inspect `error.command` and `error.details.policy`                                                | Use a non-dangerous operation or deliberately change `commandPolicy.dangerous`                                        |
| `REDIS_NOT_READY`                                                  | `failFastWhenOffline` is enabled and the connection is not ready                                               | Inspect connection status and queue settings                                                      | Connect first, or disable fail-fast behavior when local offline queueing is intended                                  |
| `REDIS_OFFLINE_QUEUE_OVERFLOW`                                     | Offline count or byte budget was exceeded                                                                      | Inspect offline queue length/bytes and limits                                                     | Reduce disconnected admission, connect sooner, or deliberately change queue limits/strategy                           |
| Commands disappear under `drop-oldest` or `drop-newest`            | Offline overflow strategy dropped envelopes                                                                    | Inspect connection metrics and `queue:overflow`/`envelope:dropped` at the connection layer        | Use `error` strategy for explicit failures, or increase capacity with a measured memory budget                        |
| Command timed out but Redis state changed                          | Timeout occurred after commitment                                                                              | `error.ambiguous === true`; delivery is committed/written/possibly written                        | Reconcile state before retrying                                                                                       |
| `lateReplies` increases                                            | Redis replied after the caller had already timed out or aborted                                                | Inspect `metrics().lateReplies` and `command:late-reply` diagnostics                              | Investigate latency, blocking operations, and timeout selection                                                       |
| `tombstone:pressure` fires                                         | Too many or too-old timed-out committed tickets remain in the FIFO                                             | Inspect event details and `health().probes.pressure`                                              | Remove the source of slow replies; adjust timeout/tombstone policy deliberately                                       |
| `REDIS_RESPONSE_WITHOUT_PENDING`                                   | A normal reply arrived without a matching ticket                                                               | Observe `pending:underflow`; inspect use of raw main-connection writes or connection-scoped modes | Stop direct writes on the main connection and replace the affected client                                             |
| Blocking command unexpectedly uses another client                  | Automatic role routing is enabled                                                                              | Inspect `snapshot().pools.blocking`                                                               | Set `dedicated: false` for intentional main-connection use                                                            |
| Blocking command unexpectedly uses the main connection             | Roles are disabled, `dedicated: false`, or command is inside a pipeline                                        | Inspect options and pool snapshots                                                                | Enable roles or use explicit `withRole('blocking', ...)`                                                              |
| `REDIS_POOL_ACQUIRE_TIMEOUT`                                       | Pool is at capacity and the waiter did not receive a released resource                                         | Inspect pool `active`, `max`, and `waiters`                                                       | Release leases, bound long operations, or increase the role maximum deliberately                                      |
| Pipeline rejects although some commands executed                   | One ticket rejected after the atomic envelope had been admitted                                                | Inspect the first rejection’s delivery and individual Redis command semantics                     | Reconcile any ambiguous writes; pipeline Promise rejection does not cancel remaining replies                          |
| Fluent pipeline sends an unexpected command                        | Unknown Proxy property became an uppercase Redis command                                                       | Inspect `pipeline.commands()` before `exec()`                                                     | Correct the property spelling or use `add([...])`                                                                     |
| Transaction returns `null`                                         | ⚠️ External Redis behavior: `WATCH` detected a conflict                                                        | Check `tx.isAborted()` or detailed result                                                         | Retry only through repeat-safe transaction logic                                                                      |
| `publishFast()` throws `REDIS_PUBLISHER_NOT_READY`                 | No publisher object exists                                                                                     | Inspect `snapshot().publisher.active`                                                             | Enable the publisher on a newly constructed top-level client                                                          |
| `publishFast()` returns `false`                                    | Publisher was offline-queued, rejected, or already backpressured                                               | Inspect publisher lifecycle events and connection state                                           | Wait for `publisher:ready`; treat false as local transport pressure, not definitive loss                              |
| `publish()` returns `-1`                                           | It was routed through the dedicated publisher                                                                  | Inspect `snapshot().publisher.useForPublish`                                                      | Use main `PUBLISH` when Redis’s reply is required                                                                     |
| Subscription handler never fires                                   | Subscription not acknowledged, handle paused/closed, no handler, wrong channel/pattern, or message was dropped | Await `handle.ready()` and inspect `pubsub.snapshot()`                                            | Correct readiness, handler, name, or backlog pressure                                                                 |
| `subscribeJSON()` receives no JSON callback                        | Payload is not object/array-looking, parses to `null`, handler is absent, or parsing failed                    | Observe `pubsub:json_error` and manager stats                                                     | Set `detect: false` for primitives, or use raw subscription and parse manually                                        |
| Pub/Sub messages are missed under load                             | Handler backlog overflow dropped work                                                                          | Inspect `pubsub.snapshot().stats.handlerDropped`                                                  | Increase processing capacity or reduce/bound producer rate                                                            |
| `json:stringify:offload` fires but serialization ran synchronously | Pool overflow policy was `sync`, or a later pool error caused fallback                                         | Inspect JSON pool metrics and `jsonStringifySyncFallbacks`                                        | Use exact `overflow: 'reject'` when fallback is unacceptable                                                          |
| Tracking cache remains stale                                       | Tracking was not active, read was not opted in, same-client `NOLOOP`, or invalidation listener was removed     | Inspect protocol invalidation count and cache snapshot                                            | Use RESP3 tracking, `getRedis()`, a separate writer, or manual `invalidate()`                                         |
| Stream consumer starts but receives no existing entries            | Group was created at default `startId: '$'`                                                                    | Inspect group creation timing                                                                     | Use an appropriate earlier start ID when existing entries must be consumed                                            |
| Stream handler arguments appear wrong                              | Auto handler mode selected legacy `(id, data)` from function arity                                             | Handler has two declared parameters                                                               | Set `handlerMode: 'message'` for `(message, context)`                                                                 |
| `drain()` times out                                                | Main batch remains backpressured or committed replies remain pending                                           | Inspect write batch, pending count, and blocking operations                                       | Stop new work and resolve/terminate the source of pending replies                                                     |
| Process remains alive                                              | Open sockets, JSON workers, Pub/Sub workers, Stream loops, role clients, or manual duplicates remain           | Inspect snapshots and active controllers                                                          | Await `close()`, stop Stream controllers, and close manual duplicates                                                 |
| Metrics remain nonzero after `resetMetrics()`                      | Only the basic client record was reset                                                                         | Inspect `metrics().enterprise` and subsystem snapshots                                            | Reset each subsystem separately where it exposes a reset method                                                       |

---

# **5. Construction and Connection Problems**

## **5.1 Constructor throws before a client is created**

Configuration validation and normalization can reject synchronously.

| Error                            | Trigger                                                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `REDIS_URL_PROTOCOL_UNSUPPORTED` | URL scheme is not `redis:`, `rediss:`, or `redis+unix:`                                                    |
| `REDIS_TLS_REQUIRED`             | A password is configured while the active policy requires TLS and neither TLS nor a Unix socket is present |
| Other `RedisConfigurationError`  | Invalid normalized configuration encountered by a source-defined guard                                     |

The separate package-public `validateRedisOptions()` helper reports additional validation results without constructing a client:

```js
import {
  validateRedisOptions,
} from 'rawnode-redis';

const validation = validateRedisOptions({
  host: '127.0.0.1',
  port: 6379,
});

if (!validation.ok) {
  console.error(validation.errors);
}
```

Do not log the original URL or normalized options without selective redaction.

---

## **5.2 Client never starts connecting**

The constructor automatically connects only when both conditions hold:

```txt
autoConnect !== false
lazyConnect !== true
```

These configurations do not auto-connect:

```js
{
  autoConnect: false,
}

{
  lazyConnect: true,
}

{
  autoConnect: true,
  lazyConnect: true,
}
```

Submitting a command while the connection is in `wait` does not trigger `connect()`.

```js
const redis = new RawNodeRedis({
  lazyConnect: true,
});

const pending = redis.get('key');

// The command is offline-queued, but no connection attempt starts.
await redis.connectAsync();

console.log(await pending);

await redis.close({
  drain: true,
});
```

---

## **5.3 `connectAsync()` timeout or abort does not cancel the connection**

`connectAsync()` controls the caller’s wait.

When it times out or its signal aborts:

* The Promise rejects.
* The connection is not automatically disconnected.
* Automatic reconnect can continue.
* The original Promise remains rejected even if a later reconnect reaches `ready`.

```js
try {
  await redis.connectAsync({
    timeoutMs: 2_000,
  });
} catch (error) {
  // Stop the underlying lifecycle when continued reconnect is not desired.
  redis.disconnect();
  throw error;
}
```

Use `close()` instead of `disconnect()` when graceful delegated cleanup is required.

---

## **5.4 Bootstrap failure**

The main connection can execute these bootstrap stages when configured:

```txt
HELLO / AUTH
CLIENT SETNAME
SELECT
CLIENT SETINFO
READONLY
CLIENT TRACKING
custom bootstrap commands
```

Inspect:

```js
const snapshot = redis.snapshot();

console.log({
  status: snapshot.connection.status,
  bootstrap: snapshot.connection.bootstrap,
  lastError: snapshot.connection.metrics.lastError,
});
```

A required bootstrap failure produces `REDIS_BOOTSTRAP_FAILED` and destroys the active socket.

The underlying `cause` can be a Redis error such as an authentication, syntax, database, or permission failure. The exact Redis message is external behavior.

### Optional bootstrap commands

An optional command can be skipped when:

```txt
bootstrap.ignoreUnsupported !== false
```

and its Error resembles an unknown/unsupported command, syntax issue, wrong argument count, or `NOPERM`.

This means a client can become ready even though an optional feature was not enabled.

For tracking that must be active, configure:

```js
tracking: {
  enabled: true,
  required: true,
}
```

A rejected tracking bootstrap then becomes a connection failure instead of an ignored optional warning.

---

## **5.5 TLS connection does not become ready**

The connection uses `node:tls` when normalized TLS options are active.

Check:

```js
console.log(redis.snapshot().connection.endpoint);
```

The snapshot confirms whether the client was configured for TLS, not whether a certificate chain is operationally correct.

Common causes remain external to the client:

* Wrong port.
* TLS expected by one side but not the other.
* Certificate trust failure.
* Server-name mismatch.
* Network reachability.

The resulting Node.js socket/TLS Error is wrapped and emitted through the client error path.

---

## **5.6 Reconnect loop or reconnect exhaustion**

Inspect reconnect events:

```js
redis.on(
  'reconnecting',
  ({ delay, attempt, error }) => {
    console.error({
      delay,
      attempt,
      error: summarizeRedisError(error),
    });
  },
);
```

A reconnect attempt can fail because the original endpoint, credentials, TLS configuration, or bootstrap configuration remains invalid.

When attempts exceed `maxReconnectAttempts`, the connection emits:

```txt
REDIS_RECONNECT_EXHAUSTED
```

After correcting the external cause, `connectAsync()` can start another connection attempt on a client that has not undergone high-level `close()` or `disconnect()` teardown. A fresh client is safer after complete high-level shutdown because several managers are not reconstructed by `connect()`.

---

## **5.7 Socket timeout**

A configured positive:

```txt
socketTimeout
or
idleTimeout
```

causes Node’s socket timeout to destroy the connection with:

```txt
REDIS_SOCKET_TIMEOUT
```

This is different from:

* `connectTimeout`.
* Per-command timeout.
* Pool acquisition timeout.
* JSON worker timeout.
* Drain timeout.

Inspect the connection status and timer configuration before increasing the value. A socket timeout affects the complete connection rather than one command ticket.

---

## **5.8 RESP parser error**

Fatal parser failures:

1. Increment parser error metrics.
2. Reset parser state when configured.
3. Emit a connection Error.
4. Destroy the affected socket.

Possible codes include:

```txt
RESP_PROTOCOL_ERROR
RESP_UNKNOWN_TYPE
RESP_UNSUPPORTED_TYPE
```

The parser also rejects replies that exceed configured byte, aggregate, line, bulk, or depth limits.

Confirm through:

```js
const parser = redis.snapshot()
  .connection
  .parser;

console.log(parser);
```

A parser failure can indicate:

* A protocol mismatch.
* A reply larger than configured limits.
* Malformed or non-Redis data on the socket.
* A RESP3-only type received while parsing as RESP2.

Increase parser limits only when the larger reply is expected and the corresponding memory cost is acceptable.

---

# **6. Command Validation, Encoding, and Server Errors**

## **6.1 Invalid command shape**

```js
await redis.sendCommand([]);
```

returns a rejected Promise with:

```txt
Code: REDIS_COMMAND_INVALID
Message: Redis command must be a non-empty array.
```

Although validation executes synchronously inside `sendCommand()`, the method catches the Error and returns `Promise.reject(error)`.

---

## **6.2 Undefined command argument**

```js
const value = undefined;

await redis.sendCommand([
  'SET',
  'key',
  value,
]);
```

The caller receives:

```txt
Top-level code: REDIS_COMMAND_ENCODE_FAILED
Cause code:     RESP_ENCODER_UNDEFINED_ARGUMENT
Delivery:       not_admitted
```

The encoder cause can also identify:

```txt
argumentIndex
command
```

Do not replace accidental `undefined` with an arbitrary string solely to bypass the encoder. Determine whether the argument should be absent, empty, `null`, or another application value.

---

## **6.3 Invalid number or oversized argument**

The canonical encoder rejects:

* `NaN`.
* `Infinity`.
* `-Infinity`.
* Bulk arguments above its configured canonical limit.
* Commands above its canonical command-byte limit.

Typical cause codes include:

```txt
RESP_ENCODER_INVALID_NUMBER
RESP_ENCODER_BULK_TOO_LARGE
RESP_ENCODER_COMMAND_TOO_LARGE
RESP_ENCODER_TOO_MANY_ARGUMENTS
```

`RawNodeRedis.sendCommand()` wraps the failure as `REDIS_COMMAND_ENCODE_FAILED`.

---

## **6.4 Plain object was not serialized as JSON**

The raw encoder’s compatibility path uses:

```js
String(value)
```

for unsupported object types.

This operation:

```js
await redis.set(
  'profile',
  {
    active: true,
  },
);
```

normally sends the text:

```txt
[object Object]
```

Use one of these source-backed paths instead:

```js
await redis.set(
  'profile',
  JSON.stringify({
    active: true,
  }),
);
```

or:

```js
const typed = redis.withCodec();

await typed.set(
  'profile',
  {
    active: true,
  },
);
```

---

## **6.5 Mutable Buffer changed after admission**

The encoder reuses caller-supplied Buffer and typed-array memory.

```js
const payload = Buffer.from('before');

const promise = redis.set(
  'binary:key',
  payload,
);

// Unsafe while the command can still be queued or written:
payload.write('after!');

await promise;
```

Treat command-name Buffers, subcommand Buffers, keys, and payloads as immutable until the operation settles.

For `publishFast()`, there is no per-message completion Promise. Use immutable Buffers or submit a defensive copy.

---

## **6.6 Command denied by policy**

Under the enterprise profile, the current dangerous set is denied by default.

```js
try {
  await redis.sendCommand([
    'FUNCTION',
    'DELETE',
    'library',
  ]);
} catch (error) {
  console.error({
    code: error.code,
    command: error.command,
    delivery: error.delivery,
  });
}
```

Expected local result:

```txt
REDIS_COMMAND_DENIED
delivery = not_admitted
```

Changing the policy is a deliberate security decision:

```js
const redis = new RawNodeRedis({
  commandPolicy: {
    dangerous: 'allow',
  },
});
```

Redis ACL authorization remains external behavior and can still reject the command.

---

## **6.7 Redis returned an Error reply**

A Redis reply Error is attached to the current ticket with:

```txt
delivery = reply_received
ambiguous = false
```

The client does not convert every Redis Error into one client-defined message. Redis can control the message and code-like prefix.

Investigate:

* Command syntax.
* Redis version and command availability.
* ACL permissions.
* Key type.
* Script or Function state.
* External Redis cluster or topology constraints.

The fact that `delivery` is `reply_received` means Redis returned a response; it does not mean the requested mutation succeeded.

---

# **7. Offline Queue, Pending Replies, Timeouts, and Alignment**

## **7.1 Command is offline-queued instead of failing**

With the default:

```txt
failFastWhenOffline = false
```

a command submitted before readiness can enter the offline queue.

Confirm:

```js
const state = redis.snapshot().connection;

console.log({
  status: state.status,
  offlineQueueLength:
    state.offlineQueueLength,
  offlineQueueBytes:
    state.offlineQueueBytes,
});
```

Offline entries do not appear in:

```js
redis.snapshot().pending
```

because the pending FIFO contains only committed commands.

---

## **7.2 Fail immediately while offline**

Set:

```js
{
  failFastWhenOffline: true,
}
```

A command submitted while the connection is not ready rejects with:

```txt
Code: REDIS_NOT_READY
Delivery: not_admitted
```

This setting avoids offline retention. It does not make the connection auto-connect.

---

## **7.3 Offline queue overflow**

The connection independently enforces:

```txt
maxOfflineQueue
maxOfflineQueueBytes
```

A pipeline occupies one envelope-count slot but can consume substantial encoded bytes and retain many tickets.

### `error`

The incoming envelope rejects with:

```txt
REDIS_OFFLINE_QUEUE_OVERFLOW
```

and the connection emits an Error.

### `drop-newest`

The incoming envelope is dropped with:

```txt
REDIS_OFFLINE_QUEUE_DROPPED
```

### `drop-oldest`

Older entries are removed until the new one fits, when possible. The removed callers reject with `REDIS_OFFLINE_QUEUE_DROPPED`.

Inspect connection metrics:

```js
const metrics =
  redis.snapshot()
    .connection
    .metrics;

console.log({
  offlineQueued:
    metrics.offlineQueued,
  offlineDropped:
    metrics.offlineDropped,
  offlineRejected:
    metrics.offlineRejected,
  queueOverflow:
    metrics.queueOverflow,
});
```

---

## **7.4 Command Promise remains pending**

Check these conditions in order:

| Check                                                 | Meaning                                        |
| ----------------------------------------------------- | ---------------------------------------------- |
| `connection.status === 'wait'`                        | No connection attempt started                  |
| `offlineQueueLength > 0`                              | Command is waiting for readiness               |
| `writeBatchParts > 0`                                 | Encoded parts remain in the online batch       |
| `needDrain === true`                                  | Socket backpressure paused writing             |
| `pending > 0`                                         | Commands committed and are waiting for replies |
| Blocking command on main connection                   | Later replies can be delayed behind it         |
| `timeouts.defaultMs === 0`                            | No caller deadline exists                      |
| Raw `CLIENT REPLY OFF` on main connection             | Redis replies can be suppressed                |
| Raw `MONITOR` or subscription mode on main connection | Connection reply semantics were changed        |

Do not use raw connection-scoped commands on a shared main connection unless their complete lifecycle is explicitly owned.

---

## **7.5 Timeout before commitment**

A ticket can time out while:

```txt
queued_offline
or
admitted into the online batch
```

When no commitment occurred:

```txt
ambiguous = false
```

The envelope later detects that every ticket was abandoned and expires without writing it.

The caller still must inspect the delivery field instead of assuming all timeouts are ambiguous.

---

## **7.6 Timeout after commitment**

Once a ticket is committed:

* It remains in the FIFO.
* The caller Promise rejects.
* The ticket becomes a tombstone.
* The eventual Redis reply is consumed to preserve alignment.
* `ambiguous` becomes true.

For a late successful reply:

```txt
metrics().lateReplies increments
```

A late Redis Error reply is consumed after the caller has settled and does not reject the caller again.

---

## **7.7 Tombstone pressure**

The client checks:

```txt
timeouts.maxTombstones
timeouts.maxTombstoneAgeMs
```

When a budget is exceeded, it emits:

```txt
tombstone:pressure
```

Under the enterprise profile, the default also enables:

```txt
disconnectOnTombstonePressure = true
```

The client then:

1. Rejects all remaining pending tickets as possibly written.
2. Restarts the main connection.
3. Allows the normal reconnect/bootstrap path to run.

This restores future FIFO alignment but does not resolve whether earlier Redis mutations executed.

Typical underlying causes include:

* Command timeout below normal server latency.
* Blocking command on the main connection.
* Long-running Lua or Function execution.
* Server or network delay.
* Reply suppression or connection-mode corruption.
* A very large committed burst.

Do not merely raise the tombstone count without investigating why replies are not arriving.

---

## **7.8 Pending-reply underflow**

The event:

```txt
pending:underflow
```

means a frame routed as a normal command reply arrived while no ticket existed.

The generated Error is:

```txt
Code: REDIS_RESPONSE_WITHOUT_PENDING
Message: Redis response received without a pending command.
```

Likely causes include:

* Calling low-level `connection.write()` on the main connection for a command that returns a reply.
* Sending raw `SUBSCRIBE` through the RESP2 main command connection and later receiving unsolicited Pub/Sub arrays.
* Entering `MONITOR` mode on a shared connection.
* Sending `CLIENT REPLY` commands that disrupt normal reply assumptions.
* Other connection-scoped state changes.
* Protocol corruption or an incorrect endpoint.

> **Recovery guidance**
>
> Stop new command admission, capture diagnostics, close the affected client, and construct a new client after removing the reply-producing bypass. Do not continue trusting FIFO alignment after unexplained underflow.

Use `subscribe()`, `psubscribe()`, or `ssubscribe()` rather than raw subscription commands on the main connection.

---

## **7.9 Disconnect rejects pending commands**

On main disconnect, committed tickets are rejected through the high-level pending queue.

Typical classification:

```txt
delivery = possibly_written
ambiguous = true
```

Offline envelopes are separately rejected by `RedisConnection` as:

```txt
delivery = not_written
```

One disconnect can therefore produce both ambiguous and non-ambiguous command failures, depending on each command’s transport stage.

---

# **8. Blocking Commands and Role-Pool Problems**

## **8.1 Automatic blocking isolation did not happen**

Automatic routing requires all of these conditions:

```txt
command metadata says blocking
roles.enabled === true
options.dedicated !== false
options.role !== "blocking"
```

`XREAD` and `XREADGROUP` count as blocking only when their argument array contains `BLOCK`.

Automatic role routing does not apply inside `_executePipeline()`.

### Confirm

```js
console.log(
  redis.snapshot().pools.blocking
);
```

No blocking pool entry means it has not yet been created.

### Correct direct use

```js
const result = await redis.sendCommand(
  [
    'BLPOP',
    'jobs',
    '1',
  ],
  {
    timeoutMs: 2_000,
  },
);
```

Under enabled roles, this can acquire a blocking-role client.

---

## **8.2 Blocking command unexpectedly used a role pool**

Disable automatic isolation for one call:

```js
await redis.sendCommand(
  [
    'BLPOP',
    'jobs',
    '1',
  ],
  {
    dedicated: false,
  },
);
```

This intentionally places the blocking command on the selected client’s main connection. Later replies on that connection can be delayed.

---

## **8.3 Pipeline stalls behind a blocking command**

Pipelines do not run their commands through automatic blocking-role acquisition.

```js
await redis.pipeline([
  ['BLPOP', 'jobs', '30'],
  ['GET', 'status'],
]);
```

The second reply can be delayed behind the blocking command on the same connection.

Use a separate direct role-aware operation:

```js
const blocked = await redis.withRole(
  'blocking',
  (client) => client.sendCommand(
    ['BLPOP', 'jobs', '30'],
    {
      dedicated: false,
      role: 'blocking',
    },
  ),
  {
    destroyOnError: true,
  },
);
```

---

## **8.4 Pool acquisition timeout**

`REDIS_POOL_ACQUIRE_TIMEOUT` occurs only after:

* The pool is at its `max`.
* No valid idle client exists.
* The caller entered the waiter queue.
* Its acquisition timer expired.

Inspect:

```js
const pool =
  redis.snapshot()
    .pools
    .blocking;

console.log({
  active: pool?.active,
  idle: pool?.idle,
  max: pool?.max,
  waiters: pool?.waiters,
  stats: pool?.stats,
});
```

Common causes:

* A lease was not released.
* A blocking call remains active.
* A timed-out application handler still owns a lease.
* Pool maximum is too small for actual concurrency.

The acquisition `timeoutMs` does not bound creation of a new role client while capacity remains. Resource creation uses the role client’s connection timeout.

---

## **8.5 Pool resource creation failed**

`REDIS_POOL_CREATE_FAILED` wraps failure to create or connect a duplicate role client.

Inspect `error.cause`.

The role duplicate inherits the parent’s endpoint, credentials, TLS, database, bootstrap, and related configuration, while disabling nested roles and publisher support.

---

## **8.6 Resource returned to pool in an unsafe connection state**

The default pool validator checks readiness only.

It does not inspect:

* Pending tombstones.
* Active transaction state.
* `MONITOR` mode.
* A changed selected database.
* Raw subscription mode.
* Other connection-scoped changes.

Destroy such a lease:

```js
const lease =
  await redis.acquireRole(
    'maintenance',
  );

try {
  await lease.client.sendCommand(
    ['SELECT', 1],
    {
      dedicated: false,
      role: 'maintenance',
    },
  );
} finally {
  await lease.release({
    destroy: true,
  });
}
```

Use `destroyOnError: true` with `withRole()` when handler failures should prevent reuse.

---

# **9. Pipeline and Transaction Problems**

## **9.1 Entire pipeline is rejected before admission**

This happens when:

* `commands` is not an array.
* One item is empty or not an array.
* One command is denied by policy.
* Encoding any command fails.

No pipeline command is submitted when these checks fail before envelope construction.

Typical errors:

```txt
REDIS_COMMAND_INVALID
REDIS_COMMAND_DENIED
REDIS_COMMAND_ENCODE_FAILED
```

---

## **9.2 One pipeline command returns a Redis Error**

After admission, every command has its own ticket.

The returned pipeline Promise uses:

```js
Promise.all(ticketPromises)
```

The first rejected ticket rejects the pipeline Promise, but:

* Remaining tickets stay active.
* Remaining replies continue through the FIFO.
* Other Redis commands in the pipeline may already have executed.
* `detailed: true` does not produce a partial success object after rejection.

Inspect the Error’s `delivery` and reconcile any mutation whose outcome is ambiguous.

---

## **9.3 Fluent pipeline typo**

The builder’s Proxy turns an unknown property into an uppercase command name:

```js
const pipeline = redis.pipeline();

pipeline.gett('key');

console.log(
  pipeline.commands(),
);
// [['GETT', 'key']]
```

Inspect before execution:

```js
console.log(
  pipeline.commands(),
);
```

Use `add()` or `raw()` when explicit command arrays improve reviewability.

---

## **9.4 Pipeline builder unexpectedly became empty**

`exec()` clears its captured command list in `finally`, whether execution resolves or rejects.

A builder is single-use unless commands are added again.

---

## **9.5 Pipeline timeout rejects before all replies arrive**

A pipeline configures one timeout and optional signal on every ticket.

When one ticket times out:

* The pipeline Promise rejects.
* Other ticket Promises continue.
* Committed timed-out tickets remain as tombstones.
* Later replies continue to be consumed.

A pipeline timeout is not cancellation of the complete pipeline.

---

## **9.6 `EXEC` returns `null`**

⚠️ **External Redis behavior:** with `WATCH`, Redis returns `null` when optimistic-lock conditions are invalidated.

`withTransaction()` retries only this exact result:

```js
const result =
  await redis.withTransaction(
    {
      watch: ['account'],
      retries: 3,
    },
    async ({
      redis: client,
      tx,
    }) => {
      const current =
        await client.get('account');

      tx.set(
        'account',
        transform(current),
      );
    },
  );
```

The transaction handler can execute more than once. Keep non-Redis side effects repeat-safe.

---

## **9.7 Transaction timeout does not cancel transaction commands**

`TransactionChain` applies an outer `Promise.race()` around the command set.

A `TX_TIMEOUT` or `TX_ABORTED` result:

* Rejects the transaction operation.
* Does not cancel commands already submitted.
* Marks an isolated lease dirty.
* Destroys the lease by default after execution failure.

Redis can still process `MULTI`, queued commands, or `EXEC`.

---

## **9.8 Transaction cross-slot error**

With current default validation:

```txt
TX_CLUSTER_CROSS_SLOT
```

occurs when transaction keys calculate to different Redis Cluster slots.

Use a common hash tag:

```txt
account:{42}:profile
account:{42}:balance
```

The base standalone client can still apply this local validation because it is performed by `TransactionChain`, not by server topology discovery.

---

## **9.9 Command-policy denial occurs during transaction execution**

Transaction commands are captured locally without a complete policy preflight.

During `exec()`, `MULTI`, each queued command, and `EXEC` are individually submitted through `sendCommand()`.

A denied queued command can therefore be discovered after other transaction sends have already been initiated.

Do not use transaction command capture as a security-policy validator. Validate the command set before execution when the command names are dynamic.

---

# **10. Publishing Problems**

## **10.1 `publishFast()` throws `REDIS_PUBLISHER_NOT_READY`**

The exact check is:

```js
if (!this.publisher)
```

It does not inspect whether an existing publisher object is ready.

The Error occurs when:

* Publisher support was not enabled at construction.
* The publisher was removed during shutdown.
* A duplicate disabled its publisher.
* `publisherClient()` was used under the current source mismatch.

Construct the publisher on a new top-level client:

```js
const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  publisher: {
    enabled: true,
    replyOff: true,
    writeOnly: true,
  },
});
```

> **Current `publisherClient()` mismatch**
>
> `publisherClient()` supplies a publisher override to `duplicate()`, but `duplicate()` replaces publisher options and forces `enabled: false`. The returned duplicate does not currently contain a dedicated publisher.

---

## **10.2 Publisher exists but is not ready**

`publishFast()` does not call `publisher.isReady()`.

Before readiness, the command can:

* Enter the publisher offline queue.
* Return `false`.
* Be written later after the publisher becomes ready.

Wait for the separate event:

```js
const publisherReady =
  new Promise((resolve, reject) => {
    redis.once(
      'publisher:ready',
      resolve,
    );

    redis.once(
      'publisher:error',
      reject,
    );
  });

await Promise.all([
  redis.connectAsync(),
  publisherReady,
]);
```

`connectAsync()` waits for the main connection only.

---

## **10.3 `publishFast()` returns `false`**

The Boolean combines several conditions:

```txt
offline-queued
rejected
already backpressured
```

It does not distinguish them.

A false result does not prove that the message was dropped. An offline-queued message can be written later.

A true result does not prove that Redis processed the message.

---

## **10.4 `publish()` returns `-1`**

This occurs when:

```txt
publisher.useForPublish === true
and
a publisher object exists
and
publishFast() did not throw
```

The value is synthetic.

It is not:

* Redis’s subscriber count.
* A delivery confirmation.
* A backpressure result.
* A server error code.

Use main-connection publishing when Redis’s normal reply is required:

```js
const count =
  await redis.sendCommand([
    'PUBLISH',
    'events',
    'message',
  ]);
```

or configure `useForPublish: false`.

---

## **10.5 Fallback did not run after a false fast write**

`fallbackToMain` applies only when `publishFast()` throws.

It does not apply when `publishFast()` returns `false`.

Publisher-routed `publish()` still resolves with `-1` after that false result.

---

## **10.6 No Redis Error is visible for a fast publish**

The default dedicated publisher uses:

```txt
CLIENT REPLY OFF
writeOnly = true
```

It creates no command ticket and does not correlate Redis replies.

This is expected. Use acknowledged main publishing when per-command Redis error evidence is required.

---

## **10.7 `publishBuffer()` rejects**

The wrapper requires a Node.js Buffer:

```txt
Message: publishBuffer(channel, buffer) expects a Buffer.
Code: REDIS_COMMAND_INVALID
```

A plain `Uint8Array` is not accepted by this wrapper, even though the general publish encoder can handle typed-array values.

---

## **10.8 `publishJSONRaw()` sent `[object Object]`**

`publishJSONRaw()` delegates directly to `publish()`.

It does not call `JSON.stringify()` or validate JSON.

Use:

```js
await redis.publishJSON(
  'events',
  {
    type: 'changed',
  },
);
```

or:

```js
await redis.publishJSONRaw(
  'events',
  JSON.stringify({
    type: 'changed',
  }),
);
```

---

# **11. Pub/Sub Problems**

## **11.1 `await redis.subscribe()` returned immediately**

Subscription handles are callable functions, not thenable objects.

This does not wait:

```js
const subscription =
  await redis.subscribe(
    'events',
    handler,
  );
```

Use:

```js
const subscription =
  redis.subscribe(
    'events',
    handler,
  );

subscription.on(
  'error',
  console.error,
);

await subscription.ready();
```

`ready()` resolves after the initial acknowledgement for every name owned by the handle.

---

## **11.2 Subscription readiness never resolves**

The handle has no built-in readiness timeout.

Possible causes:

* Subscriber connection cannot connect.
* Bootstrap fails.
* Redis does not acknowledge the subscription.
* A synchronous subscription write failed and only `pubsub:error` was emitted.
* The handle was created during a state that never progresses.

Observe both manager and handle errors:

```js
redis.on(
  'pubsub:error',
  (error, context) => {
    console.error(
      'Pub/Sub manager error:',
      error,
      context,
    );
  },
);

const subscription =
  redis.subscribe(
    'events',
    handler,
  );

subscription.on(
  'error',
  (error) => {
    console.error(
      'Subscription error:',
      error,
    );
  },
);
```

Wrap `ready()` in an application-level timeout when indefinite waiting is unacceptable.

---

## **11.3 Unhandled subscription-handle `error`**

The subscription state uses ordinary Node.js `EventEmitter` semantics.

A subscriber connection Error:

1. Rejects a pending `ready()` Promise.
2. Emits the handle’s `error` event.

Attach a listener before awaiting readiness.

---

## **11.4 Main connection is ready, but subscription is not**

Pub/Sub connections are independent resources.

```js
await redis.connectAsync();
```

does not wait for:

* Subscriber socket connection.
* Subscription acknowledgement.
* Resubscription after subscriber reconnect.

Use `subscription.ready()` for initial subscription readiness.

---

## **11.5 Handler was never registered**

A non-function handler becomes `null`.

The subscription still exists, and raw client-level events can still fire:

```js
redis.on(
  'message',
  (channel, payload) => {
    console.log(channel, payload);
  },
);

const subscription =
  redis.subscribe('events');

await subscription.ready();
```

For JSON subscriptions, parsing is performed only when at least one active JSON handle has a callable handler. A handler-less `subscribeJSON()` does not independently produce `message:json`.

---

## **11.6 Handler receives a string instead of a Buffer**

The effective normalized default is string payloads.

Enable Buffers explicitly:

```js
const redis =
  new RawNodeRedis({
    pubsub: {
      returnBuffers: true,
    },
  });
```

Buffer payloads can be parser-backed views. Copy them before long-lived retention when isolation is needed:

```js
const retained =
  Buffer.from(payload);
```

---

## **11.7 Pattern handler argument order is unexpected**

Per-handle signatures:

```txt
Channel:  (payload, channel)
Pattern:  (payload, channel, pattern)
Sharded:  (payload, channel)
```

Client-level event signatures differ:

```txt
message:  (channel, payload)
pmessage: (pattern, channel, payload)
smessage: (channel, payload)
```

---

## **11.8 A targeted unsubscribe stopped other channels**

One handle can own several names:

```js
const subscription =
  redis.subscribe(
    [
      'orders',
      'billing',
    ],
    handler,
  );
```

Calling:

```js
await redis.unsubscribe(
  'orders',
);
```

closes every handle attached to `orders`. The entire multi-name handle is removed, including its `billing` ownership.

Use separate handles for independently removable names.

---

## **11.9 Handler is paused**

A paused handle:

* Keeps the Redis subscription active.
* Skips its handler calls.
* Does not suppress client-level message events.
* Does not affect other handles.

Confirm:

```js
console.log({
  paused: subscription.paused,
  closed: subscription.closed,
});
```

---

## **11.10 JSON handler does not fire for a primitive**

With default detection, parsing is attempted only when the first non-whitespace character is:

```txt
{
[
```

The following are ignored:

```txt
"hello"
42
true
false
null
```

Use:

```js
pubsub: {
  json: {
    detect: false,
  },
}
```

to attempt primitive parsing.

A parsed JSON `null` is still intentionally suppressed. Use a raw subscription and parse manually when `null` must be delivered as application data.

---

## **11.11 JSON parse failed**

Observe:

```txt
pubsub:json_error
```

```js
redis.on(
  'pubsub:json_error',
  (error, context) => {
    console.error(
      error,
      context,
    );
  },
);
```

Possible causes:

* Invalid JSON.
* Worker-pool pressure.
* Payload above the parse-pool limit.
* Pool closing or destruction.
* Worker error.

The raw `message`, `pmessage`, or `smessage` event can still be emitted before JSON parsing fails.

---

## **11.12 Pub/Sub handler backlog overflow**

Inspect:

```js
const pubsub =
  redis.pubsub.snapshot();

console.log({
  active:
    pubsub.handlerActive,
  backlog:
    pubsub.handlerBacklog,
  dropped:
    pubsub.stats.handlerDropped,
  errors:
    pubsub.stats.handlerErrors,
});
```

When the backlog is full:

* `drop-oldest` removes the oldest queued task and admits the new one.
* Other policies drop the incoming task and emit `pubsub:overflow`.
* `maxBacklog: 0` drops whenever all handler concurrency is occupied.

The `drop-oldest` branch increments `handlerDropped` but does not emit `pubsub:overflow` for the removed task.

---

## **11.13 Handler timeout did not stop handler work**

`REDIS_PUBSUB_HANDLER_TIMEOUT` reports that the timeout race won.

It does not cancel the underlying handler Promise.

The handler can continue:

* Running code.
* Performing I/O.
* Mutating application state.
* Completing after the manager has admitted more work.

A timeout should therefore be treated as a diagnostic signal, not as cancellation.

---

## **11.14 Reconnect occurred but `ready()` did not become pending again**

Subscription readiness is one-shot.

After reconnect, the manager resends retained subscription records, but the original `ready()` Promise remains settled.

Observe:

```txt
pubsub:reconnecting
subscribe / psubscribe / ssubscribe acknowledgement events
```

for later lifecycle visibility.

---

## **11.15 Raw `SUBSCRIBE` on the main connection caused underflows**

Use the high-level Pub/Sub manager.

Under RESP2, raw Pub/Sub arrays on the main command connection are not RESP3 push objects. Unsolicited messages can be routed as ordinary replies and consume or underflow the command FIFO.

Replace the client after leaving a shared main connection in subscription mode.

---

# **12. JSON Stringification and Worker Problems**

## **12.1 Worker offload never occurs**

All of these can keep serialization on the main thread:

* `json.stringify.enabled` is false or omitted.
* `disableOffload` is truthy.
* Per-call `offload` is false.
* Global mode is `never`.
* Auto heuristics do not reach a threshold.

Per-call `offload: true` cannot activate a globally disabled worker subsystem.

Confirm:

```js
console.log(
  redis.snapshot()
    .jsonStringify,
);
```

Before the first selected offload:

```txt
pool = null
```

---

## **12.2 `json:stringify:offload` is not a success event**

The event fires before pool serialization succeeds.

It confirms selection, not:

* Worker dispatch.
* Worker success.
* Absence of sync fallback.
* Redis publication.
* Redis acknowledgement.

Inspect pool state and metrics:

```js
const state =
  redis.snapshot()
    .jsonStringify
    .pool;

console.log(state);
```

---

## **12.3 Overflow unexpectedly ran `JSON.stringify()` on the main thread**

The default pool policy is:

```txt
sync
```

Additionally, `publishJSON()` catches pool errors and falls back to native serialization unless the client’s configured overflow value is exactly:

```txt
reject
```

This means:

| Configured value | High-level outcome after a pool rejection                   |
| ---------------- | ----------------------------------------------------------- |
| `reject`         | Error propagates                                            |
| `sync`           | Synchronous serialization can occur                         |
| `drop`           | Pool rejects, then client normally falls back and publishes |
| `queue`          | Queues when configured; queue failure normally falls back   |

Use exact:

```js
json: {
  stringify: {
    enabled: true,
    overflow: 'reject',
  },
}
```

when a worker failure must prevent main-thread fallback.

---

## **12.4 `overflow: 'queue'` did not queue**

The default is:

```txt
maxQueued = 0
```

Set a positive queue limit:

```js
json: {
  stringify: {
    enabled: true,
    overflow: 'queue',
    maxQueued: 256,
    maxQueuedBytes:
      32 * 1024 * 1024,
  },
}
```

Object and array graph size is not accurately represented by the pool’s queued-byte estimate. `maxQueued` remains the source-backed job-count bound for those values.

---

## **12.5 Worker timeout or abort still produced a publication**

Per-call `timeoutMs` and `signal` control the worker job.

When overflow is not exact `reject`, `publishJSON()` can catch:

```txt
JSON_STRINGIFY_POOL_TIMEOUT
JSON_STRINGIFY_POOL_ABORTED
```

then run native `JSON.stringify()` and publish the result.

Use `overflow: 'reject'` when worker timeout or abort must stop this high-level call before publication.

The signal is not attached to the later Redis `PUBLISH`.

---

## **12.6 BigInt or circular behavior differs between calls**

Worker-side policies apply only to the worker path.

They do not apply when:

* Auto heuristics choose the main thread.
* `offload: false` is used.
* Pool overflow performs a native sync operation.
* Client compatibility fallback runs.

For consistent worker-specific representation, use:

```txt
enabled = true
mode = always
overflow = reject
```

and avoid per-call offload disabling.

---

## **12.7 Worker failure or respawn pressure**

Possible worker/pool codes include:

```txt
JSON_STRINGIFY_WORKER_ERROR
JSON_STRINGIFY_WORKER_EXIT
JSON_STRINGIFY_WORKER_RESPAWN_LIMIT
JSON_STRINGIFY_POSTMESSAGE_FAILED
JSON_STRINGIFY_POOL_OVERFLOW
JSON_STRINGIFY_POOL_CLOSED
JSON_STRINGIFY_POOL_DESTROYED
```

`RawNodeRedis` does not forward the pool’s own worker events as client events.

Inspect:

```js
redis.snapshot()
  .jsonStringify
  .pool;

redis.health()
  .jsonStringify;
```

---

## **12.8 Process remains alive after JSON publishing**

The client does not forward `unrefWorkers: true` into its JSON stringify pool.

Created workers remain referenced by default.

Await:

```js
await redis.close();
```

Hard `disconnect()` destroys the pool but does not await every worker’s `terminate()` Promise.

---

# **13. Duplicate, Namespace, Codec, and Tracking Problems**

## **13.1 Duplicate unexpectedly lacks publisher or role pools**

`duplicate()` forces:

```txt
roles.enabled = false
publisher.enabled = false
```

Its `overrides.roles` and `overrides.publisher` values do not survive the method’s current option assembly.

Construct a separate top-level `RawNodeRedis` instance when those resources are required.

---

## **13.2 Duplicate did not inherit custom scripts or Function libraries**

`duplicate()` copies normalized constructor options, not live manager registries.

It does not copy:

* Custom ScriptManager definitions.
* Registered Function libraries.
* Pub/Sub handles.
* Stream consumers.
* Tracking entries.
* Event listeners.
* Metrics history.

Register application scripts and Function libraries on each duplicate that needs them.

---

## **13.3 Parent close did not close a manual duplicate**

Only role-pool-created duplicates are parent-owned.

Clients returned from:

```txt
duplicate()
publisherClient()
subscriberClient()
```

are caller-owned and require independent cleanup.

---

## **13.4 Namespace rejected an unknown command**

With:

```js
namespace(prefix, {
  strict: true,
});
```

an unknown key grammar rejects with:

```txt
REDIS_KEYSPEC_UNKNOWN
```

The namespace uses an embedded static key-spec table; it does not query Redis’s command metadata.

Use a supported known command shape, or use the underlying client with an explicitly generated key when the wrapper cannot safely identify key positions.

---

## **13.5 Namespaced key is too long**

The wrapper throws:

```txt
Code: REDIS_KEY_TOO_LONG
Message: Redis namespaced key exceeds <limit> bytes.
```

Inspect:

```js
error.details.bytes
error.details.maxKeyBytes
error.details.prefix
error.details.tenant
```

Reduce the prefix/key size or deliberately raise `maxKeyBytes`.

---

## **13.6 JSON codec rejects `OK`**

`RedisCodecClient.sendCommand()` decodes every scalar result by default.

With the JSON codec, a status reply such as:

```txt
OK
```

is not valid JSON.

Use the dedicated `set()`/`hset()` methods, which return raw Redis replies, or disable result decoding:

```js
await typed.sendCommand(
  [
    'SET',
    'key',
    '"value"',
  ],
  {
    decode: false,
  },
);
```

---

## **13.7 Tracking cache never invalidates**

Automatic server-assisted invalidation requires a matching configuration and read path:

```txt
protocol = 3
tracking.enabled = true
Redis accepted CLIENT TRACKING
opt-in reads use CLIENT CACHING YES
```

Confirm:

```js
const snapshot =
  redis.snapshot();

console.log({
  declaredCapability:
    snapshot.capabilities.clientTracking,
  protocol:
    snapshot.protocol,
  cache:
    snapshot.trackingCache,
});
```

`capabilities().clientTracking` is configuration-derived. It does not prove Redis accepted tracking.

Set:

```js
tracking: {
  enabled: true,
  required: true,
}
```

when a rejected tracking bootstrap must fail the connection.

---

## **13.8 Same-client write did not invalidate the cache**

The normalized tracking configuration uses:

```txt
NOLOOP
```

by default.

⚠️ **External Redis behavior:** invalidations caused by the same tracking connection can be suppressed.

After same-client writes, explicitly invalidate affected entries:

```js
const cache =
  redis.trackingCache();

await redis.set(
  'profile:42',
  'updated',
);

cache.invalidate(
  'profile:42',
);
```

A separate writer connection can also generate an invalidation for the tracking client.

---

## **13.9 Cache was created while tracking was disabled**

Calling:

```js
redis.trackingCache()
```

always creates local cache state when no cache exists.

It does not enable Redis tracking or change the connection protocol.

Such a cache requires:

* Local TTL.
* Manual invalidation.
* Eviction.
* Explicit clear.

---

## **13.10 Invalidation stopped after `cache.close()`**

`ClientTrackingCache.close()` removes its invalidation listener.

The parent still retains the cache reference when the cache is manually closed, so a later:

```js
redis.trackingCache()
```

returns the same listener-detached object.

Do not manually close the client-owned cache while the client remains active. Let parent-client shutdown own cache cleanup, or create a fresh client.

---

## **13.11 Cached object appears to mutate unexpectedly**

Values are stored and returned by reference.

```js
const value = {
  active: true,
};

cache.set('profile', value);

value.active = false;

console.log(
  cache.get('profile').active,
);
// false
```

Copy mutable objects or Buffers before storage when callers require isolation.

---

## **13.12 Cached `undefined` behaves like a miss**

`undefined` is the cache’s miss sentinel.

A loader returning `undefined` is stored, but `remember()` cannot distinguish the value from a miss on the next read.

Use `null` or an explicit application sentinel when a negative result must be cached.

---

# **14. Scripts, Functions, Streams, and Primitive Problems**

## **14.1 Script call reports `NOSCRIPT`**

`ScriptManager` normally attempts recovery:

```txt
EVALSHA
  └─ NOSCRIPT
       └─ SCRIPT LOAD
            └─ EVALSHA
```

When recovery still fails, possible manager codes include:

```txt
SCRIPT_LOAD_FAILED
SCRIPT_SHA_MISMATCH
SCRIPT_NOSCRIPT
```

Inspect:

```js
redis.scripts.snapshot();
redis.scripts.metrics();
```

Main-connection disconnect calls `scripts.markUnloaded()`, allowing later execution to re-establish loaded-state assumptions.

---

## **14.2 Script rejected with `SCRIPT_CLUSTER_CROSS_SLOT` on standalone Redis**

ScriptManager’s same-slot validation is enabled by default and is local.

It can reject a multi-key script even on the base standalone client.

Use matching hash tags:

```txt
account:{42}:profile
account:{42}:events
```

or disable validation for the deliberate standalone call:

```js
await redis.scripts.call(
  'script-name',
  [
    'first-key',
    'second-key',
  ],
  [],
  {
    validateClusterKeys: false,
  },
);
```

---

## **14.3 Script timed out but Redis state changed**

`SCRIPT_TIMEOUT` is produced by ScriptManager’s outer timeout race.

It does not cancel the underlying Redis command.

Reconcile script effects before retrying.

---

## **14.4 Function call reports an unknown function**

`FunctionManager.call()` does not automatically load a registered library.

Perform registration and loading separately:

```js
redis.functions.register(
  'library',
  source,
);

await redis.functions.load(
  'library',
);

await redis.functions.call(
  'function_name',
  keys,
  args,
);
```

Redis version and Function availability are external behavior.

---

## **14.5 `REDIS_FUNCTION_NOT_REGISTERED`**

`functions.load(name)` requires the library to exist in the local registry.

Confirm:

```js
console.log(
  redis.functions.manifest(),
);
```

Registration on another client or duplicate does not populate this client’s manager.

---

## **14.6 Function administration is denied**

Under the enterprise policy, these subcommands are locally dangerous:

```txt
FUNCTION DELETE
FUNCTION FLUSH
FUNCTION RESTORE
FUNCTION KILL
```

The resulting `REDIS_COMMAND_DENIED` is a command-policy failure, not a Redis Function-manager registry failure.

---

## **14.7 Function manager is closed after reconnecting a closed client**

High-level shutdown calls:

```js
functions.close()
```

A later `connect()` resets main client flags but does not reconstruct the Function manager.

Calls can fail with:

```txt
REDIS_FUNCTION_MANAGER_CLOSED
```

Create a new `RawNodeRedis` instance after complete client shutdown.

---

## **14.8 Stream consumer receives no existing messages**

`streams.process()` creates the group by default with:

```txt
startId = $
```

⚠️ **External Redis behavior:** `$` starts the group at the stream’s current end, so entries already present before group creation are not delivered as new group messages.

Set an appropriate earlier start ID when existing entries must be consumed:

```js
const consumer =
  await redis.streams.process(
    {
      stream: 'events',
      group: 'workers',
      consumer: 'worker-1',
      startId: '0-0',
    },
    handler,
  );
```

---

## **14.9 Stream handler receives ID and data instead of message and context**

In automatic mode:

```txt
handler.length < 2  -> message mode
handler.length >= 2 -> legacy mode
```

A conventional two-argument handler must select message mode explicitly:

```js
const consumer =
  await redis.streams.process(
    {
      stream: 'events',
      group: 'workers',
      consumer: 'worker-1',
      handlerMode: 'message',
    },
    async (
      message,
      context,
    ) => {
      await context.ack();
    },
  );
```

---

## **14.10 Stream message remains pending**

Possible causes:

* `autoAck: false` without `context.ack()`.
* Handler threw or rejected.
* `XACK` failed.
* Dead-letter path did not acknowledge.
* Consumer stopped before acknowledgement.

Inspect:

```js
redis.streams.metrics();
redis.streams.snapshot();
redis.streams.pendingSummary(
  stream,
  group,
);
```

Handler failure intentionally leaves the message pending unless a dead-letter path explicitly acknowledges it.

This supports Redis Streams redelivery semantics; it is not exactly-once processing.

---

## **14.11 Stream handler failure does not stop the loop**

A handler rejection:

* Increments handler failure metrics.
* Emits `message:failed`.
* Leaves the entry pending.
* Allows the consumer loop to continue.

Observe:

```js
redis.streams.on(
  'message:failed',
  (event) => {
    console.error(event);
  },
);

redis.streams.on(
  'loop:error',
  (event) => {
    console.error(event);
  },
);
```

---

## **14.12 External `signal` did not stop a Stream consumer**

`normalizeProcessOptions()` retains the supplied signal, but the current controller does not wire it to its internal `AbortController`.

Use the returned controller:

```js
await consumer.stop({
  drain: true,
  timeoutMs: 5_000,
});
```

or:

```js
consumer.destroy();
```

---

## **14.13 Stream stop hangs or times out**

A currently active `XREADGROUP ... BLOCK ...` command does not receive the controller’s internal abort signal.

Use a finite `blockMs` for bounded stop responsiveness.

A `blockMs` of zero can represent an indefinite Redis block. The controller stop timeout can return before the underlying command actually settles.

Closing the owning connection eventually rejects the read.

---

## **14.14 Hard client disconnect did not stop Stream consumers**

`disconnect()` and `destroy()` do not call `streams.stopAll()`.

Active loops can continue:

* Retrying against the closed client.
* Sleeping on referenced timers.
* Keeping the Node.js process alive.

Stop controllers explicitly or use awaited `client.close()`.

---

## **14.15 Duplicate Stream consumer**

Starting the same:

```txt
stream
group
consumer
```

combination twice rejects with:

```txt
STREAM_CONSUMER_EXISTS
```

Use a distinct consumer name, stop the previous controller, or set `allowDuplicate: true` only when duplicate local loops are intentional.

---

## **14.16 Stream consumer limit reached**

When active controller count reaches `streams.maxConsumers`, `process()` rejects with:

```txt
STREAM_BACKPRESSURE
```

Inspect:

```js
redis.streams.health();
```

Stop unused controllers or deliberately adjust the manager limit.

---

## **14.17 Delayed queue processor receives malformed arguments**

The current `DelayedStreamQueue.process()` wrapper has two integration mismatches:

1. Its two-argument callback is selected as legacy `(id, data)` under automatic Stream handler mode.
2. It reads `message.fields`, while current Stream message objects expose `message.data` and `message.rawFields`.

Use `client.streams.process()` directly for current-source consumer processing.

---

## **14.18 Enterprise lag reports zero unexpectedly**

`EnterpriseStreams.lag()` expects named properties from `XINFO GROUPS`, while `StreamManager.infoGroups()` passes through the raw parser reply.

As a result:

```txt
lag = 0
lastDeliveredId = null
```

can appear even when Redis returned those fields in an alternating array.

Inspect the raw result through:

```js
await redis.streams.infoGroups(
  stream,
);
```

before relying on the facade’s normalized fallback fields.

---

## **14.19 Lock acquisition fails**

A lock attempt that reaches its local deadline throws:

```txt
REDIS_LOCK_NOT_ACQUIRED
```

The default `waitMs` is zero, so an unavailable lock fails after its first acquisition attempt.

Configure a bounded wait when local retrying is intended:

```js
const lease =
  await redis.lock('resource')
    .acquire({
      ttlMs: 10_000,
      waitMs: 2_000,
      retryMs: 50,
    });
```

Redis lock expiration and external protected-resource behavior are external.

---

## **14.20 Lock was lost**

`lease.extend()` returns false and marks the lease lost when the stored value no longer matches.

Auto-renewal failure emits:

```txt
lock:lost
```

```js
redis.on(
  'lock:lost',
  ({
    name,
    fence,
    error,
  }) => {
    console.error({
      name,
      fence,
      error,
    });
  },
);
```

The returned fence must be enforced by the protected resource. The library does not perform that external check.

---

## **14.21 Idempotent handler did not run**

This is the expected duplicate shape:

```js
{
  executed: false,
  duplicate: true,
}
```

It means the `SET ... NX` gate was not acquired.

The helper does not return the first caller’s result to duplicate callers.

---

## **14.22 Denied rate limit reports `retryAfterMs: 0`**

The current Lua script returns the oldest active timestamp for a denied request without adding the window duration.

The wrapper then calculates:

```js
Math.max(
  0,
  resetAt - now,
)
```

Do not treat the current denied `resetAt` or `retryAfterMs` as an exact retry time.

---

# **15. Drain, Close, and Process-Liveness Problems**

## **15.1 `drain()` timed out**

High-level drain waits for:

1. Main connection write-batch drain.
2. Empty committed pending FIFO.

It does not wait for:

* Offline-queued commands.
* Publisher writes.
* Role-pool commands.
* Pub/Sub handlers.
* Stream handlers.
* JSON workers.
* Tracking-cache loaders.

Inspect:

```js
const snapshot =
  redis.snapshot();

console.log({
  pending:
    snapshot.pending,
  needDrain:
    snapshot.connection.needDrain,
  writeBatchParts:
    snapshot.connection.writeBatchParts,
  writeBatchBytes:
    snapshot.connection.writeBatchBytes,
  offlineQueueLength:
    snapshot.connection.offlineQueueLength,
});
```

Stop new application command admission before draining. Otherwise new commands can keep the pending count nonzero.

---

## **15.2 Drain succeeded but an offline command was rejected during close**

Offline commands are not in the committed pending FIFO.

A graceful high-level drain can succeed while offline entries remain.

The later low-level connection close rejects those envelopes as:

```txt
REDIS_CONNECTION_CLOSED
delivery = not_written
```

A successful drain means local main write/pending structures became empty. It does not mean every previously accepted offline command was eventually sent.

---

## **15.3 Drain succeeded during a disconnect**

On main disconnect, the client rejects pending tickets and emits `pending:empty` before forwarding the high-level `disconnect` event.

A drain waiting on both events can resolve from `pending:empty` before observing `disconnect`.

Do not interpret `true` from `drain()` as proof that every command received a normal Redis reply.

---

## **15.4 `close({ timeoutMs: 0 })` did not disable timeouts**

`close()` chooses its timeout through an `||` expression.

A numeric zero falls through to the configured or built-in value.

Calling `drain({ timeoutMs: 0 })` directly does disable its timers, but `close({ timeoutMs: 0 })` does not establish an unlimited complete shutdown.

---

## **15.5 `close()` exceeded its timeout**

The close timeout is reused by several sequential stages. It is not one wall-clock deadline for the complete operation.

Stages can include:

```txt
Stream controller stopping
main drain
Pub/Sub connection close
JSON pool close
publisher close
main connection close
```

Role-pool close uses its own resource cleanup behavior.

Total close duration can exceed the supplied value.

---

## **15.6 A second `close()` call resolved before shutdown completed**

The client does not retain one shared close Promise.

When `_closing` is already true, another `close()` call returns immediately.

Coordinate through one application-owned Promise:

```js
let shutdownPromise = null;

function closeRedis() {
  shutdownPromise ??=
    redis.close({
      drain: true,
      timeoutMs: 15_000,
    });

  return shutdownPromise;
}

await closeRedis();
```

The `_closing` flag is also set only after `streams.stopAll()` finishes, so overlapping calls started during that initial stage can both pass the entry guard.

---

## **15.7 Process remains alive**

Check every resource category:

| Resource                 | How it is created                                        | Cleanup                                       |
| ------------------------ | -------------------------------------------------------- | --------------------------------------------- |
| Main socket              | Client connection                                        | Await `redis.close()`                         |
| Publisher socket         | `publisher.enabled`                                      | Parent close                                  |
| Subscriber sockets       | First subscription per local pool slot                   | Unsubscribe and parent close                  |
| Role clients             | First acquisition per pool demand                        | Release leases and parent close               |
| Manual duplicates        | `duplicate()`, `subscriberClient()`, `publisherClient()` | Close each duplicate                          |
| JSON stringify workers   | First selected offload                                   | Parent close                                  |
| Pub/Sub JSON workers     | First qualifying large JSON message                      | Pub/Sub/parent close                          |
| Stream loops and timers  | `streams.process()`                                      | Stop controllers or use parent graceful close |
| Lock auto-renew interval | `autoRenew` lease                                        | Release lease; interval is unreferenced       |
| Tracking listener/cache  | Tracking cache creation                                  | Parent close                                  |

Inspect:

```js
console.log({
  client:
    redis.snapshot(),
  streams:
    redis.streams.health(),
  pubsub:
    redis.pubsub.health(),
});
```

---

## **15.8 Hard disconnect returned while cleanup continued**

`disconnect()`:

* Starts role-pool close Promises without awaiting them.
* Destroys worker pools without awaiting every worker termination Promise.
* Does not stop Stream consumers.

Its synchronous return is not proof that every delegated resource has terminated.

Use awaited `close()` for orderly application shutdown.

---

## **15.9 Client reconnected after close but features remained broken**

`connect()` resets high-level closed/destroyed/closing flags and reconnects the existing main connection.

It does not reconstruct:

* The removed publisher.
* The closed Pub/Sub manager.
* The closed Function manager.
* Previous role pools.
* The old tracking cache.
* The old JSON worker pool.

Treat complete `close()`, `disconnect()`, or `destroy()` as terminal for application ownership. Construct a new client for a new complete lifecycle.

---

## **15.10 `quit()` did not return Redis’s reply**

`quit()`:

1. Sends `QUIT` only when the main connection is ready.
2. Does not expose the command reply.
3. Runs `close({ timeoutMs: 1000 })` in `finally`.
4. Resolves with `undefined`.

When not ready, it skips the Redis command and proceeds directly to local close.

---

# **16. Timeout and Cancellation Matrix**

Several timeout APIs report a local deadline without canceling underlying work.

| Operation                               | Timeout/abort stops caller wait? |                                                                   Cancels underlying work? |
| --------------------------------------- | -------------------------------: | -----------------------------------------------------------------------------------------: |
| `connectAsync()`                        |                              Yes |                                                                                         No |
| Direct command ticket before commitment |                              Yes |                                                            Envelope expires before writing |
| Direct command ticket after commitment  |                              Yes |                                                                No; reply is consumed later |
| Pipeline ticket                         |                              Yes |                                                        No; other pipeline tickets continue |
| `TransactionChain.exec()` timeout       |                              Yes |                                                No; submitted transaction commands continue |
| ScriptManager timeout                   |                              Yes |                                                     No; underlying Redis command continues |
| `publishJSON()` worker timeout          |                Yes at pool level | Does not stop already running worker computation; compatibility fallback can still publish |
| Pub/Sub handler timeout                 |     Yes for scheduler accounting |                                                              No; handler Promise continues |
| Stream controller stop timeout          |        Yes for local wait stages |                                     Does not directly cancel an active Redis blocking read |
| `drain()` timeout                       |                              Yes |                                              Does not itself cancel pending Redis commands |
| `close()` signal                        |    Aborts graceful drain attempt |                                              Does not cancel the remaining shutdown stages |

This distinction explains many incidents where an Error was observed but Redis or application state changed later.

---

# **17. Observability and Diagnostic Confusion**

## **17.1 `lastError` does not show the latest command failure**

The basic `lastError` field is updated only by paths that call `_recordError()`.

A Redis Error reply increments error metrics but does not update the basic `lastError` in the current reply branch.

Use:

* The actual command rejection.
* Error listeners.
* Flight records.
* Connection health.
* Manager snapshots.

Do not treat `metrics().lastError` as a complete error history.

---

## **17.2 `pubsubMessages` remains zero**

The basic client metric contains:

```txt
pubsubMessages
```

but the current Pub/Sub integration does not increment it.

Use:

```js
redis.pubsub
  .snapshot()
  .stats;
```

---

## **17.3 `resetMetrics()` did not reset everything**

`resetMetrics()` resets only the basic client metric record.

It does not reset:

* Labeled observability metrics.
* Flight records.
* Connection metrics.
* Pool metrics.
* Pub/Sub statistics.
* Stream metrics.
* Cache metrics.
* Worker-pool metrics.
* Protocol-demultiplexer metrics.

Clear diagnostics separately:

```js
redis
  .diagnostics()
  .clear();
```

Use each subsystem’s reset method where one exists.

---

## **17.4 Prometheus output omits expected fields**

`prometheus()` formats only internal labeled `RedisMetrics` series.

It does not automatically export every field from:

```txt
metrics()
snapshot().connection
role pools
Pub/Sub
Streams
tracking cache
JSON workers
```

Read those snapshots separately and expose selected fields through application instrumentation when required.

---

## **17.5 Tombstone gauges remain nonzero after recovery**

The labeled tombstone gauges are updated while tombstones exist.

When none remain, the current check returns before explicitly resetting those gauges to zero.

Use live:

```js
redis.health()
  .probes
  .pressure
```

or pending-queue state rather than relying solely on the previous labeled gauge value.

---

# **18. Incident Recovery Guidance**

## **18.1 Safe local retry candidates**

A retry is locally non-ambiguous when:

```txt
delivery = not_admitted
or
delivery = not_written
```

The application must still ensure that repeating the requested operation is semantically valid.

## **18.2 Reconcile before retrying**

Reconcile application state first when:

```txt
ambiguous = true
delivery = committed
delivery = possibly_written
delivery = written_reply_missing
```

This is especially important for:

```txt
INCR
XADD
PUBLISH
SPUBLISH
EVAL
EVALSHA
FCALL
non-repeat-safe transaction handlers
external side effects
```

## **18.3 Replace the client after reply-alignment corruption**

Construct a new client after unexplained:

```txt
pending:underflow
raw main-connection Pub/Sub mode
MONITOR mode on a shared connection
CLIENT REPLY manipulation
protocol corruption
```

A normal reconnect resets the parser and socket but does not reverse every high-level resource or application assumption.

## **18.4 Preserve evidence before hard reset**

Capture at least:

```txt
Error fields
client status
connection status
offline queue count and bytes
write batch count and bytes
committed pending count
focused pressure
pool active/waiter counts
protocol metrics
recent diagnostics
Pub/Sub and Stream manager state
```

Do not export raw credentials, command payloads, Function source, Lua source, or unfiltered context data with the incident report.

---

# **19. Confirmed Troubleshooting Limitations**

## **19.1 No active server probe is performed by `health()`**

Health uses local client state. It does not send `PING`.

## **19.2 Capability flags are configuration-derived**

They do not prove that Redis supports or authorized the feature.

## **19.3 No high-level main-connection reset API exists**

The main connection object exposes lower-level lifecycle methods, but it is visible implementation state rather than the preferred stable orchestration surface.

For corrupted shared connection state, close and replace the client.

## **19.4 Caller timeouts are not universal cancellation**

Command, transaction, script, worker, handler, Stream, and shutdown deadlines have different scopes.

## **19.5 No general partial-pipeline result exists after rejection**

Detailed pipeline results are returned only after all ticket Promises resolve successfully.

## **19.6 Pub/Sub readiness is one-shot**

It does not expose a new readiness Promise after every reconnect.

## **19.7 Dedicated publishing cannot expose Redis acknowledgement**

`CLIENT REPLY OFF` and ticketless writing intentionally remove that evidence.

## **19.8 Tracking cache does not intercept ordinary reads and writes**

Use its explicit APIs and manual invalidation where required.

## **19.9 Hard disconnect is not complete awaited cleanup**

Role clients, workers, and Stream loops can outlive the synchronous method return.

## **19.10 Closed clients are not fully reusable**

A fresh client is required for a complete reconstructed lifecycle.

---

# **20. Chapter Summary**

Use the Error’s transport fields before changing configuration:

```txt
not_admitted
queued_offline
admitted
committed
not_written
possibly_written
written_reply_missing
reply_received
```

The most important troubleshooting rules are:

```txt
lazyConnect does not connect on the first command.

connectAsync timeout or abort does not cancel the connection lifecycle.

Offline commands are not counted as committed pending commands.

A timeout after commitment creates an ambiguous tombstone.

Late replies are consumed to preserve FIFO alignment.

Unexplained pending underflow means reply ownership can no longer be trusted.

Pipelines do not isolate blocking commands.

Pipeline rejection does not cancel remaining ticket processing.

EXEC null is a WATCH conflict, not a transport failure.

publishFast false is local transport state, not a Redis acknowledgement.

Publisher-routed publish returns synthetic -1.

Subscription calls require handle.ready() for initial acknowledgement.

Subscription handles need their own error listeners.

Pub/Sub handler and JSON worker timeouts do not cancel underlying work.

Exact JSON overflow "reject" is required to prevent compatibility fallback.

Tracking-cache invalidation requires RESP3 tracking and an eligible read path.

Stream handlers can leave messages pending after failure.

Hard disconnect does not stop Stream consumers or await all delegated cleanup.

A fully closed client should be replaced rather than reused.
```

Reply: “Begin Chapter 19” to continue.
