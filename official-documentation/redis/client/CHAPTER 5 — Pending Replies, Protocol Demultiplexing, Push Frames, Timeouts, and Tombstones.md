# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 5 — Pending Replies, Protocol Demultiplexing, Push Frames, Timeouts, and Tombstones**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/pubsub.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/utils/queue.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` correlates ordinary Redis replies with command Promises through a connection-local FIFO of committed `CommandTicket` objects. Before any parser frame can remove a ticket, the frame passes through `ProtocolDemultiplexer`, which separates ordinary replies from RESP3 push frames, client-tracking invalidations, and Pub/Sub pushes.

Timeouts and aborts add a second lifecycle dimension: the caller’s Promise can settle before the command’s wire position settles. A committed ticket whose caller has already timed out or aborted remains in the FIFO as a **tombstone** until its eventual reply arrives or the connection is reset. This preserves reply alignment for every later command.

---

# **2. What Problem Does This Layer Solve?**

## **2.1 Challenge 1 — Redis replies are ordered, but not tagged with client ticket IDs**

On one Redis connection, RawNode Redis receives an ordered sequence of parser frames. Ordinary command replies do not carry the client’s internal `ticketId`.

The client must therefore preserve this relationship:

```txt
first committed command  ─► first ordinary reply
second committed command ─► second ordinary reply
third committed command  ─► third ordinary reply
```

The client does not locate a reply by:

* Command name.
* Key.
* Ticket ID.
* Promise identity.
* Reply shape.

It removes the next committed ticket from `pendingQueue`.

## **2.2 Challenge 2 — Not every parser frame is a command reply**

RESP3 allows server-initiated push frames to share a connection with ordinary command replies.

Examples recognized by the current demultiplexer include:

* Client-tracking invalidations.
* Channel Pub/Sub messages.
* Pattern Pub/Sub messages.
* Sharded Pub/Sub messages.
* Subscription and unsubscription acknowledgements.
* Other server push types.

If one of these frames removed a normal pending ticket, every subsequent command/reply relationship could become misaligned.

## **2.3 Challenge 3 — Caller timeout does not remove bytes from the wire**

A command can time out after its envelope has committed.

At that point:

* The caller’s Promise is rejected.
* Redis may already have received or executed the command.
* The corresponding reply can still arrive.
* That reply still occupies the command’s original FIFO position.

Removing the ticket at timeout would allow the late reply to resolve or reject the next caller incorrectly.

## **2.4 Challenge 4 — Long-lived tombstones consume queue positions and memory**

A server that does not return the expected replies can leave committed, caller-settled tickets in the queue.

The current client can monitor:

* Tombstone count.
* Age of the oldest tombstone.
* Configured count and age budgets.

It can emit a pressure event and, when configured, reject the pending queue and restart the connection before reply alignment remains indefinitely blocked.

## **2.5 Challenge 5 — Connection loss must settle every outstanding wire position**

When the main connection disconnects, the client can no longer prove which committed commands Redis processed or which replies were lost.

The client therefore rejects all pending tickets, normally with:

```txt
delivery = possibly_written
ambiguous = true
```

It does not automatically replay those committed commands.

---

# **3. Scope and Stability**

This chapter explains the application-visible behavior produced by internal dispatch objects. Those internal objects are not independent public APIs.

| Surface                 | Classification        | Role                                           | Application guidance                                       |
| ----------------------- | --------------------- | ---------------------------------------------- | ---------------------------------------------------------- |
| `pendingQueue`          | Visible but unstable  | Main connection’s committed wire-reply FIFO    | Inspect only for diagnostics; do not mutate                |
| `CommandTicket`         | 🔒 Internal machinery | Caller Promise and wire-settlement state       | Do not construct or settle directly                        |
| `CommandEnvelope`       | 🔒 Internal machinery | Transport-admission and write unit             | Do not submit manually through the client                  |
| `WireReplyQueue`        | 🔒 Internal machinery | FIFO wrapper around `FastQueue`                | Do not push, shift, clear, or reject tickets               |
| `ProtocolDemultiplexer` | 🔒 Internal machinery | Classifies replies, attributes, and pushes     | Observe client events instead                              |
| `_demux`                | 🔒 Internal field     | Client-owned demultiplexer                     | Not a stable extension point                               |
| Tombstone timer fields  | 🔒 Internal state     | Age-pressure scheduling and reset guard        | Not application-configurable except through timeout policy |
| `pending:empty`         | Client event          | Reports an empty committed FIFO                | Publicly observable                                        |
| `pending:underflow`     | Client event          | Reports a normal reply with no matching ticket | Publicly observable                                        |
| `tombstone:pressure`    | Client event          | Reports configured tombstone-budget pressure   | Publicly observable                                        |
| `tracking:invalidate`   | Client event          | Reports a recognized invalidation push         | Publicly observable                                        |
| `pubsub:push`           | Client event          | Reports a recognized low-level Pub/Sub push    | Publicly observable                                        |
| `push`                  | Client event          | Reports an otherwise unrecognized push         | Publicly observable                                        |

> **Do not manually modify `pendingQueue`**
>
> Calling `push()`, `shift()`, `clear()`, or `rejectAll()` from application code can break Promise settlement, drop reply ownership, or cause later replies to be assigned to the wrong command.

---

# **4. Which Connection Owns Which Replies?**

The parent client’s `pendingQueue` belongs only to its main `connection`.

| Operation path                         | Connection owner                           | Uses parent `pendingQueue`? | Reply behavior                                 |
| -------------------------------------- | ------------------------------------------ | --------------------------: | ---------------------------------------------- |
| `sendCommand()`                        | Main `RedisConnection`                     |                         Yes | One ticket per command                         |
| Main-connection `publish()`            | Main `RedisConnection`                     |                         Yes | Normal `PUBLISH` reply consumes a ticket       |
| `spublish()`                           | Main `RedisConnection`                     |                         Yes | Normal `SPUBLISH` reply consumes a ticket      |
| Direct pipeline                        | Main `RedisConnection`                     |                         Yes | One queued ticket per pipeline command         |
| Optional `publishFast()`               | Dedicated publisher connection             |                          No | Returns the publisher write boolean            |
| Pub/Sub subscription APIs              | `PubSubManager`-owned connection(s)        |                          No | Manager processes subscription frames directly |
| Automatically routed blocking command  | Duplicate role client                      |                          No | The duplicate client owns its own queue        |
| Acquired role client                   | Duplicate role client                      |                          No | The acquired client owns its own queue         |
| Raw use of `client.connection.write()` | Main connection, bypassing client dispatch |        No ticket is created | A normal reply can cause pending underflow     |

The optional publisher and role clients are separate `RawNodeRedis` or `RedisConnection` instances. They do not share reply tickets with the parent.

---

# **5. Core Reply-Correlation Invariants**

The implementation depends on the following rules.

## **5.1 Only committed tickets enter the FIFO**

An envelope retained in the transport’s offline queue has no position in `pendingQueue`.

The ticket is inserted only from the envelope’s commit callback.

## **5.2 Commitment occurs before the first socket write**

Within the connection’s write flush:

1. `envelope.commit()` runs.
2. Its tickets are added to `pendingQueue`.
3. `envelope.markWriteStarted()` runs for the first part.
4. The first encoded Buffer is passed to `socket.write()`.

This gives the reply FIFO a position immediately before wire writing begins.

## **5.3 Every routed normal reply removes at most one ticket**

A normal success reply and a Redis error reply each consume one FIFO position.

## **5.4 Push frames remove no ticket**

A frame routed as `kind: 'push'` is processed without calling `pendingQueue.shift()`.

## **5.5 Late replies still consume their original position**

When a caller has already timed out or aborted, the eventual reply settles the ticket’s wire side without settling the caller again.

## **5.6 Disconnect rejects the whole committed FIFO**

A connection loss clears and rejects all pending tickets. Those commands are not replayed automatically.

## **5.7 Reply ownership is connection-local**

A ticket from one connection cannot consume a reply from another connection.

---

# **6. End-to-End Reply Flow**

```txt
Command ticket
    │
    │ accepted offline
    │
    └──────────────► not in pendingQueue
                            │
                            ▼
                  envelope admitted online
                            │
                            ▼
                  envelope.commit()
                            │
                            ├─► ticket.markCommitted()
                            └─► pendingQueue.push(ticket)
                                            │
                                            ▼
                                  socket write begins
                                            │
                                            ▼
                                      Redis server
                                            │
                                            ▼
                                        RespParser
                                            │
                                            ▼
                              RedisConnection "response"
                                            │
                                            ▼
                              ProtocolDemultiplexer.route()
                       ┌────────────────────┼────────────────────┐
                       │                    │                    │
                       ▼                    ▼                    ▼
               tracking push        Pub/Sub push         generic push
                       │                    │                    │
                       └──────────── no ticket removed ─────────┘

                                    ordinary reply
                                            │
                                            ▼
                                  pendingQueue.shift()
                         ┌──────────────────┴──────────────────┐
                         │                                     │
                         ▼                                     ▼
                  no ticket exists                       ticket exists
                         │                                     │
                         ▼                                     ├─► success value
                pending:underflow                             │     resolveWire()
                                                               │
                                                               └─► Redis Error
                                                                     rejectWire()
```

Bootstrap replies do not enter this flow. `RedisConnection` consumes its bootstrap replies internally before it begins emitting application `response` frames.

---

# **7. Pending Queue Construction**

The client creates one queue during construction:

```js
this.pendingQueue = new WireReplyQueue({
  nodePool: true,
  maxPoolSize: 4096,
  metrics: options.observability?.enabled === true,
});
```

## **7.1 Queue characteristics**

| Characteristic                  | Current behavior                                   |
| ------------------------------- | -------------------------------------------------- |
| Underlying structure            | Singly linked `FastQueue`                          |
| Enqueue                         | Tail insertion                                     |
| Dequeue                         | Head removal                                       |
| Successful `push()` complexity  | O(1)                                               |
| Successful `shift()` complexity | O(1)                                               |
| Bulk rejection                  | O(N)                                               |
| Tombstone statistics            | O(N) full queue scan                               |
| Bounded length                  | No                                                 |
| Node pooling                    | Enabled                                            |
| Maximum retained free nodes     | `4096`                                             |
| Queue-operation metrics         | Enabled only when `observability.enabled === true` |

## **7.2 `maxPoolSize` is not a command limit**

The value `4096` limits only the reusable linked-list node pool.

It does not limit:

* Pending tickets.
* Pipeline length.
* Main-connection concurrency.
* Timeout tombstones.

## **7.3 `maxPendingCommands` does not bound this queue**

The normalized `maxPendingCommands` value contributes to health reporting. It is not passed to `WireReplyQueue` as `maxLength`.

The committed pending queue is unbounded by the client’s current admission path.

## **7.4 Node-pool memory behavior**

When a node is removed, `FastQueue` clears:

```js
node.value = undefined;
```

before pooling the node.

The pool can retain the node object, but it does not intentionally retain the removed ticket through that node.

---

# **8. Commit-Time Queue Insertion**

## **8.1 Single command**

A direct command envelope registers this commit callback:

```js
onCommit: () => {
  this.pendingQueue.push(ticket);
  // metrics and observability updates
}
```

The ticket has already been marked committed by `CommandEnvelope.commit()` before this callback runs.

## **8.2 Pipeline**

A pipeline envelope registers:

```js
onCommit: () => {
  this.pendingQueue.pushMany(tickets);
}
```

Tickets are appended in the same order as the command arrays supplied to the pipeline.

```txt
pipeline command 0 ─► queue position 0
pipeline command 1 ─► queue position 1
pipeline command 2 ─► queue position 2
```

The parser’s normal replies are then consumed in that same order.

## **8.3 Offline commands**

When an envelope is retained offline:

```txt
ticket.delivery = queued_offline
pendingQueue membership = false
```

It obtains a pending FIFO position only if a later ready connection admits and commits it.

This prevents an offline command that has not reached the socket stream from consuming the reply to another command.

---

# **9. Main Response Handler**

For every application frame emitted by the main connection, the client executes:

```js
const routed = this._demux.route(frame);
```

Only `routed.kind === 'reply'` continues to FIFO matching.

## **9.1 Normal reply sequence**

```txt
route frame
    │
    ▼
shift one ticket
    │
    ├─► update pending metrics
    ├─► emit pending:empty when length reaches 0
    │
    ├─► Error value
    │      └─► reject ticket with reply_received
    │
    └─► non-Error value
           └─► resolve ticket
                    │
                    ├─ normal resolution
                    └─ late reply discarded
    │
    ▼
re-evaluate tombstone pressure
```

## **9.2 `pending:empty` ordering**

When the final ticket is shifted, the client emits:

```js
this._emitSafe('pending:empty', { pending: 0 });
```

before it resolves or rejects that shifted ticket.

Therefore, a `pending:empty` listener can run before the command’s Promise continuation.

```txt
queue becomes empty
       │
       ▼
pending:empty listener runs
       │
       ▼
ticket Promise settles
       │
       ▼
await continuation runs
```

Treat `pending:empty` as a queue-condition event, not as proof that every caller continuation has already executed.

## **9.3 Redis error replies**

When the routed value is an `Error`:

* One ticket is removed.
* `commandsRejected` increments.
* `redisErrors` increments.
* The ticket is rejected with:

  * `delivery: 'reply_received'`
  * `ambiguous: false`
* The connection remains active unless another failure occurs.

A Redis error reply is not a pending underflow and is not automatically a connection error.

## **9.4 Successful replies**

When the routed value is not an `Error`, `ticket.resolveWire()` determines whether the result is normal or late.

| Ticket caller state                 | Result                                 |
| ----------------------------------- | -------------------------------------- |
| Caller still pending                | Promise resolves with the parsed value |
| Caller already timed out or aborted | Reply is consumed and discarded        |

---

# **10. Protocol Demultiplexer**

`ProtocolDemultiplexer` recognizes three parser-frame categories.

| Parser frame                              | Routed kind | Value exposed to client handler | Removes a ticket? |
| ----------------------------------------- | ----------- | ------------------------------- | ----------------: |
| Ordinary parsed value                     | `reply`     | Original value                  |               Yes |
| `{ type: 'attribute', attributes, data }` | `reply`     | `data`                          |               Yes |
| `{ type: 'push', data }`                  | `push`      | Push data                       |                No |

## **10.1 Demultiplexer state**

The demultiplexer tracks:

```txt
replies
pushes
attributes
invalidations
pubsubPushes
pendingAttributes
```

Its current snapshot is included under:

```js
client.snapshot().protocol
```

## **10.2 Type-name decoding**

The first item in a push array determines the push type.

* A Buffer is decoded as UTF-8.
* Other values are converted with `String()`.
* The resulting name is lowercased.

The remaining data is not globally converted to strings.

## **10.3 Callback isolation**

Exceptions from:

* Tracking invalidation handling.
* Pub/Sub push forwarding.

are caught and suppressed inside the demultiplexer.

The push is still routed to its corresponding event path.

---

# **11. RESP3 Attribute-Wrapped Replies**

The parser’s default attribute shape is:

```js
{
  type: 'attribute',
  attributes,
  data,
}
```

The demultiplexer classifies this as one normal reply.

## **11.1 Successful attribute reply**

For a successful value:

1. The embedded `data` consumes one ticket.
2. `attributes` is passed to `ticket.resolveWire()`.
3. The ticket stores the attributes internally.
4. The caller’s Promise resolves with `data` only.

The public result is not wrapped as:

```js
{
  value,
  attributes,
}
```

## **11.2 Attribute shape**

By default, RESP3 attributes are parsed as a `Map`.

When parser option `mapsAsObjects` is enabled, they are parsed as an object with a null prototype.

## **11.3 Error value inside an attribute frame**

When the embedded `data` is an `Error`, the client rejects the ticket through `rejectWire()`.

The current error branch does not attach the routed attributes to the caller-visible error.

## **11.4 Attribute metrics**

An attribute-wrapped reply increments the demultiplexer’s `attributes` counter.

It does not increment the demultiplexer’s ordinary `replies` counter, even though it consumes one pending command ticket.

---

# **12. RESP3 Push Routing**

## **12.1 Client-tracking invalidation**

A push whose first element decodes to:

```txt
invalidate
```

is routed as follows:

```txt
push data
   │
   ├─► determine keys
   ├─► call tracking-cache invalidation callback
   └─► emit tracking:invalidate { keys }
```

The keys are passed through in their parsed representation. Under the default parser configuration, bulk-string keys can be Buffers.

The event payload is:

```js
{
  keys,
}
```

No pending ticket is removed.

## **12.2 Pub/Sub push**

The following push types are recognized:

```txt
message
pmessage
smessage
subscribe
psubscribe
ssubscribe
unsubscribe
punsubscribe
sunsubscribe
```

For these types, the demultiplexer:

1. Passes the full push list to `PubSubManager._handlePushFrame()`.
2. Emits:

```js
{
  type,
  data: list,
}
```

through `pubsub:push`.

No pending ticket is removed.

The low-level `pubsub:push` event is separate from the higher-level subscription handlers and message events documented with `PubSubManager`.

## **12.3 Other push types**

Any unrecognized push type emits:

```js
push
```

with:

```js
{
  type,
  data: list,
}
```

No ticket is removed.

> **Event-name distinction**
>
> The client’s `push` event represents pushes not classified as tracking invalidations or recognized Pub/Sub pushes. It is not an event for every RESP3 push frame.

---

# **13. RESP2 and RESP3 Boundaries**

## **13.1 RESP3 push framing**

The parser recognizes the RESP3 `>` prefix only when configured for RESP3.

With its default:

```txt
pushAsArray = false
```

it returns:

```js
{
  type: 'push',
  data: [...]
}
```

which the demultiplexer can distinguish from an ordinary array reply.

## **13.2 `pushAsArray: true` is incompatible with main reply correlation**

When the main parser is configured with:

```js
parserOptions: {
  pushAsArray: true,
}
```

RESP3 push frames become bare arrays.

`ProtocolDemultiplexer` has no RESP type marker at that point and routes the array as an ordinary reply. That can:

* Consume a normal pending ticket.
* Resolve the wrong Promise.
* Produce later pending underflows.
* Break reply alignment.

> **Operational rule**
>
> Keep `parserOptions.pushAsArray` disabled on the main `RawNodeRedis` connection.

## **13.3 RESP2 Pub/Sub arrays**

RESP2 Pub/Sub messages use array-shaped protocol replies rather than RESP3 push wrappers.

The dedicated connections created by `PubSubManager` process those arrays directly and do not use the parent client’s pending queue.

Do not raw-dispatch `SUBSCRIBE`, `PSUBSCRIBE`, or related subscription commands through the main `sendCommand()` path.

Possible outcomes include:

* Under RESP2, subscription arrays can be mistaken for ordinary command replies.
* Under RESP3, subscription acknowledgements can be routed as pushes and therefore fail to settle the command ticket.
* Subsequent subscription messages can produce underflows or unresolved tickets.

Use:

```js
client.subscribe(...)
client.psubscribe(...)
client.ssubscribe(...)
```

instead.

## **13.4 RESP3 type on a RESP2 parser**

A RESP3 push or attribute prefix received while the parser is configured for RESP2 produces a fatal parser error.

That failure is handled at the connection layer:

1. The parser throws.
2. The connection emits an error.
3. The socket is destroyed.
4. The connection emits `disconnect`.
5. The client rejects committed pending tickets.

The invalid frame does not reach `ProtocolDemultiplexer`.

---

# **14. Pending Reply Underflow**

An underflow occurs when a frame is routed as a normal reply but:

```js
this.pendingQueue.shift()
```

returns no ticket.

The client creates:

```txt
Class: RawNodeRedisError
Code: REDIS_RESPONSE_WITHOUT_PENDING
Message: Redis response received without a pending command.
```

The error’s `pending` field is the current queue length.

## **14.1 Underflow effects**

| Effect                                | Current behavior                       |
| ------------------------------------- | -------------------------------------- |
| `pendingUnderflows` metric            | Incremented                            |
| `localErrors` metric                  | Incremented                            |
| `lastError`                           | Updated                                |
| Observability counter                 | `pending_underflows_total` incremented |
| Observability record                  | `pending:underflow`                    |
| Client event                          | `pending:underflow` with `{ error }`   |
| Socket restart                        | No                                     |
| Automatic disconnect                  | No                                     |
| Exception thrown to the response loop | No                                     |
| Current frame assigned elsewhere      | No; it is discarded                    |

The response loop continues to later frames.

## **14.2 Common integration causes**

An underflow indicates that the incoming ordinary-reply stream and the committed-ticket FIFO no longer agree.

Source-backed integration risks include:

* Writing a reply-producing command through `client.connection.write()` rather than `sendCommand()`.
* Enabling `parserOptions.pushAsArray` on the main RESP3 connection.
* Sending connection-scoped subscription commands through the main command path.
* Enabling reply suppression or write-only behavior on the main command connection.
* Directly shifting or clearing `pendingQueue`.
* A protocol-shaping mismatch between parser configuration and server output.

## **14.3 Handling the event**

```js
redis.on('pending:underflow', ({ error }) => {
  console.error('Redis reply correlation underflow:', {
    code: error.code,
    pending: error.pending,
    message: error.message,
  });
});
```

The event listener is invoked through `_emitSafe()`, so a listener exception is suppressed.

> **No automatic repair**
>
> The current client records and emits the underflow but does not restart the connection automatically. Stop bypassing the client dispatch path and replace the affected client instance when reply alignment cannot be trusted.

---

# **15. Caller Settlement and Wire Settlement**

A ticket maintains two separate completion states.

| State dimension | Meaning                                                   |
| --------------- | --------------------------------------------------------- |
| Caller settled  | The Promise has resolved or rejected                      |
| Wire settled    | The matching reply or transport outcome has been consumed |

## **15.1 Normal completion**

```txt
caller settled = false
wire settled   = false
        │
        ▼
normal reply arrives
        │
        ▼
caller settled = true
wire settled   = true
```

## **15.2 Timeout after commitment**

```txt
caller settled = false
wire settled   = false
committed      = true
        │
        ▼
timeout
        │
        ▼
caller settled = true
wire settled   = false
ticket         = tombstone
        │
        ▼
late reply arrives
        │
        ▼
caller settled = true
wire settled   = true
ticket removed from queue
```

## **15.3 Tombstone predicate**

A ticket is a tombstone when:

```txt
callerSettled === true
wireSettled === false
committedAt > 0
```

Both timed-out and aborted committed tickets can satisfy this predicate.

---

# **16. Timeout and Abort Lifecycle**

## **16.1 Timeout start**

The ticket’s timeout is configured before the envelope is submitted to the connection.

The timer therefore includes:

* Offline-queue waiting.
* Online-batch waiting.
* Backpressure delay.
* Socket writing.
* Redis command execution.
* Reply transit and parsing.

## **16.2 Direct command timeout**

The direct command message is:

```txt
Redis command timed out after <timeoutMs>ms.
```

with code:

```txt
REDIS_COMMAND_TIMEOUT
```

## **16.3 Direct command abort**

The direct command message is:

```txt
Redis command aborted.
```

with code:

```txt
REDIS_COMMAND_ABORTED
```

## **16.4 Pipeline ticket messages**

Pipeline tickets use:

```txt
Redis pipeline command timed out after <timeoutMs>ms.
Redis pipeline command aborted.
```

with the same timeout and abort codes.

## **16.5 Error fields**

Ticket timeout and abort errors can include:

```txt
name
code
command
ticketId
delivery
ambiguous
retryClass
```

`ambiguous` becomes true when the ticket had already committed.

## **16.6 Error-class nuance**

The timeout factory constructs a native `Error` and sets:

```js
error.name = 'RawNodeRedisError';
```

The error is augmented with ticket fields, but it is not necessarily an instance of the exported `RawNodeRedisError` class.

Use `error.code` and delivery fields for control flow.

## **16.7 Timer references**

Ticket timeout timers are unreferenced only when:

```js
client.options.unrefTimers === true
```

Current computed profile defaults are:

```txt
compat:     false
enterprise: true
```

## **16.8 Timeout is not Redis cancellation**

Neither timeout nor abort:

* Removes bytes already committed to the socket stream.
* Sends a cancellation command to Redis.
* Rolls back Redis state.
* Proves that Redis skipped the command.
* Automatically retries the command.

---

# **17. Cancellation Before Commitment**

## **17.1 Single-command envelope**

A single-command envelope is considered abandoned when its one ticket was canceled before commitment.

When the transport reaches that envelope:

1. `commit()` detects abandonment.
2. The envelope becomes `expired`.
3. Encoded chunks are released.
4. The ticket is not added to `pendingQueue`.
5. No command bytes are written.

```txt
timeout or abort
before commitment
       │
       ▼
caller rejects
       │
       ▼
envelope expires
       │
       ▼
no Redis request
```

## **17.2 Pipeline envelope**

A pipeline envelope is abandoned only when **every** ticket reports pre-commit cancellation.

```js
this.tickets.every((ticket) => ticket.abandoned === true)
```

> **Pipeline cancellation boundary**
>
> If only one pipeline ticket times out or aborts before commitment while another ticket remains active, the envelope is not abandoned. The complete encoded pipeline can still commit and write, including the command whose caller has already settled.

The canceled ticket then becomes a committed wire placeholder and must consume its eventual reply.

## **17.3 Shared pipeline `AbortSignal`**

All tickets in one `_executePipeline()` call receive the same supplied signal.

An abort before commitment normally aborts every still-pending ticket, allowing the whole pipeline envelope to expire. An abort after commitment creates multiple tombstones until the replies or a connection reset settle them.

## **17.4 `Promise.all()` does not cancel sibling tickets**

Pipeline completion is built with:

```js
Promise.all(tickets.map((ticket) => ticket.promise))
```

When one Promise rejects:

* The pipeline Promise rejects.
* Other ticket lifecycles continue.
* Their replies must still be consumed.
* They remain in the FIFO if committed.

---

# **18. Direct Commands and Pipeline Timeout Hooks Differ**

Direct command tickets configure hooks that:

* Increment timeout or abort metrics.
* Increment ambiguous-write metrics when applicable.
* Record observability data.
* Emit `command:timeout` or `command:abort`.
* Re-evaluate tombstone pressure immediately.

Pipeline tickets configure hooks that:

* Increment timeout or abort metrics.
* Increment ambiguous-write metrics when applicable.
* Increment the corresponding observability counter.

They do **not** currently:

* Emit `command:timeout`.
* Emit `command:abort`.
* Record the direct command timeout/abort detail record.
* Call `_scheduleTombstonePressureCheck()` immediately.

> **Current pipeline pressure behavior**
>
> A pipeline timeout can create tombstones without immediately scheduling the client’s tombstone age timer. Pressure is recalculated when another normal reply is consumed, or when another direct command timeout or abort invokes the pressure check.

---

# **19. Late Reply Handling**

## **19.1 Late successful reply**

When a successful reply reaches a caller-settled ticket:

* The reply is not exposed to the caller.
* The ticket wire side becomes settled.
* Its state becomes `late_reply_discarded`.
* The ticket leaves the queue.
* `lateReplies` increments.
* `late_replies_total` increments.
* A `command:late-reply` observability record is created.

The original timeout or abort rejection remains the caller’s result.

## **19.2 Late Redis error reply**

When a Redis error reaches a caller-settled ticket:

* The error consumes the correct FIFO position.
* The caller is not rejected a second time.
* The ticket wire side becomes settled.
* The original timeout or abort remains the caller’s result.

The current response handler still increments:

```txt
commandsRejected
redisErrors
```

It does not increment the client’s `lateReplies` counter for a late Redis error reply because the returned late outcome from `rejectWire()` is not inspected by that branch.

## **19.3 Duplicate wire settlement**

If ticket wire settlement is attempted after `_wireSettled` is already true, the ticket returns a late/ignored outcome and does not settle the caller again.

---

# **20. Tombstone Statistics**

`WireReplyQueue.tombstoneStats()` scans the current pending queue.

It returns:

| Field               | Meaning                                                     |
| ------------------- | ----------------------------------------------------------- |
| `count`             | Number of committed, caller-settled, wire-unsettled tickets |
| `oldestCreatedAt`   | Earliest `createdAt` among current tombstones               |
| `oldestCommittedAt` | Earliest `committedAt` among current tombstones             |
| `oldestAgeMs`       | Current time minus `oldestCreatedAt`                        |

## **20.1 Age is measured from ticket creation**

Although the result also contains `oldestCommittedAt`, `oldestAgeMs` is calculated from:

```txt
oldestCreatedAt
```

The configured `maxTombstoneAgeMs` policy therefore compares against time since ticket creation, not time since commitment or caller timeout.

## **20.2 Time complexity**

`tombstoneStats()` walks every queue node.

```txt
Time complexity: O(N)
Additional collection allocation: none
```

It is called:

* After direct command timeout.
* After direct command abort.
* After each consumed normal reply.
* From its scheduled age timer.
* By some operational pressure/health integrations.

## **20.3 Timeout and abort tombstones share one budget**

The ticket predicate does not distinguish why the caller settled.

The same count can include:

* Timed-out commands.
* Aborted commands.

> **Code/Message Mismatch**
>
> The pressure error message refers to “command timeout tombstones,” but executable tombstone detection also includes committed aborted tickets.

---

# **21. Tombstone Policy Options**

| Option                                   | `compat` default | `enterprise` default | Current interpretation                      |
| ---------------------------------------- | ---------------: | -------------------: | ------------------------------------------- |
| `timeouts.defaultMs`                     |              `0` |               `5000` | Default caller timeout; `0` disables        |
| `timeouts.maxTombstones`                 |          `10000` |              `10000` | Count budget; `0` disables count pressure   |
| `timeouts.maxTombstoneAgeMs`             |          `60000` |              `60000` | Oldest-age budget; `0` disables age timer   |
| `timeouts.disconnectOnTombstonePressure` |          `false` |               `true` | Whether pressure resets the main connection |
| `unrefTimers`                            |          `false` |               `true` | Controls ticket timeout timer referencing   |

## **21.1 Count threshold**

Count pressure is detected when:

```txt
stats.count > maxTombstones
```

The comparison is strictly greater than.

With `maxTombstones: 10000`:

```txt
10000 tombstones ─► within count budget
10001 tombstones ─► over count budget
```

## **21.2 Age threshold**

Age pressure is detected when:

```txt
stats.oldestAgeMs >= maxTombstoneAgeMs
```

The age comparison is inclusive.

## **21.3 Disabled thresholds**

After numeric conversion:

* A zero or negative count threshold is treated as disabled.
* A zero or negative age threshold is treated as disabled.

## **21.4 Tombstone age timer**

When tombstones exist but have not yet reached the age threshold, the client schedules a timer for the remaining age.

That timer is always unreferenced when the runtime supports `unref()`, independently of the `unrefTimers` option.

Only one tombstone age timer is retained at a time. A new pressure check clears and replaces the previous timer.

---

# **22. Tombstone Pressure Flow**

```txt
timeout / abort / normal reply
             │
             ▼
clear previous age timer
             │
             ▼
scan pendingQueue for tombstones
             │
             ├─► no tombstones
             │      └─► return
             │
             ▼
compare count and oldest age
             │
      ┌──────┴────────┐
      │               │
      ▼               ▼
within budget      over budget
      │               │
      ▼               ├─► increment tombstone_pressure_total
schedule age timer    ├─► record tombstone:pressure
                      ├─► emit tombstone:pressure
                      │
                      ▼
       disconnectOnTombstonePressure?
                 │
            ┌────┴────┐
            │         │
            ▼         ▼
           no        yes
            │         │
            │         ├─► create REDIS_TOMBSTONE_PRESSURE
            │         ├─► reject all pending tickets
            │         └─► connection.reconnect(
            │                reason: "tombstone-pressure"
            │             )
            │
            ▼
      tombstones remain until replies,
      another reset, or shutdown
```

## **22.1 Pressure event payload**

The event receives:

```js
{
  count,
  oldestCreatedAt,
  oldestCommittedAt,
  oldestAgeMs,
  maxCount,
  maxAgeMs,
  overCount,
  overAge,
}
```

## **22.2 Pressure error**

When reset is enabled, the client creates:

```txt
Class: RawNodeRedisError
Code: REDIS_TOMBSTONE_PRESSURE
Message: Redis command timeout tombstones exceeded the configured safety budget.
Delivery: possibly_written
Ambiguous: true
Fatal: true
Pending: current pending queue length
Details: pressure event payload
```

## **22.3 Event precedes reset**

`tombstone:pressure` is emitted before the client rejects the queue or restarts the connection.

Listener return values do not prevent the reset.

## **22.4 Reset guard**

`_tombstoneResetting` prevents reentrant pressure resets.

The flag is cleared in a microtask after the reset sequence.

## **22.5 Reset effects**

The reset sequence:

1. Rejects every pending ticket.
2. Clears the tombstone timer.
3. Emits `pending:empty`.
4. Calls the lower connection’s `reconnect()` with reason `tombstone-pressure`.
5. Causes the normal client disconnect handler to run.
6. Invalidates locally tracked script and Function loaded-state.
7. Emits `disconnect`.
8. Opens and bootstraps a new socket.

The disconnect handler calls `_rejectAllPending()` again after the pressure path has already emptied the queue. A repeated `pending:empty` event is therefore possible.

---

# **23. Pressure Without Automatic Reset**

When:

```js
timeouts: {
  disconnectOnTombstonePressure: false,
}
```

the client still:

* Updates pressure observability.
* Emits `tombstone:pressure`.

It does not:

* Reject the pending queue.
* Restart the socket.
* Remove tombstones.
* Retry commands.

Once an over-budget state is detected, that invocation does not schedule another age timer. Pressure is reconsidered only when another action invokes `_scheduleTombstonePressureCheck()`.

---

# **24. Bulk Pending Rejection**

The client rejects every committed ticket through:

```js
this.pendingQueue.rejectAll(error, delivery);
```

This operation clears the queue and calls each ticket’s transport-rejection path.

## **24.1 Common triggers**

| Trigger                  | Typical supplied delivery | Meaning                                       |
| ------------------------ | ------------------------- | --------------------------------------------- |
| Unexpected disconnect    | `possibly_written`        | Redis execution is uncertain                  |
| Tombstone-pressure reset | `possibly_written`        | Outstanding commands are treated as ambiguous |
| Hard `disconnect()`      | `possibly_written`        | Pending work is forcefully abandoned          |
| Non-graceful `close()`   | `possibly_written`        | Pending work is rejected during shutdown      |
| Failed graceful drain    | `possibly_written`        | Client closes before every reply arrives      |

## **24.2 Tombstones are not rejected twice to callers**

For a tombstone, the caller is already settled.

Bulk rejection settles its wire side and removes its queue position, but it does not reject the caller’s Promise again.

## **24.3 Unsettled callers**

A still-pending caller receives the supplied error augmented with ticket delivery metadata.

## **24.4 No command replay**

After bulk rejection, the client does not resubmit those committed commands after reconnect.

This avoids silently repeating operations that may already have executed.

## **24.5 Shared error-object behavior**

The queue supplies the same bulk-rejection error object to each ticket. Ticket augmentation mutates diagnostic fields such as `ticketId`, `delivery`, and `retryClass`.

Do not assume that bulk-rejected commands receive distinct Error object identities or permanently unique per-ticket fields on that shared object. Treat the bulk error’s delivery and ambiguity classification as the durable operational signal.

---

# **25. Interaction With `drain()`**

`drain()` waits in two stages:

1. Wait for the main connection’s write batch and socket backpressure to drain.
2. Wait for `pendingQueue.length` to reach zero.

Tombstones remain part of `pendingQueue`, so graceful drain waits for:

* Their late Redis replies.
* A disconnect that rejects the queue.
* A pressure reset.
* Drain abort.
* Drain timeout.

## **25.1 Drain timeout does not itself clear tickets**

A direct call to:

```js
await client.drain(...)
```

can reject with a drain timeout while the pending queue remains populated.

The higher-level `close()` method catches a failed graceful drain and then rejects all pending tickets before continuing shutdown.

## **25.2 `pending:empty` as the completion signal**

After the transport has drained, `drain()` listens for:

```txt
pending:empty
disconnect
AbortSignal abort
timeout
```

Repeated `pending:empty` events are harmless because the drain Promise removes its listeners when first settled.

---

# **26. Relevant Events**

| Event                 | Payload                       | Origin                              | When it fires                                                      | Listener-error behavior     | Notes                                                 |
| --------------------- | ----------------------------- | ----------------------------------- | ------------------------------------------------------------------ | --------------------------- | ----------------------------------------------------- |
| `tracking:invalidate` | `{ keys }`                    | Demultiplexer                       | Recognized `invalidate` push                                       | Suppressed by `_emitSafe()` | No ticket removed                                     |
| `pubsub:push`         | `{ type, data }`              | Demultiplexer                       | Recognized Pub/Sub push or acknowledgement                         | Suppressed by `_emitSafe()` | Low-level event                                       |
| `push`                | `{ type, data }`              | Demultiplexer                       | Unrecognized push type                                             | Suppressed by `_emitSafe()` | Not emitted for tracking or recognized Pub/Sub pushes |
| `pending:empty`       | `{ pending: 0 }`              | Response handling or bulk rejection | Committed FIFO becomes or is forced empty                          | Suppressed by `_emitSafe()` | Can repeat; can precede Promise settlement            |
| `pending:underflow`   | `{ error }`                   | Response handling                   | Normal reply arrives with no ticket                                | Suppressed by `_emitSafe()` | Does not restart connection                           |
| `command:timeout`     | `{ command, error }`          | Direct command ticket               | Direct command caller times out                                    | Suppressed by `_emitSafe()` | Not emitted by current pipeline hooks                 |
| `command:abort`       | `{ command, error }`          | Direct command ticket               | Direct command caller aborts                                       | Suppressed by `_emitSafe()` | Not emitted by current pipeline hooks                 |
| `tombstone:pressure`  | Pressure-details object       | Tombstone policy                    | Count or age budget is exceeded                                    | Suppressed by `_emitSafe()` | Emitted before optional reset                         |
| `disconnect`          | `{ hadError, status, error }` | Main connection integration         | Main connection is lost or restarted                               | Suppressed by `_emitSafe()` | Rejects pending tickets first                         |
| `error`               | Error                         | Main connection integration         | Connection/parser/bootstrap reports an error and a listener exists | Suppressed by `_emitSafe()` | Fatal parser errors can lead to disconnect            |

When external event dispatching is enabled, `_emitSafe()` can also forward these events under:

```txt
redis:<event>
```

For example:

```txt
redis:tombstone:pressure
redis:pending:underflow
redis:tracking:invalidate
```

---

# **27. Error Inventory**

| Error / Code                     | Origin                                 | Trigger                                                  | Delivery path                                    | Notes                                  |
| -------------------------------- | -------------------------------------- | -------------------------------------------------------- | ------------------------------------------------ | -------------------------------------- |
| `REDIS_COMMAND_TIMEOUT`          | `CommandTicket`                        | Ticket timer expires                                     | Command Promise rejection                        | Can be ambiguous after commitment      |
| `REDIS_COMMAND_ABORTED`          | `CommandTicket`                        | AbortSignal aborts ticket                                | Command Promise rejection                        | Can be ambiguous after commitment      |
| `REDIS_RESPONSE_WITHOUT_PENDING` | `RawNodeRedis`                         | Routed normal reply has no ticket                        | `pending:underflow` event                        | Does not reject a command Promise      |
| `REDIS_TOMBSTONE_PRESSURE`       | `RawNodeRedis`                         | Tombstone count or age exceeds budget with reset enabled | Bulk pending rejection and reconnect             | Fatal and ambiguous                    |
| `REDIS_DISCONNECT`               | `RawNodeRedis` fallback                | Disconnect payload contains no error                     | Bulk pending rejection and `disconnect` event    | Usually classified as possibly written |
| `REDIS_CLIENT_CLOSED`            | `RawNodeRedis` shutdown paths          | Client closes or disconnects with pending tickets        | Bulk Promise rejection                           | Shutdown-specific message varies       |
| Parser protocol error code       | `RespParser` through `RedisConnection` | Malformed or unsupported RESP input                      | Connection error, socket destruction, disconnect | Exact code depends on parser failure   |
| Redis error token                | Redis reply parser                     | Redis returns an error reply                             | One command Promise rejection                    | External Redis message may vary        |

## **27.1 Underflow error shape**

```js
{
  name: 'RawNodeRedisError',
  code: 'REDIS_RESPONSE_WITHOUT_PENDING',
  message: 'Redis response received without a pending command.',
  pending: 0,
}
```

## **27.2 Timeout delivery interpretation**

| Timeout delivery        | Interpretation                                                              |
| ----------------------- | --------------------------------------------------------------------------- |
| `queued_offline`        | Command was retained locally and had not been committed                     |
| `admitted`              | Accepted into online batching but not yet committed                         |
| `committed`             | FIFO position was reserved; Redis execution is uncertain                    |
| `possibly_written`      | Socket writing began or connection state is ambiguous                       |
| `written_reply_missing` | All encoded parts were handed to `socket.write()` but no reply was consumed |
| `reply_received`        | Not a caller timeout state; the wire reply was consumed                     |

---

# **28. Metrics and Observability**

## **28.1 Basic client metrics**

| Metric              | Update condition                                               |
| ------------------- | -------------------------------------------------------------- |
| `pending`           | Current queue length returned from `metrics()`                 |
| `maxPendingSeen`    | Highest queue length after commitment                          |
| `pendingUnderflows` | Normal reply arrived without a ticket                          |
| `lateReplies`       | Late successful reply was consumed                             |
| `timeouts`          | Direct or pipeline ticket timed out                            |
| `aborts`            | Direct or pipeline ticket aborted                              |
| `ambiguousWrites`   | Timeout or abort occurred after commitment                     |
| `commandsResolved`  | Non-late successful reply                                      |
| `commandsRejected`  | Admission rejection or Redis error handling, depending on path |
| `redisErrors`       | Redis error reply processed                                    |
| `pushes`            | Generic unrecognized `push` events only                        |

## **28.2 Demultiplexer snapshot**

`client.snapshot().protocol` contains:

```js
{
  replies,
  pushes,
  attributes,
  invalidations,
  pubsubPushes,
  hasPendingAttributes,
}
```

Unlike the basic client `pushes` counter, the demultiplexer’s `pushes` count includes every parser frame identified as a push.

## **28.3 Observability names**

| Name                           | Kind          | Update                                     |
| ------------------------------ | ------------- | ------------------------------------------ |
| `pending_commands`             | Gauge         | Commitment, reply shift, or bulk rejection |
| `pending_underflows_total`     | Counter       | Pending underflow                          |
| `late_replies_total`           | Counter       | Late successful reply                      |
| `timeouts_total`               | Counter       | Ticket timeout                             |
| `aborts_total`                 | Counter       | Ticket abort                               |
| `tombstones`                   | Gauge         | Pressure check with at least one tombstone |
| `oldest_tombstone_age_seconds` | Gauge         | Pressure check with at least one tombstone |
| `tombstone_pressure_total`     | Counter       | Budget exceeded                            |
| `command:late-reply`           | Flight record | Late successful reply                      |
| `pending:underflow`            | Flight record | Underflow                                  |
| `tombstone:pressure`           | Flight record | Tombstone budget exceeded                  |

## **28.4 Current metric nuances**

* Late Redis error replies do not increment the basic `lateReplies` counter.
* Attribute-wrapped replies increment the protocol `attributes` counter rather than protocol `replies`.
* The basic client `pushes` counter excludes invalidation and recognized Pub/Sub pushes.
* Tombstone gauges are updated only when at least one tombstone exists. The pressure-check function returns before explicitly setting those gauges back to zero after the final tombstone disappears.
* Pipeline timeouts increment timeout counters but do not immediately schedule a pressure scan.

---

# **29. Redis Request/Reply Separation**

## **29.1 Ordinary successful command**

| Layer                  | Behavior                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| RawNode Redis sends    | One RESP-encoded command through the main connection              |
| Redis normally replies | ⚠️ **External Redis behavior:** command-specific successful reply |
| RawNode Redis exposes  | Parsed value through the command Promise                          |
| Queue effect           | One ticket is removed                                             |

## **29.2 Redis error reply**

| Layer                  | Behavior                                                                |
| ---------------------- | ----------------------------------------------------------------------- |
| RawNode Redis sends    | One RESP-encoded command                                                |
| Redis normally replies | ⚠️ **External Redis behavior:** an error frame                          |
| RawNode Redis exposes  | Rejected Promise with the parsed Redis error augmented by ticket fields |
| Queue effect           | One ticket is removed                                                   |

## **29.3 RESP3 push**

| Layer                 | Behavior                                               |
| --------------------- | ------------------------------------------------------ |
| RawNode Redis sends   | No corresponding command is required for a server push |
| Redis normally sends  | ⚠️ **External Redis behavior:** a RESP3 push frame     |
| RawNode Redis exposes | Tracking, Pub/Sub, or generic push event               |
| Queue effect          | No ticket is removed                                   |

## **29.4 Caller timeout followed by late reply**

| Layer                  | Behavior                                                        |
| ---------------------- | --------------------------------------------------------------- |
| RawNode Redis sends    | Command may already have been committed or written              |
| Redis normally replies | ⚠️ **External Redis behavior:** eventual success or error reply |
| RawNode Redis exposes  | Original timeout rejection; late reply is not returned          |
| Queue effect           | Tombstone remains until the late reply consumes its position    |

---

# **30. Example — Observe a Timed-Out Wire Command Safely**

This example deliberately runs a blocking command on the main connection so that the local timeout can occur first.

> **Prerequisite**
>
> The Redis list `docs:timeout:queue` must remain empty during the example. Redis blocking-command behavior is external Redis behavior.

```js
import RawNodeRedis from 'rawnode-redis/client';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  roles: {
    enabled: false,
  },
});

redis.on('error', (error) => {
  console.error('Redis connection error:', {
    code: error.code,
    message: error.message,
  });
});

redis.on('command:timeout', ({ command, error }) => {
  console.error('Redis command timeout:', {
    command,
    ticketId: error.ticketId,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['DEL', 'docs:timeout:queue']);

  try {
    await redis.sendCommand(
      ['BLPOP', 'docs:timeout:queue', '5'],
      {
        dedicated: false,
        timeoutMs: 100,
      },
    );
  } catch (error) {
    console.error({
      code: error.code,
      delivery: error.delivery,
      ambiguous: error.ambiguous,
      retryClass: error.retryClass,
    });
  }
} finally {
  // Do not wait for the outstanding blocking reply during this demonstration.
  await redis.close({
    drain: false,
    timeoutMs: 1_000,
  });
}
```

After commitment, the timeout is normally ambiguous. The caller rejection does not prove that Redis canceled or skipped the command.

---

# **31. Example — Configure and Observe Tombstone Pressure**

```js
import RawNodeRedis from 'rawnode-redis/client';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  timeouts: {
    defaultMs: 2_000,
    maxTombstones: 100,
    maxTombstoneAgeMs: 30_000,
    disconnectOnTombstonePressure: true,
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

redis.on('tombstone:pressure', (details) => {
  console.error('Redis tombstone pressure:', {
    count: details.count,
    oldestAgeMs: details.oldestAgeMs,
    overCount: details.overCount,
    overAge: details.overAge,
  });
});

redis.on('disconnect', ({ error }) => {
  console.error('Redis connection reset:', {
    code: error?.code,
    message: error?.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  // Application commands...
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

The pressure event does not prove that the Redis server failed. It reports that caller-settled wire positions exceeded the configured local safety budget.

---

# **32. Example — Observe RESP3 Tracking Pushes**

> **Prerequisites**
>
> The Redis server must support the configured RESP3 and client-tracking commands. Server support and invalidation delivery are external Redis behavior.

```js
import RawNodeRedis from 'rawnode-redis/client';

const redis = new RawNodeRedis({
  protocol: 3,
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  tracking: {
    enabled: true,
    mode: 'optin',
  },
});

redis.on('error', (error) => {
  console.error('Redis error:', error);
});

redis.on('tracking:invalidate', ({ keys }) => {
  const printable = keys.map((key) => (
    Buffer.isBuffer(key) ? key.toString('utf8') : String(key)
  ));

  console.log('Invalidated keys:', printable);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const cache = redis.trackingCache();
  await cache.getRedis('account:42');
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

The invalidation push does not consume the pending ticket for another command.

---

# **33. Performance and Resource Characteristics**

## **33.1 Queue operations**

Normal command reply correlation uses:

```txt
push:  O(1)
shift: O(1)
```

Bulk queue clearing and tombstone scans are:

```txt
O(N)
```

where `N` is the number of committed pending tickets.

## **33.2 Tombstone scan frequency**

A full queue scan can occur:

* After every direct timeout.
* After every direct abort.
* After every consumed normal reply.
* When the tombstone age timer fires.

A large pending queue therefore increases the cost of each pressure evaluation.

## **33.3 Tombstone memory**

A timed-out or aborted committed ticket releases:

* Its command argument preview.
* Promise resolver and rejector references.
* Timeout timer.
* AbortSignal listener.

It remains retained by the queue with lifecycle state and metadata until wire settlement or reset.

## **33.4 Queue-node reuse**

Up to 4096 removed linked-list nodes can be retained for reuse. Their `value` references are cleared before pooling.

## **33.5 Demultiplexing cost**

Push routing inspects the first push element and, for recognized types, forwards the existing parsed list. It does not clone every push payload.

## **33.6 Timer behavior**

* Ticket timers follow `unrefTimers`.
* Tombstone age timers are always unreferenced.
* Only one tombstone age timer is stored by the client.

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **34. Confirmed Limitations and Operational Boundaries**

## **34.1 Reply correlation is FIFO-only**

There is no reply-to-ticket lookup by ID. Any operation that changes queue order can corrupt correlation.

## **34.2 The main pending queue is unbounded**

`maxPendingCommands` does not reject or throttle command admission.

## **34.3 `pushAsArray` can break demultiplexing**

Bare RESP3 push arrays cannot be reliably distinguished from ordinary array replies by the current demultiplexer.

## **34.4 Raw subscription commands do not belong on the main command path**

Use `PubSubManager`-backed subscription APIs.

## **34.5 Direct main-connection writes bypass tickets**

A reply-producing `connection.write()` can cause underflow.

## **34.6 Main-connection reply suppression is incompatible with normal commands**

Configuring the main connection with write-only or reply-off behavior can leave command tickets without replies. The nested publisher connection is the implemented reply-suppressed publishing path.

## **34.7 Timeout is not cancellation**

A committed timed-out command can execute and can mutate Redis state.

## **34.8 Individual pipeline cancellation does not necessarily prevent writing**

The pipeline envelope expires only when every ticket is abandoned before commitment.

## **34.9 Pipeline timeout hooks are less extensive than direct-command hooks**

They do not currently emit direct timeout/abort events or immediately schedule tombstone pressure evaluation.

## **34.10 Late successful and late error metrics differ**

Only late successful replies increment the basic `lateReplies` counter.

## **34.11 Tombstone age starts at ticket creation**

It is not measured from timeout time or commitment time.

## **34.12 Aborted tickets count toward tombstone pressure**

The pressure error message mentions timeout tombstones, but the predicate also includes aborts.

## **34.13 Underflow does not trigger automatic repair**

The frame is discarded, an event is emitted, and response processing continues.

## **34.14 RESP3 reply attributes are not part of the public success value**

They are stored only on the internal ticket.

## **34.15 Error-associated RESP3 attributes are not exposed**

The current Redis-error branch does not attach routed attributes to the rejected error.

## **34.16 `pending:empty` is not a one-shot event**

It can be emitted:

* When the final reply ticket is shifted.
* During bulk rejection.
* Again during a reconnect-triggered disconnect.
* Even when the queue has already been emptied by an earlier step.

## **34.17 `pending:empty` can precede Promise settlement**

Do not use it as proof that all caller continuations completed.

## **34.18 Tombstone pressure is activity-driven**

When automatic reset is disabled and the queue is already over budget, repeated events require another pressure-check trigger.

## **34.19 Bulk rejection can reuse one Error object**

Do not assume a unique Error identity for every pending command rejected in one bulk operation.

## **34.20 No automatic command replay is implemented**

Commands rejected after possible writing remain application-level reconciliation concerns.

---

# **35. Chapter Summary**

The main `RawNodeRedis` connection correlates replies through a FIFO containing only committed `CommandTicket` objects.

The core flow is:

```txt
envelope commits
      │
      ▼
ticket enters pendingQueue
      │
      ▼
parser emits application frame
      │
      ▼
demultiplexer classifies frame
      │
      ├─► push
      │      └─► tracking / Pub/Sub / generic event
      │           no ticket removed
      │
      └─► reply
             └─► shift one ticket
                    ├─► resolve
                    ├─► reject with Redis error
                    ├─► discard late result
                    └─► report underflow when absent
```

Timeout and abort settle the caller independently from the wire. A committed, caller-settled ticket remains as a tombstone so its eventual reply cannot settle the next command.

The tombstone policy monitors count and oldest age. It can emit `tombstone:pressure`, reject outstanding tickets as ambiguous, and restart the main connection when configured. This reset preserves future reply alignment, but it does not cancel Redis execution or make ambiguous commands safe to replay automatically.

Reply: “Begin Chapter 6” to continue.
