# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 8 — Publishing, Dedicated Publisher Connection, and Sharded Publishing**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/commands/metadata.js`, `src/redis/security/redaction.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` provides three distinct publishing paths:

1. **Acknowledged `PUBLISH` on the main connection**, using the ordinary command-ticket and pending-reply lifecycle.
2. **Immediate-return `PUBLISH` on an optional dedicated publisher connection**, with no per-command reply correlation.
3. **`SPUBLISH` on the main command connection** for Redis sharded Pub/Sub.

These paths intentionally expose different return values and delivery evidence. Main-connection publishing waits for a Redis reply. Dedicated publishing returns only a local boolean and can suppress Redis replies through `CLIENT REPLY OFF`. When `publish()` is configured to use that dedicated connection, it returns the synthetic value `-1` rather than Redis’s subscriber count.

---

# **2. What Problem Does the Publishing Layer Solve?**

Publishing has different operational requirements from ordinary request/reply commands.

## **2.1 Challenge 1 — Some callers require Redis’s reply**

A normal `PUBLISH` command produces a Redis-controlled reply. Applications may require that reply to distinguish:

* A successfully parsed Redis response.
* A Redis server error.
* A local timeout.
* A connection loss before the reply.
* A command that was never admitted.

The main `publish()` path uses a normal command ticket and returns a Promise for the parsed Redis reply.

## **2.2 Challenge 2 — Reply traffic and pending tickets add per-publish state**

An acknowledged publish requires:

* A `CommandTicket`.
* One pending FIFO position.
* Reply parsing.
* Promise settlement.
* Timeout and disconnect handling.

For workloads that deliberately do not require Redis’s subscriber-count reply, `RawNodeRedis` can create a second connection and write `PUBLISH` frames without creating command tickets.

## **2.3 Challenge 3 — Immediate socket admission is not delivery confirmation**

A dedicated publisher write can be:

* Accepted into the online write batch.
* Retained in the offline queue.
* Rejected because the connection is closed.
* Delayed by socket backpressure.

A single boolean cannot represent all those outcomes precisely. The dedicated publishing API therefore exposes a local transport indicator, not a Redis acknowledgement.

## **2.4 Challenge 4 — Binary publishing should avoid unnecessary whole-command concatenation**

The canonical encoder provides a specialized `PUBLISH` path that:

* Reuses a fixed command prefix.
* Caches encoded channel packets.
* Preserves Buffer payload bytes.
* Returns a `Buffer[]` for connection batching.

Both acknowledged and dedicated `PUBLISH` use this encoder.

## **2.5 Challenge 5 — Sharded Pub/Sub uses a different Redis command**

`SPUBLISH` is not routed through the dedicated `PUBLISH` connection. The base client sends it through `sendCommand()` on the main connection so it receives normal command-ticket, timeout, error, and reply behavior.

## **2.6 Challenge 6 — Publisher lifecycle must be independent from main readiness**

The optional publisher has its own:

* `RedisConnection`.
* Socket.
* Bootstrap sequence.
* Offline queue.
* Write batch.
* Backpressure state.
* Reconnect timer.
* Error events.

The main connection can be ready while the publisher is still connecting or reconnecting.

---

# **3. Publishing Surface Overview**

| Member                                | Classification                       | Connection path                                                |            Redis reply correlated? | Return                                                     |
| ------------------------------------- | ------------------------------------ | -------------------------------------------------------------- | ---------------------------------: | ---------------------------------------------------------- |
| `publish(channel, message)`           | Public instance API                  | Main connection by default; optional publisher when configured | Main path: yes; publisher path: no | Promise resolving to parsed Redis result or synthetic `-1` |
| `publishFast(channel, message)`       | Public instance API                  | Dedicated publisher only                                       |                                 No | Immediate boolean                                          |
| `publishBuffer(channel, buffer)`      | Public instance API                  | Same routing as `publish()`                                    |           Depends on selected path | Promise                                                    |
| `spublish(channel, message, options)` | Public instance API                  | Main command connection                                        |                                Yes | Command Promise                                            |
| `publishJSONRaw(channel, json)`       | Public instance API                  | Same routing as `publish()`                                    |           Depends on selected path | Promise                                                    |
| `publisher`                           | Visible but unstable property        | Optional low-level `RedisConnection`                           |   No high-level ticket integration | `RedisConnection` or `null`                                |
| `options.publisher`                   | Normalized constructor configuration | Controls publisher construction and routing                    |                                  — | Stored configuration object                                |

`publishJSON()` performs additional serialization policy before reaching `publish()`. Its worker-thread and synchronous stringify paths are outside this chapter’s scope.

---

# **4. Publishing Paths: Mental Model**

```txt
publish(channel, message)
        │
        ├─ publisher.useForPublish === true
        │  and publisher object exists?
        │
        │        yes
        │         │
        │         ▼
        │   publishFast(channel, message)
        │         │
        │         ├─► optimized PUBLISH encoder
        │         ├─► publisher.write(Buffer[])
        │         ├─► no CommandTicket
        │         ├─► no pending reply position
        │         └─► publish() resolves with synthetic -1
        │
        │        publishFast throws?
        │         ├─ fallbackToMain=true  ─► main path
        │         └─ fallbackToMain=false ─► rejected Promise
        │
        └─ main path
                 │
                 ├─► optimized PUBLISH encoder
                 ├─► create CommandTicket
                 ├─► create CommandEnvelope
                 ├─► RedisConnection.submit()
                 ├─► commit into pendingQueue
                 ├─► write PUBLISH
                 └─► consume Redis reply
                          │
                          ├─► resolve Promise
                          └─► reject Promise

spublish(channel, message, options)
        │
        └─► sendCommand(['SPUBLISH', channel, message], options)
                 │
                 └─► normal main-connection command lifecycle
```

> **Critical distinction**
>
> `publishFast()` returning `true` is not equivalent to receiving a Redis reply.
> `publish()` returning `-1` is not Redis’s subscriber count.

---

# **5. Publisher Configuration**

The constructor receives normalized publisher configuration from `normalizeRedisOptions()`.

## **5.1 Accepted forms**

| Input                                  | Normalized effect                                             |
| -------------------------------------- | ------------------------------------------------------------- |
| Omitted, `false`, or a non-plain value | Publisher disabled                                            |
| `true`                                 | Publisher enabled with `replyOff: true` and `writeOnly: true` |
| Plain object                           | Preserves object fields and computes publisher booleans       |

## **5.2 Publisher option matrix**

| Option                      | Type                    |                     Computed default | Consumer                    | Meaning                                                             |
| --------------------------- | ----------------------- | -----------------------------------: | --------------------------- | ------------------------------------------------------------------- |
| `publisher.enabled`         | Boolean                 |                              `false` | `RawNodeRedis` constructor  | Creates the dedicated publisher connection only when exactly `true` |
| `publisher.useForPublish`   | Boolean                 |                              `false` | `publish()`                 | Routes ordinary `publish()` calls through `publishFast()`           |
| `publisher.replyOff`        | Boolean                 |                               `true` | Publisher `RedisConnection` | Requests `CLIENT REPLY OFF` after normal bootstrap                  |
| `publisher.writeOnly`       | Boolean                 |                               `true` | Publisher `RedisConnection` | Removes the parser after bootstrap                                  |
| `publisher.fallbackToMain`  | Boolean                 |                               `true` | `publish()`                 | Uses the main connection when `publishFast()` throws                |
| `publisher.name`            | String-compatible value |   Inherits the top-level client name | Constructor                 | Dedicated publisher client name                                     |
| `publisher.maxOfflineQueue` | Number                  | Inherits top-level `maxOfflineQueue` | Publisher `RedisConnection` | Overrides the publisher’s offline envelope count limit              |

`publisher: true` creates the dedicated connection but leaves:

```txt
useForPublish = false
```

Normal `publish()` calls therefore continue using the main connection unless `useForPublish` is explicitly enabled.

## **5.3 Derived connection options**

When enabled, the constructor copies the normalized client options and applies:

```txt
role = "publisher"
writeOnly = publisher.writeOnly !== false
clientReplyOff = publisher.replyOff !== false
name/clientName = publisher.name or inherited client name
maxOfflineQueue = nested override, when supplied
```

All other transport configuration is inherited from the top-level client options. This can include:

* Endpoint.
* TLS configuration.
* Authentication fields.
* Selected database.
* Bootstrap settings.
* Reconnect behavior.
* Queue byte limits.
* Write batching.
* Timer behavior.

Only nested `publisher.maxOfflineQueue` receives a publisher-specific transport override in `client.js`. Other queue and reconnect options must come from the shared top-level configuration.

## **5.4 Resource impact**

Enabling the publisher creates:

```txt
1 main RedisConnection
+ 1 publisher RedisConnection
```

Under the default top-level connection policy:

```txt
autoConnect = true
lazyConnect = false
```

both connection attempts begin during client initialization. The publisher connection is started before the main connection.

There is no independent nested publisher auto-connect option.

---

# **6. Dedicated Publisher Lifecycle**

## **6.1 Bootstrap flow**

```txt
publisher RedisConnection
        │
        ▼
TCP or TLS connection
        │
        ▼
normal configured bootstrap
HELLO / AUTH / SETNAME / SELECT /
SETINFO / tracking / custom commands
as applicable
        │
        ▼
clientReplyOff === true?
        │
        └─► write CLIENT REPLY OFF
        │
        ▼
writeOnly === true?
        │
        └─► remove parser
        │
        ▼
publisher status = ready
        │
        ├─► emit publisher:ready
        └─► flush publisher offline queue
```

The publisher completes the ordinary configured bootstrap before entering its reply-suppressed or write-only state.

## **6.2 `CLIENT REPLY OFF` is written without awaiting acknowledgement**

When `clientReplyOff` is enabled, `RedisConnection` writes the pre-encoded command:

```txt
CLIENT REPLY OFF
```

and then proceeds to ready state.

It does not await or expose a Redis reply for that command.

> **Readiness boundary**
>
> `publisher:ready` confirms that the publisher’s normal bootstrap completed and the `CLIENT REPLY OFF` frame was written locally. It does not independently prove that Redis acknowledged or accepted reply suppression.

## **6.3 Reply suppression and parser removal are separate settings**

| Setting            | Executable effect                                   |
| ------------------ | --------------------------------------------------- |
| `replyOff: true`   | Writes `CLIENT REPLY OFF` after bootstrap           |
| `writeOnly: true`  | Sets the publisher parser to `null` after bootstrap |
| `replyOff: false`  | Does not issue `CLIENT REPLY OFF`                   |
| `writeOnly: false` | Keeps the parser active                             |

Regardless of these settings:

* `publishFast()` creates no `CommandTicket`.
* No publisher reply is correlated to a caller Promise.
* `publish()` returns `-1` when it routes through the publisher.
* Disabling reply suppression does not turn `publishFast()` into an acknowledged API.

When the parser is removed, incoming data is counted as write-only drained bytes and is not parsed.

## **6.4 Main readiness and publisher readiness are independent**

`connect()` starts both existing connections.

`connectAsync()` waits only for the main client’s `ready` event. It does not wait for:

```txt
publisher:ready
```

The following can therefore be true simultaneously:

```txt
client.isReady() === true
publisher is still connecting
```

Applications that require the publisher to be ready before publishing must observe `publisher:ready` separately.

## **6.5 Reconnect behavior**

The publisher inherits the top-level connection’s automatic reconnect configuration.

On reconnect, the publisher:

1. Creates a new parser for bootstrap.
2. Repeats its configured bootstrap.
3. Reissues `CLIENT REPLY OFF` when enabled.
4. Removes the parser again when write-only mode is enabled.
5. Emits another `publisher:ready`.

Publisher reconnects do not change `RawNodeRedis.status`.

---

# **7. `publish()`**

## **7.1 Signature**

```js
publish(channel, message): Promise<unknown>
```

| Parameter | Accepted behavior                                     | Required | Meaning                |
| --------- | ----------------------------------------------------- | -------: | ---------------------- |
| `channel` | Any value supported by the canonical publish encoder  |      Yes | Redis channel argument |
| `message` | Any value supported by the encoder except `undefined` |      Yes | Payload to publish     |

`publish()` has no command-options parameter.

It does not accept a per-call:

```txt
timeoutMs
signal
dedicated
role
```

The acknowledged main path uses the client’s configured default command timeout.

## **7.2 Default main-connection path**

Unless `publisher.useForPublish` is enabled and an active publisher object exists, `publish()`:

1. Encodes `PUBLISH` with the specialized encoder.
2. Increments publish-attempt metrics.
3. Creates a normal command ticket through `_sendEncoded()`.
4. Submits the command through the main connection.
5. Waits for the matching Redis reply.

The ticket receives `PUBLISH` metadata, including the current static classification:

```txt
retryClass = non-idempotent-write
```

## **7.3 Dedicated-publisher path**

When:

```txt
publisher.useForPublish === true
and
client.publisher is not null
```

`publish()` calls `publishFast()`.

When `publishFast()` does not throw, `publish()` resolves with:

```js
-1
```

It ignores whether `publishFast()` returned `true` or `false`.

## **7.4 Return behavior**

| Selected path                             | Promise result                                  |
| ----------------------------------------- | ----------------------------------------------- |
| Main connection                           | Parsed Redis reply                              |
| Dedicated publisher                       | Synthetic `-1`                                  |
| Fast path throws and fallback is disabled | Rejected Promise containing the original error  |
| Fast path throws and fallback is enabled  | Result of a new main-connection publish attempt |

## **7.5 Request/reply separation — main path**

| Layer                  | Behavior                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | RESP-encoded `PUBLISH <channel> <message>` through the main connection                                        |
| Redis normally replies | ⚠️ **External Redis behavior:** ordinarily an integer describing recipients                                   |
| RawNode Redis exposes  | Parsed Redis reply, normally a JavaScript number when the integer is within the parser’s supported safe range |

A Redis reply is evidence that Redis processed the command and returned a result. It is not an acknowledgement that subscriber handlers completed application-level processing.

## **7.6 Request/reply separation — dedicated path**

| Layer                  | Behavior                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------- |
| RawNode Redis sends    | RESP-encoded `PUBLISH <channel> <message>` through the dedicated publisher connection |
| Redis normally replies | ⚠️ **External Redis behavior:** ordinarily an integer unless replies were disabled    |
| RawNode Redis exposes  | Synthetic `-1`; any Redis reply is not correlated to the caller                       |

## **7.7 Default timeout behavior**

The main path calls `_sendEncoded()` with no per-call options. Its timeout is therefore:

```js
this.options.timeouts?.defaultMs ?? 0
```

Current profile defaults are:

| Profile      | Main `publish()` command timeout |
| ------------ | -------------------------------: |
| `compat`     |                   `0` — disabled |
| `enterprise` |                         `5000ms` |

A timeout after command commitment can be ambiguous. Redis may still have published the message.

## **7.8 Policy and redaction behavior**

The optimized `publish()` path does not call `assertCommandAllowed()`.

It supplies this diagnostic preview directly:

```js
['PUBLISH', channel, '[redacted]']
```

The payload is therefore redacted in the main publish ticket even when general command-event redaction was disabled.

The channel remains visible in diagnostics.

---

# **8. `publishFast()`**

## **8.1 Signature**

```js
publishFast(channel, message): boolean
```

`publishFast()` is synchronous.

It:

1. Requires an existing publisher object.
2. Encodes a `PUBLISH` command.
3. Calls `publisher.write(parts)`.
4. Increments publisher-attempt metrics.
5. Emits the `publish` event.
6. Returns the connection write boolean.

## **8.2 No command ticket**

The underlying compatibility write path creates:

```js
new CommandEnvelope(chunks, [], {
  commandCount: 0,
  atomic: true,
});
```

The envelope has no tickets.

Consequently, `publishFast()` has:

* No Promise.
* No command timeout.
* No `AbortSignal`.
* No pending-reply FIFO position.
* No Redis error reply delivered to the caller.
* No per-command late-reply or ambiguity metadata.
* No per-publish completion event.

## **8.3 Boolean return semantics**

The current `RedisConnection.write()` contract returns `true` only when:

```txt
the envelope was accepted
and
it was not queued offline
and
the connection was not currently in drain-required state
```

| Return  | Source-backed meaning                                                          |
| ------- | ------------------------------------------------------------------------------ |
| `true`  | Accepted into the online transport path and not currently marked backpressured |
| `false` | Offline-queued, rejected, or currently backpressured                           |

> **Not a delivery acknowledgement**
>
> `true` does not prove that Redis received, executed, or delivered the message.
> `false` does not prove that the message was discarded: it may have been retained in the offline queue for later writing.

The write batch can also encounter backpressure after `publishFast()` has already returned `true`, because small envelopes can be flushed on a later `process.nextTick()`.

## **8.4 Publisher readiness is not checked**

The method checks:

```js
if (!this.publisher)
```

It does not call:

```js
this.publisher.isReady()
```

A configured but not-yet-ready publisher can therefore:

* Accept the envelope into its offline queue.
* Return `false`.
* Publish it later after readiness.

## **8.5 Request/reply separation**

| Layer                  | Behavior                                                                        |
| ---------------------- | ------------------------------------------------------------------------------- |
| RawNode Redis sends    | Optimized `PUBLISH <channel> <message>` encoding through `publisher.write()`    |
| Redis normally replies | ⚠️ **External Redis behavior:** normally an integer unless replies are disabled |
| RawNode Redis exposes  | Immediate boolean from local connection admission/backpressure state            |

## **8.6 Metrics and event behavior**

After `publisher.write()` returns, the method increments:

```txt
publisherWrites
publishes
publishBytes
```

These counters increment even when the returned boolean is `false`.

It then emits:

```js
publish
```

with:

```js
{
  channel,
  fast: true,
  bytes,
  backpressured,
}
```

`backpressured` is calculated as:

```js
ok === false
```

> **Field-semantics note**
>
> The `backpressured` field is true for every false write result. A false result can mean offline queueing or rejection as well as actual socket backpressure.

## **8.7 Synchronous errors**

`publishFast()` can throw synchronously.

The caller must use `try/catch`:

```js
try {
  const acceptedNow = redis.publishFast('events', 'changed');
  console.log({ acceptedNow });
} catch (error) {
  console.error(error);
}
```

---

# **9. `publishBuffer()`**

## **9.1 Signature**

```js
publishBuffer(channel, buffer): Promise<unknown>
```

The method requires:

```js
Buffer.isBuffer(buffer) === true
```

A `Uint8Array` is not accepted by `publishBuffer()`, although the more general `publish()` encoder can process typed-array views.

## **9.2 Behavior**

A valid Buffer is passed to:

```js
this.publish(channel, buffer)
```

It therefore inherits all routing and return behavior from `publish()`.

| Routing mode                      | Result                         |
| --------------------------------- | ------------------------------ |
| Main connection                   | Promise for parsed Redis reply |
| Dedicated publisher               | Promise resolving to `-1`      |
| Fast-path exception with fallback | Main-path result or rejection  |

## **9.3 Invalid input**

A non-Buffer returns a rejected Promise containing:

```txt
Class: RawNodeRedisError
Code: REDIS_COMMAND_INVALID
Message: publishBuffer(channel, buffer) expects a Buffer.
Command: PUBLISH
```

It does not throw synchronously.

## **9.4 Buffer ownership**

The optimized encoder retains the payload Buffer as one of its encoded parts.

Do not mutate the Buffer while the operation can still be queued or written.

For an acknowledged main publish, waiting for the returned Promise ensures that the command’s reply position has settled.

For `publishFast()`, no per-command completion signal exists. Treat a submitted payload Buffer as immutable, or pass a defensive copy when later mutation is required.

---

# **10. `spublish()`**

## **10.1 Signature**

```js
spublish(
  channel,
  message,
  options = {},
): Promise<unknown>
```

`spublish()` delegates to:

```js
this.sendCommand(
  ['SPUBLISH', channel, message],
  options,
);
```

## **10.2 Connection path**

The base `RawNodeRedis` implementation always uses the normal main command path.

It does not:

* Use the dedicated publisher.
* Use the optimized `PUBLISH` encoder.
* Return `-1`.
* Emit the dedicated `publish` event.
* Increment `publisherWrites`.
* Increment the specialized `publishes` or `publishBytes` client counters.

It does increment normal command metrics when the ticket commits and settles.

## **10.3 Dispatch options**

Because it uses `sendCommand()`, `spublish()` supports command options such as:

```txt
timeoutMs
signal
commandName
```

`SPUBLISH` is statically classified as:

```txt
non-idempotent-write
```

Ticket-related failures can therefore carry:

```txt
retryClass = non-idempotent-write
```

## **10.4 Policy and redaction**

`spublish()` passes through the ordinary command-policy path.

The current redaction helper recognizes `SPUBLISH` and replaces its payload in event previews when command-event redaction is enabled.

When:

```js
observability: {
  redact: false,
}
```

the ordinary `sendCommand()` preview can contain the original payload.

## **10.5 Request/reply separation**

| Layer                  | Behavior                                                                         |
| ---------------------- | -------------------------------------------------------------------------------- |
| RawNode Redis sends    | Generic RESP-encoded `SPUBLISH <channel> <message>` through the main connection  |
| Redis normally replies | ⚠️ **External Redis behavior:** command-specific integer result or a Redis error |
| RawNode Redis exposes  | Parsed reply or a rejected command Promise                                       |

## **10.6 Protocol and server support**

`RawNodeRedis.capabilities()` reports:

```js
shardedPubSub: this.options.protocol === 3
```

That value is derived from client configuration.

`spublish()` itself does not:

* Check `options.protocol`.
* Query the Redis server version.
* Verify sharded Pub/Sub support.
* Reject locally when protocol is RESP2.

The Redis server controls whether `SPUBLISH` is accepted.

> **Base-client routing boundary**
>
> `src/redis/client.js` does not route `SPUBLISH` by channel or Redis Cluster slot. This base class sends the command on its standalone main connection.

---

# **11. `publishJSONRaw()` Boundary**

## **11.1 Signature**

```js
publishJSONRaw(channel, json): Promise<unknown>
```

Executable behavior is:

```js
return this.publish(channel, json);
```

The method performs no:

* `JSON.stringify()`.
* JSON validation.
* UTF-8 validation.
* Type restriction.
* Worker-thread operation.
* JSON-specific error conversion.

Although its source comment describes an existing JSON string or UTF-8 Buffer, the method itself accepts any value supported by `publish()`.

> **Code/comment boundary**
>
> The method name and comment describe caller intent. Executable code does not verify that the payload contains valid JSON.

Its acknowledgement and `-1` behavior are exactly the same as `publish()`.

---

# **12. Path Selection and Fallback Rules**

The complete `publish()` routing logic is:

| `useForPublish` | Publisher object exists? | `publishFast()` outcome | `fallbackToMain` | Effective path and result                        |
| --------------: | -----------------------: | ----------------------- | ---------------: | ------------------------------------------------ |
|         `false` |                      Any | Not called              |              Any | Main connection                                  |
|          `true` |                       No | Not called              |              Any | Main connection                                  |
|          `true` |                      Yes | Returns `true`          |              Any | Dedicated publisher; Promise resolves `-1`       |
|          `true` |                      Yes | Returns `false`         |              Any | Dedicated publisher; Promise still resolves `-1` |
|          `true` |                      Yes | Throws                  |           `true` | Main connection is attempted                     |
|          `true` |                      Yes | Throws                  |          `false` | Promise rejects with the original error          |

> **Fallback boundary**
>
> `fallbackToMain` handles exceptions thrown by `publishFast()`. It does not trigger when the publisher write returns `false`.

A false write can represent:

* Offline queueing.
* Backpressure.
* Rejection.

`publish()` does not inspect or distinguish those cases before returning `-1`.

---

# **13. Optimized `PUBLISH` Encoding**

`client.js` imports publish encoders from:

```txt
src/redis/utils/encoders.js
```

That file is a compatibility re-export. The canonical implementation is:

```txt
src/redis/core/encoders.js
```

## **13.1 Encoded part shape**

`encodePublishBuffer()` returns:

```txt
[
  fixed PUBLISH array/command prefix,
  encoded channel packet,
  encoded payload bulk header,
  payload Buffer,
  CRLF,
]
```

Conceptually:

```txt
*3\r\n
$7\r\nPUBLISH\r\n
$<channel-bytes>\r\n<channel>\r\n
$<payload-bytes>\r\n<payload>\r\n
```

The optimized path does not concatenate the entire command into one Buffer.

## **13.2 Channel caches**

| Channel input         | Cache behavior                                                             |
| --------------------- | -------------------------------------------------------------------------- |
| String                | Encoded channel packets are stored in a bounded `Map`                      |
| Buffer                | Encoded channel packets are stored in a `WeakMap` keyed by Buffer identity |
| Other supported value | Normalized and encoded for the call                                        |

The string-channel cache has a current maximum of:

```txt
4096 entries
```

When full, the oldest iterated key is removed before a new channel is inserted.

## **13.3 Buffer-channel mutation warning**

A Buffer channel packet is copied when first created and cached by Buffer object identity.

Reusing the same Buffer object after changing its contents can reuse the packet encoded from its earlier contents.

Treat Buffer channel objects used with `publish()` or `publishFast()` as immutable across reuse.

## **13.4 Payload conversion**

The default canonical publish encoder applies these conversions:

| Payload value                            | Encoded bytes                    |
| ---------------------------------------- | -------------------------------- |
| `string`                                 | UTF-8                            |
| `Buffer`                                 | Existing payload bytes           |
| `Uint8Array` or another ArrayBuffer view | View bytes                       |
| `ArrayBuffer`                            | Buffer view over the ArrayBuffer |
| Finite `number`                          | Decimal text                     |
| `bigint`                                 | Decimal text                     |
| `true` / `false`                         | `true` / `false`                 |
| `null`                                   | `null`                           |
| `undefined`                              | Encoder error                    |
| Other values                             | `String(value)`                  |

A plain JavaScript object is not automatically JSON-stringified:

```js
await redis.publish('events', {
  type: 'changed',
});
```

normally encodes the result of:

```js
String(value)
```

rather than JSON.

Use an explicit JSON publishing API when JSON serialization is required.

## **13.5 Encoder limits**

Current default encoder limits include:

| Limit                            |   Default |
| -------------------------------- | --------: |
| Maximum individual bulk argument | `512 MiB` |
| Maximum encoded command          |   `1 GiB` |

These are encoder acceptance limits, not recommended operational payload sizes.

## **13.6 `SPUBLISH` encoding difference**

`spublish()` uses the generic `encodeCommandParts()` path through `sendCommand()`.

It does not use:

* The fixed `PUBLISH` prefix.
* The publish channel-packet cache.
* The specialized five-part layout.

---

# **14. Backpressure, Offline Queues, and Delivery Evidence**

## **14.1 Main acknowledged publishing**

The main path uses a command ticket.

| Stage                   | Caller-visible effect                                     |
| ----------------------- | --------------------------------------------------------- |
| Queued offline          | Promise remains pending                                   |
| Admitted online         | Promise remains pending                                   |
| Committed               | Ticket enters the pending-reply FIFO                      |
| Written                 | Promise still waits for Redis reply                       |
| Redis reply             | Promise resolves or rejects                               |
| Timeout after commit    | Promise rejects ambiguously; late reply is consumed later |
| Disconnect after commit | Promise rejects as potentially written                    |

## **14.2 Dedicated publishing**

The dedicated publisher uses a ticketless envelope.

| Transport condition                                |           `publishFast()` result | Per-command Promise |
| -------------------------------------------------- | -------------------------------: | ------------------- |
| Accepted online, no current drain pressure         |                           `true` | None                |
| Accepted into offline queue                        |                          `false` | None                |
| Rejected while closed                              |                          `false` | None                |
| Offline queue rejected or dropped                  |                          `false` | None                |
| Already marked backpressured                       |                          `false` | None                |
| Backpressure occurs during a later scheduled flush | May already have returned `true` | None                |

## **14.3 Offline queue behavior**

The publisher inherits the connection’s current offline defaults unless top-level or nested settings override them:

| Setting                | Current transport default |
| ---------------------- | ------------------------: |
| `failFastWhenOffline`  |                   `false` |
| `maxOfflineQueue`      |          `1000` envelopes |
| `maxOfflineQueueBytes` |                  `64 MiB` |
| `offlineQueueStrategy` |                   `error` |

With the default policy, calling `publishFast()` before publisher readiness can:

1. Queue the publish locally.
2. Return `false`.
3. Write the message later after publisher readiness.

There is no high-level per-message Promise for the later write.

## **14.4 Offline overflow**

The publisher connection can apply:

```txt
error
drop-oldest
drop-newest
```

overflow strategies.

Because ticketless publishes have no caller Promise:

* A rejected or dropped fast publish is not reported through a per-publish rejection.
* The immediate boolean is `false`.
* The publisher connection can emit an error under the `error` strategy.
* Publisher connection metrics and pressure snapshots provide additional diagnostics.

## **14.5 `publisher:drain` scope**

`publisher:drain` indicates that the publisher socket left its connection-level backpressure state.

It does not identify:

* Which publish completed.
* Whether Redis processed a message.
* Whether an earlier false write was offline-queued rather than backpressured.
* Whether subscribers received or processed the payload.

---

# **15. Publishing Events**

| Event                    | Payload                                         | Origin                                           | When it fires                                           | Listener-error behavior                    | Notes                                                                                          |
| ------------------------ | ----------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `publish`                | `{ channel, fast: true, bytes, backpressured }` | `publishFast()`                                  | After `publisher.write()` returns                       | Exceptions are suppressed by `_emitSafe()` | Not emitted for main `publish()` or `spublish()`                                               |
| `publisher:ready`        | `{ writeOnly, replyOff, name }`                 | Publisher connection `ready`                     | Publisher bootstrap reaches ready state                 | Suppressed                                 | `name` reflects explicit nested `publisher.name`, not necessarily an inherited connection name |
| `publisher:reconnecting` | `{ delay, attempt, error }`                     | Publisher connection                             | Reconnect delay is scheduled                            | Suppressed                                 | Does not change main client status                                                             |
| `publisher:end`          | `undefined`                                     | Publisher socket                                 | Readable side emits `end`                               | Suppressed                                 | Usually followed by disconnect handling                                                        |
| `publisher:disconnect`   | `{ hadError }`                                  | Publisher connection                             | Publisher transport is lost or restarted                | Suppressed                                 | Other connection disconnect fields are not forwarded                                           |
| `publisher:drain`        | `undefined`                                     | Publisher connection                             | Socket backpressure clears                              | Suppressed                                 | Lower-level batch details are not forwarded                                                    |
| `publisher:error`        | Error                                           | Publisher connection                             | Publisher reports an error and this event has listeners | Suppressed                                 | Otherwise routed to general `error` when that has listeners                                    |
| `error`                  | Error                                           | Main connection or publisher fallback routing    | Connection-level failure                                | Suppressed                                 | Publisher errors reach this only when no `publisher:error` listener exists                     |
| `command:start`          | Command-ticket payload                          | Main `publish()` or `spublish()`                 | A ticket and envelope are created                       | Suppressed                                 | Not emitted by `publishFast()`                                                                 |
| `command:timeout`        | `{ command, error }`                            | Main `publish()` default timeout or `spublish()` | Ticket times out                                        | Suppressed                                 | A committed publish can be ambiguous                                                           |
| `command:abort`          | `{ command, error }`                            | `spublish()` with a signal                       | Ticket aborts                                           | Suppressed                                 | `publish()` has no signal option                                                               |

## **15.1 Event-dispatch behavior**

`_emitSafe()`:

1. Obtains raw listeners.
2. Calls each listener inside `try/catch`.
3. Suppresses listener exceptions.
4. Optionally forwards the event as:

```txt
redis:<event>
```

to the configured external dispatcher.

Examples include:

```txt
redis:publish
redis:publisher:ready
redis:publisher:error
```

## **15.2 Publisher error routing**

Publisher errors follow this order:

```txt
publisher:error listener exists?
        │
        ├─ yes ─► emit publisher:error
        │
        └─ no
             │
             ▼
general error listener exists?
        │
        ├─ yes ─► emit error
        └─ no  ─► record error only
```

The client installs its own listener on the low-level publisher connection, so a missing application listener does not cause the low-level EventEmitter error to become an unhandled publisher event through this path.

---

# **16. Publishing Error Inventory**

| Error / Code                                        | Origin                                    | Trigger                                             | Throw/rejection/event                                                 | Notes                                            |
| --------------------------------------------------- | ----------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------ |
| `RawNodeRedisError` / `REDIS_PUBLISHER_NOT_READY`   | `publishFast()`                           | `this.publisher` is `null`                          | Synchronous throw                                                     | Does not test `publisher.status`                 |
| `RespEncoderError` / encoder-specific code          | Canonical encoder through `publishFast()` | Invalid or oversized channel/payload                | Synchronous throw                                                     | Not wrapped by `publishFast()`                   |
| `RawNodeRedisError` / `REDIS_COMMAND_ENCODE_FAILED` | Main `publish()` path                     | Specialized encoder throws                          | Rejected Promise                                                      | Includes original encoder error as `cause`       |
| `RawNodeRedisError` / `REDIS_COMMAND_INVALID`       | `publishBuffer()`                         | Payload is not a Buffer                             | Rejected Promise                                                      | Exact message names `publishBuffer()`            |
| `RawNodeRedisError` / `REDIS_CLIENT_CLOSED`         | Main ticket path                          | Client is closing, destroyed, or fail-fast closed   | Rejected Promise                                                      | Fast publisher path can instead return `false`   |
| `REDIS_COMMAND_TIMEOUT`                             | Main ticket path                          | Default publish timeout expires                     | Rejected Promise                                                      | Can be ambiguous after commitment                |
| `REDIS_COMMAND_ABORTED`                             | `spublish()` ticket                       | Supplied signal aborts                              | Rejected Promise                                                      | `publish()` and `publishFast()` accept no signal |
| Redis reply error                                   | Redis parser and ticket path              | Redis rejects `PUBLISH` or `SPUBLISH`               | Rejected Promise                                                      | Exact Redis message is external behavior         |
| Publisher connection error                          | Publisher `RedisConnection`               | Socket, bootstrap, queue, or reconnect failure      | `publisher:error` or `error` event                                    | Not attached to a specific fast publish          |
| `REDIS_OFFLINE_QUEUE_OVERFLOW`                      | Publisher connection                      | Offline queue limit exceeded under `error` strategy | Publisher error event; fast call returns `false`                      | No ticket Promise exists                         |
| `REDIS_OFFLINE_QUEUE_DROPPED`                       | Publisher connection                      | Drop policy removes a queued envelope               | Connection state/metrics; fast call returns `false` for incoming drop | No per-publish rejection                         |

## **16.1 Common direct encoder failures from `publishFast()`**

| Encoder code                      | Typical trigger                                |
| --------------------------------- | ---------------------------------------------- |
| `RESP_ENCODER_UNDEFINED_ARGUMENT` | Undefined channel or payload                   |
| `RESP_ENCODER_INVALID_NUMBER`     | `NaN`, `Infinity`, or `-Infinity`              |
| `RESP_ENCODER_BULK_TOO_LARGE`     | Channel or payload exceeds the bulk limit      |
| `RESP_ENCODER_COMMAND_TOO_LARGE`  | Full encoded command exceeds the command limit |

## **16.2 Error-code semantics note**

The code:

```txt
REDIS_PUBLISHER_NOT_READY
```

is produced only when the publisher object is absent.

A publisher object that is:

```txt
wait
connecting
reconnecting
closed
backpressured
```

does not trigger that synchronous error. Its `write()` call normally returns `false` or queues the envelope according to connection policy.

## **16.3 Dedicated fallback errors**

When `publish()` is configured with:

```js
publisher: {
  enabled: true,
  useForPublish: true,
  fallbackToMain: false,
}
```

an exception thrown by `publishFast()` becomes a rejected Promise.

It is not rethrown synchronously by `publish()`.

When fallback is enabled, the client attempts a new main-connection encoding and command dispatch instead.

---

# **17. Metrics and Operational State**

## **17.1 Client publishing metrics**

| Metric             | Update condition                                                                        | Delivery meaning                              |
| ------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------- |
| `publishes`        | Main publish after successful encoding; every `publishFast()` after `publisher.write()` | Attempt count, not confirmed Redis processing |
| `publishBytes`     | Same publishing attempts                                                                | Estimated application payload bytes           |
| `publisherWrites`  | Every completed `publishFast()` call after `publisher.write()`                          | Fast-path call count, including false results |
| `commandsSent`     | Main `publish()` or `spublish()` envelope commits                                       | Committed command count                       |
| `commandsResolved` | Main Redis reply resolves a ticket                                                      | Redis replied successfully                    |
| `commandsRejected` | Main admission or Redis error rejection                                                 | Rejected ticket count                         |
| `timeouts`         | Main publish or `spublish()` ticket times out                                           | Caller timeout count                          |
| `ambiguousWrites`  | Ticket timeout or abort occurs after commitment                                         | Ambiguous ticket count                        |

`spublish()` does not increment:

```txt
publishes
publishBytes
publisherWrites
```

because it uses the generic command path.

## **17.2 `publishBytes` is not total wire bytes**

`publishBytes` excludes:

* Channel bytes.
* RESP array headers.
* Bulk headers.
* CRLF framing.

It uses `maybeByteLength(message)` rather than the encoder’s exact total.

For common strings, Buffers, and Uint8Arrays, it reflects payload byte length. For values such as `null` or some non-typed-array objects, it can differ from the final encoded payload size.

## **17.3 Snapshot**

`client.snapshot().publisher` returns:

```js
{
  enabled,
  active,
  useForPublish,
  replyOff,
}
```

| Field           | Meaning                                                         |
| --------------- | --------------------------------------------------------------- |
| `enabled`       | Publisher was configured as enabled at construction             |
| `active`        | The `publisher` property currently contains a connection object |
| `useForPublish` | Ordinary `publish()` routing flag                               |
| `replyOff`      | Configured reply-suppression flag                               |

`active: true` does not mean ready.

After shutdown:

```txt
enabled can remain true
active becomes false
```

## **17.4 Pressure**

`client.pressure().publisher` delegates to the publisher connection’s `pressure()` method when available.

This can expose lower-level queue or backpressure state without providing per-message acknowledgement.

## **17.5 Health**

`client.health().publisherReady` is calculated as:

```js
!!this.publisher &&
this.publisher.status === 'ready'
```

It is false when:

* Publisher support is disabled.
* The publisher object was removed during shutdown.
* The publisher is connecting.
* The publisher is reconnecting.
* The publisher is closed.

---

# **18. Publisher Ownership and Cleanup**

## **18.1 Graceful `close()`**

During high-level close, the publisher is handled after:

* Pub/Sub cleanup.
* Role-pool closure.
* Tracking-cache closure.
* Function-manager closure.
* JSON stringify pool closure.

It is handled before the main connection.

```txt
other managed resources
        │
        ▼
JSON stringify pool
        │
        ▼
publisher.close({
  timeoutMs,
  drain: graceful
})
        │
        ▼
publisher = null
        │
        ▼
main connection close
```

When publisher close rejects, the client falls back to:

```js
publisher.disconnect()
```

## **18.2 Hard `disconnect()`**

Hard disconnect:

1. Calls `publisher.disconnect()` inside `try/catch`.
2. Does not await publisher cleanup.
3. Sets `publisher = null`.

Any queued or partially written publisher envelopes are handled by the lower connection’s hard disconnect behavior.

## **18.3 Reusing a closed client**

Shutdown removes the publisher object:

```js
this.publisher = null;
```

A later `connect()` call reconnects existing connection objects but does not reconstruct a publisher that was set to `null`.

Create a new `RawNodeRedis` instance when a fresh publisher lifecycle is required after client shutdown.

## **18.4 Cleanup requirement**

A publisher connection can own:

* A TCP or TLS socket.
* A reconnect timer.
* An offline queue.
* An online write batch.
* Retained payload Buffers.

Await `close()` for orderly cleanup where possible.

---

# **19. Recipe — Acknowledged Main-Connection Publish**

> **Prerequisite**
>
> A reachable Redis endpoint. The returned subscriber count is external Redis behavior.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: false,
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.publish(
    'events:accounts',
    'account-updated',
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Uses the main connection.
* Creates a command ticket.
* Waits for Redis’s reply.
* Uses the client’s default command timeout.
* Returns a parsed Redis result, ordinarily a number.
* Does not emit the dedicated `publish` event.

### **Limitation**

The Redis subscriber count is not an acknowledgement that subscribers completed their handlers.

---

# **20. Recipe — Dedicated Immediate-Return Publisher**

The publisher must be observed separately from main readiness.

```js
import { RawNodeRedis } from 'rawnode-redis';

function waitForPublisherReady(client, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      client.off('publisher:ready', onReady);
      client.off('publisher:error', onError);
    };

    const onReady = () => {
      cleanup();
      resolve();
    };

    const onError = (error) => {
      cleanup();
      reject(error);
    };

    client.once('publisher:ready', onReady);
    client.once('publisher:error', onError);

    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Dedicated Redis publisher did not become ready.'));
    }, timeoutMs);

    timer.unref?.();
  });
}

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: true,
    replyOff: true,
    writeOnly: true,
    name: 'events-publisher',
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

try {
  const publisherReady = waitForPublisherReady(redis);

  await Promise.all([
    redis.connectAsync({
      timeoutMs: 5_000,
    }),
    publisherReady,
  ]);

  const acceptedNow = redis.publishFast(
    'events:accounts',
    'account-updated',
  );

  console.log({ acceptedNow });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Creates a second Redis connection.
* Completes its configured bootstrap.
* Writes `CLIENT REPLY OFF`.
* Removes its parser under the default publisher mode.
* `publishFast()` returns immediately.

### **Return shape**

```txt
true  = accepted online with no current drain pressure
false = offline-queued, rejected, or currently backpressured
```

### **Limitation**

Neither boolean proves Redis processing or subscriber delivery.

---

# **21. Recipe — Route `publish()` Through the Dedicated Publisher**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  publisher: {
    enabled: true,
    useForPublish: true,
    replyOff: true,
    writeOnly: true,
  },
});

redis.on('error', console.error);

try {
  const publisherReady = new Promise((resolve, reject) => {
    redis.once('publisher:ready', resolve);
    redis.once('publisher:error', reject);
  });

  await Promise.all([
    redis.connectAsync({
      timeoutMs: 5_000,
    }),
    publisherReady,
  ]);

  const result = await redis.publish(
    'events:accounts',
    'account-updated',
  );

  console.log(result); // -1
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* `publish()` internally invokes `publishFast()`.
* The immediate boolean is discarded.
* The Promise resolves with synthetic `-1`.
* The value is not a Redis subscriber count.

---

# **22. Recipe — Force an Acknowledged Publish When Dedicated Routing Is Enabled**

`publish()` has no per-call routing override. Use the raw command path when one operation requires Redis’s reply.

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

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.sendCommand(
    [
      'PUBLISH',
      'events:audited',
      'audit-required',
    ],
    {
      timeoutMs: 2_000,
    },
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Uses the main command connection.
* Uses generic command encoding rather than the optimized publish encoder.
* Creates a ticket.
* Supports the explicit timeout.
* Returns the Redis-controlled reply.

### **Limitation**

A timeout after commitment can be ambiguous. Do not automatically repeat a non-idempotent publish solely because the caller timed out.

---

# **23. Recipe — Publish an Exact Buffer Payload**

```js
import { Buffer } from 'node:buffer';
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const payload = Buffer.from([
  0x01,
  0x02,
  0x03,
  0xff,
]);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.publishBuffer(
    'events:binary',
    payload,
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Validates that the payload is a Buffer.
* Uses the optimized Buffer publish encoder.
* Retains the payload Buffer as an encoded part.
* Waits for Redis’s reply on the default main path.

Do not mutate `payload` before the Promise settles.

---

# **24. Recipe — Sharded Publish With Timeout and Abort**

> **Prerequisite**
>
> The Redis endpoint must support the `SPUBLISH` command. Server support and sharded-delivery behavior are external Redis behavior.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  protocol: 3,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const controller = new AbortController();

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.spublish(
    'tenant:{42}:events',
    'changed',
    {
      timeoutMs: 2_000,
      signal: controller.signal,
    },
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Sends `SPUBLISH` through the main command path.
* Uses a command ticket.
* Applies the supplied timeout and signal.
* Returns the parsed Redis reply.
* Does not use the dedicated publisher connection.

---

# **25. Performance Characteristics**

## **25.1 Specialized publish framing**

Acknowledged and dedicated `PUBLISH` operations use the canonical specialized encoder rather than assembling a generic command array.

Source-proven mechanisms include:

* Fixed `PUBLISH` command prefix.
* Cached channel packets.
* Bounded string-channel cache.
* Weakly keyed Buffer-channel cache.
* `Buffer[]` output.
* Payload Buffer reuse.
* No whole-command `Buffer.concat()` in the optimized client path.

## **25.2 Connection batching**

The publisher’s `RedisConnection` uses the normal connection batching mechanisms:

* `process.nextTick()` scheduling for smaller batches.
* `socket.cork()` and `socket.uncork()`.
* Configured byte and part limits.
* Socket backpressure tracking.
* `drain` resumption.
* Offline queue count and byte limits.

## **25.3 Reply suppression**

With the default dedicated publisher configuration:

```txt
replyOff = true
writeOnly = true
```

the client:

* Does not create command tickets.
* Does not retain pending reply entries.
* Requests Redis reply suppression.
* Removes the parser after bootstrap.

This reduces reply-side client work, but the current source contains no benchmark proving a particular throughput improvement.

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

## **25.4 Memory considerations**

Fast publishing can retain data in:

* The publisher offline queue.
* The publisher write batch.
* String channel cache entries.
* Payload Buffers referenced by envelopes.

A high publish rate while disconnected or backpressured can consume memory up to the configured queue and batch limits.

## **25.5 `publishFast()` does not provide completion-based Buffer release**

Because it returns before per-envelope write completion and has no Promise, the caller has no public per-message signal identifying when a retained Buffer is no longer needed by the transport.

Use immutable payloads or defensive copies for mutable Buffer workflows.

---

# **26. Security and Operational Safety**

## **26.1 Payloads are sent as encoded**

`publish()` is not a JSON API.

Plain objects are converted with `String(value)` unless a JSON-specific method is used.

## **26.2 Main publish diagnostics redact the payload**

The acknowledged `publish()` path always uses:

```js
['PUBLISH', channel, '[redacted]']
```

as its command preview.

The dedicated `publish` event contains:

* Channel.
* Payload byte estimate.
* Fast-path flag.
* Boolean pressure indicator.

It does not contain the message payload.

## **26.3 Channels are not redacted**

Channel names remain visible in:

* `command:start` previews.
* `publish` events.
* Observability records using those payloads.

Do not place secrets in Redis channel names.

## **26.4 `SPUBLISH` redaction can be disabled**

`spublish()` uses ordinary command-event redaction.

Setting:

```js
observability: {
  redact: false,
}
```

can expose its payload in command previews.

## **26.5 `CLIENT REPLY OFF` hides acknowledgement evidence**

The default publisher path intentionally prevents the high-level client from observing Redis’s normal command reply.

It cannot confirm:

* Subscriber count.
* Redis command error.
* Message delivery.
* Handler completion.

## **26.6 Publish timeout retries can duplicate messages**

`PUBLISH` and `SPUBLISH` are classified as non-idempotent writes.

A timeout or disconnect after commitment can be ambiguous. Retrying can produce another publication when Redis already processed the first attempt.

## **26.7 Fast-path boolean must not be treated as a security or delivery guarantee**

A true value is local transport state only.

A false value combines multiple transport conditions and does not identify whether a payload was retained or rejected.

---

# **27. Confirmed Limitations and Edge Cases**

## **27.1 `publish()` has no per-call options**

There is no direct timeout, signal, or routing override parameter.

Use `sendCommand(['PUBLISH', ...], options)` when command options are required.

## **27.2 `publishFast()` does not check readiness**

It checks only whether the publisher object exists.

A connecting publisher can queue the message and return false.

## **27.3 `REDIS_PUBLISHER_NOT_READY` is an absence check**

The error code does not mean the method inspected and rejected a non-ready connection state.

## **27.4 A false fast write does not trigger fallback**

`fallbackToMain` applies only when `publishFast()` throws.

It does not apply when `publisher.write()` returns false.

## **27.5 `publish()` discards the fast-path boolean**

A false fast write still causes `publish()` to resolve with `-1`.

## **27.6 `-1` carries no delivery evidence**

It means the high-level API did not expose Redis’s subscriber-count reply.

It does not mean:

* One subscriber.
* No subscribers.
* Successful socket writing.
* Redis acceptance.
* Message delivery failure.

## **27.7 Disabling reply suppression does not create acknowledgement**

Even with:

```js
replyOff: false
writeOnly: false
```

the high-level fast path creates no ticket and returns no Redis reply.

## **27.8 Publisher readiness does not verify `CLIENT REPLY OFF`**

The command is written during final bootstrap without awaiting a reply.

## **27.9 The `publish` event is fast-path-only**

Main `publish()` and `spublish()` do not emit it.

## **27.10 The `backpressured` event field combines several false-write reasons**

Offline queueing and rejection are represented by the same true field value as socket backpressure.

## **27.11 Specialized publish metrics exclude `SPUBLISH`**

`spublish()` contributes to normal command metrics but not `publishes`, `publishBytes`, or `publisherWrites`.

## **27.12 `publishBytes` is an estimate**

It is not the total RESP command size and can differ from the final encoded payload size for some JavaScript values.

## **27.13 No dedicated `SPUBLISH` path exists**

There is no `spublishFast()` and no routing of `spublish()` through the publisher connection.

## **27.14 Sharded capability reporting is configuration-derived**

The method exists regardless of protocol, while `capabilities().shardedPubSub` is true only for configured RESP3.

Neither behavior verifies server support.

## **27.15 `publishJSONRaw()` does not validate JSON**

Its executable behavior is a direct alias to `publish()`.

## **27.16 Fast Buffer reuse is caller-sensitive**

The API provides no per-publish completion Promise.

## **27.17 Buffer channel packets are cached by object identity**

Mutating and reusing the same Buffer channel object can reuse an older encoded channel packet.

## **27.18 Closing the client removes the publisher object**

A later `connect()` does not reconstruct it.

## **27.19 The base client performs no Cluster routing for `SPUBLISH`**

This standalone implementation sends it on the main connection.

## **27.20 No benchmark proves a maximum-throughput mode**

The source implements reply suppression and ticketless writes. Performance must be measured in the deployment environment.

---

# **28. Chapter Summary**

RawNode Redis exposes two fundamentally different `PUBLISH` modes:

```txt
Main connection
    │
    ├─ command ticket
    ├─ pending reply FIFO
    ├─ Redis reply
    └─ Promise result

Dedicated publisher
    │
    ├─ separate RedisConnection
    ├─ optional CLIENT REPLY OFF
    ├─ optional parser removal
    ├─ no command ticket
    └─ immediate boolean / synthetic -1
```

The central publishing rules are:

```txt
publish() uses the main connection by default.

publisher.enabled creates the connection but does not route publish() to it.

publisher.useForPublish routes publish() through publishFast().

publishFast() returns local transport state, not Redis acknowledgement.

publish() returns synthetic -1 whenever the dedicated call does not throw.

fallbackToMain responds to exceptions, not false write results.

publishBuffer() requires a Node.js Buffer.

spublish() always uses the main command path in the base client.

PUBLISH and SPUBLISH are non-idempotent writes.

A timeout or disconnect after commitment can be ambiguous.

The dedicated publisher owns another socket and must be closed.
```

Reply: “Begin Chapter 9” to continue.
