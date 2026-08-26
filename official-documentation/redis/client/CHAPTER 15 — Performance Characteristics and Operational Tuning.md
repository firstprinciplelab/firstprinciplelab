# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 15 — Performance Characteristics and Operational Tuning**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/utils/queue.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/commands/methods.js`, `src/redis/core/pubsub.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/utils/json-stringify-worker.js`, `src/redis/utils/json-pool.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/features/tracking/ClientTrackingCache.js`, `src/redis/observability/index.js`, `src/redis/observability/RedisMetrics.js`, `src/redis/observability/FlightRecorder.js`, `src/redis/observability/RedisHealth.js`, `src/redis/utils/scripts.js`, `src/redis/utils/streams.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/skins/fluent/transaction.js`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` coordinates several performance-sensitive stages: synchronous command validation and RESP encoding, transport admission and write batching, socket backpressure, committed reply correlation, timeout tombstones, optional worker-thread JSON processing, Pub/Sub handler scheduling, connection-role pooling, client-side caching, and observability.

The client does not provide one universal “performance mode.” Its options control different resources and different bottlenecks:

```txt
command preparation
       │
       ▼
encoded Buffer[] retention
       │
       ▼
offline or online transport queue
       │
       ▼
socket write batching and backpressure
       │
       ▼
committed pending-reply FIFO
       │
       ▼
RESP parsing and Promise settlement
```

Additional subsystems have their own independent limits:

```txt
role pools
Pub/Sub handler backlog
JSON worker jobs
Stream consumers
tracking-cache entries
metric series
diagnostic history
```

Operational tuning must therefore begin with measured pressure at the relevant stage rather than treating a single queue, timeout, worker count, or batch size as a complete client-performance control.

---

# **2. What Performance Problems Does the Client Solve?**

## **2.1 Challenge 1 — Redis commands contain many small protocol parts**

A command such as:

```js
['SET', 'account:42', 'active']
```

requires a RESP array header, one bulk header per argument, argument bytes, and CRLF separators.

The current client uses a scatter/gather-style `Buffer[]` command representation rather than concatenating the complete command into one large Buffer before transport admission.

## **2.2 Challenge 2 — Writing every Buffer immediately increases socket-call overhead**

The connection can collect several command envelopes and flush their parts together with:

```txt
process.nextTick()
socket.cork()
socket.write()
socket.uncork()
```

This allows multiple commands arriving in the same execution turn to share a flush while preserving command order.

## **2.3 Challenge 3 — Socket backpressure must stop further writing**

When:

```js
socket.write(part)
```

returns `false`, the connection:

1. Marks itself as requiring drain.
2. Stops its current flush loop.
3. Waits for the socket’s `drain` event.
4. Resumes the remaining write batch.

This prevents the client from ignoring Node.js socket backpressure.

## **2.4 Challenge 4 — Redis replies must remain aligned with commands**

The main connection uses a FIFO of committed tickets.

Normal insertion and removal are O(1), but timeout safety adds tombstone scanning after replies and direct command cancellations. Large pending bursts can therefore impose more reply-side CPU work than FIFO removal alone would suggest.

## **2.5 Challenge 5 — Large JSON serialization can delay the event loop**

`publishJSON()` can move selected `JSON.stringify()` work to a lazy worker pool.

The worker path is optional and bounded, but structured cloning, worker messaging, Redis encoding, and socket admission remain main-thread activities.

## **2.6 Challenge 6 — Slow Pub/Sub handlers need bounded scheduling**

Pub/Sub handlers can run concurrently up to a configured limit. Excess handler tasks can enter a bounded backlog or be dropped according to the configured overflow policy.

Handler timeouts report slow work, but they do not cancel the underlying handler Promise.

## **2.7 Challenge 7 — Blocking and connection-scoped work needs separate sockets**

Role pools can isolate blocking commands and transactions from the main command connection.

Each pooled resource is a full duplicate `RawNodeRedis` client, so isolation increases socket count, parser state, queues, manager objects, and memory use.

---

# **3. End-to-End Performance Model**

```txt
Application
    │
    ▼
sendCommand(args)
    │
    ├─ command-array validation
    ├─ command-policy evaluation
    ├─ metadata lookup
    ├─ redacted or copied argument preview
    ├─ RESP Buffer[] encoding
    ├─ CommandTicket + Promise
    ├─ optional timeout timer
    ├─ optional AbortSignal listener
    └─ CommandEnvelope
             │
             ▼
      RedisConnection.submit()
             │
        ┌────┴─────┐
        │          │
        ▼          ▼
 offline queue   online write batch
        │          │
        └────┬─────┘
             ▼
        envelope commit
             │
             ├─ ticket enters pending FIFO
             └─ socket writing begins
                       │
                       ▼
                  Redis server
                       │
                       ▼
                   RespParser
                       │
                       ▼
             ProtocolDemultiplexer
                 ┌─────┴─────┐
                 │           │
                 ▼           ▼
               push        reply
                 │           │
                 │           ├─ shift ticket O(1)
                 │           ├─ settle Promise
                 │           └─ scan pending tombstones O(P)
                 │
                 └─ no ticket consumed
```

The client’s main latency and memory domains are therefore:

| Domain               | Main cost                                                              |
| -------------------- | ---------------------------------------------------------------------- |
| Preparation          | Validation, metadata, previews, encoding, object allocation            |
| Offline retention    | Encoded envelopes, tickets, Promises, caller-owned binary references   |
| Online batching      | Buffer-reference arrays, batch entries, scheduled flushes              |
| Socket writes        | `socket.write()` calls, corked flushes, backpressure                   |
| Pending replies      | Tickets, timers, signal listeners, tombstones                          |
| Parsing              | Chunk retention, aggregate construction, optional copying and decoding |
| Delegated subsystems | Workers, pool clients, Pub/Sub tasks, Stream consumers, caches         |
| Inspection           | Metrics maps, flight records, snapshots, Prometheus formatting         |

---

# **4. Important Performance Defaults**

## **4.1 Profile-dependent client defaults**

| Setting                      | `compat` | `enterprise` | Performance effect                                                    |
| ---------------------------- | -------: | -----------: | --------------------------------------------------------------------- |
| Default command timeout      |      `0` |     `5000ms` | Enterprise creates a timer for every ticket unless overridden         |
| `unrefTimers`                |  `false` |       `true` | Changes process liveness, not timer-allocation cost                   |
| Automatic role pools         | Disabled |      Enabled | Enterprise can move blocking work to pooled duplicate clients         |
| Tombstone-pressure reconnect | Disabled |      Enabled | Enterprise resets the connection when configured budgets are exceeded |
| Observability event dispatch | Disabled |      Enabled | External dispatcher integration adds event-path work when configured  |
| Labeled metrics              |  Enabled |      Enabled | Both profiles collect the default labeled metric series               |
| Flight-recorder capacity     |    `512` |       `2048` | Enterprise retains more diagnostic records                            |

## **4.2 Main connection defaults**

| Setting                |           Default |
| ---------------------- | ----------------: |
| `noDelay`              |            `true` |
| `keepAlive`            |            `true` |
| `keepAliveDelay`       |          `5000ms` |
| `batchThreshold`       |          `16 KiB` |
| `maxWriteBatchBytes`   |          `64 MiB` |
| `maxWriteBatchParts`   |          `65,536` |
| `flushBudgetParts`     |           `8,192` |
| `maxOfflineQueue`      | `1,000` envelopes |
| `maxOfflineQueueBytes` |          `64 MiB` |
| `offlineQueueStrategy` |           `error` |
| `failFastWhenOffline`  |           `false` |

## **4.3 Parser defaults**

| Setting                      |              Default |
| ---------------------------- | -------------------: |
| Buffered-byte limit          |             `64 MiB` |
| Per-reply byte limit         |             `64 MiB` |
| Bulk-string limit            |             `32 MiB` |
| Aggregate-length limit       |          `1,000,000` |
| Line-length limit            |              `1 MiB` |
| Maximum nesting depth        |                `256` |
| Bulk replies as Buffers      |              Enabled |
| Small-bulk defensive copying |             Disabled |
| Parser metrics               |             Disabled |
| Chunk compaction threshold   | `64` consumed chunks |

## **4.4 Delegated subsystem defaults**

| Subsystem                     | Important default                                            |
| ----------------------------- | ------------------------------------------------------------ |
| Pending queue                 | Unbounded; up to `4096` linked-list nodes retained for reuse |
| JSON stringify                | Disabled; `64 KiB` string/binary threshold when enabled      |
| JSON stringify in-flight jobs | `4096`; client configuration cannot lower this below `128`   |
| JSON stringify waiting queue  | Disabled                                                     |
| Pub/Sub connection pool       | `1` lazy subscriber connection                               |
| Pub/Sub handler concurrency   | `64`                                                         |
| Pub/Sub handler backlog       | `10,000`                                                     |
| Pub/Sub overflow              | `drop-oldest`                                                |
| Tracking cache                | `10,000` entries, `64 MiB` estimated bytes                   |
| Blocking role pool maximum    | `16`                                                         |
| Transaction role pool maximum | `8`                                                          |
| Generic role pool maximum     | `2`                                                          |

These are independent controls. For example, reducing the offline queue does not bound the committed pending queue, Pub/Sub backlog, worker jobs, or role-pool waiters.

---

# **5. Command Preparation and Allocation**

`sendCommand()` performs all validation and encoding synchronously before it returns the command Promise.

## **5.1 Direct-command preparation**

For each direct command, the current path can allocate or retain:

| Item                   | Current behavior                           |
| ---------------------- | ------------------------------------------ |
| Command name           | Normalized to uppercase                    |
| Command metadata       | Looked up or returned by policy validation |
| Argument preview       | Redacted preview or `args.slice()`         |
| Encoded parts          | One `Buffer[]`                             |
| Ticket                 | One `CommandTicket`                        |
| Promise                | One Promise owned by the ticket            |
| Timeout timer          | One when `timeoutMs > 0`                   |
| Abort listener         | One when an `AbortSignal` is supplied      |
| Envelope               | One `CommandEnvelope`                      |
| Connection batch entry | One after online admission                 |

Even with event redaction disabled, the client creates a shallow command-array copy for diagnostics:

```js
args.slice()
```

Disabling redaction does not remove preview allocation.

## **5.2 Encoded-part count**

For a command array with `A` arguments, including the Redis command name:

```txt
encoded parts = 1 + (3 × A)
```

The parts are:

```txt
array header
bulk header, argument Buffer, CRLF
bulk header, argument Buffer, CRLF
...
```

Examples:

| Command                | Argument count | Encoded part count |
| ---------------------- | -------------: | -----------------: |
| `PING`                 |            `1` |                `4` |
| `GET key`              |            `2` |                `7` |
| `SET key value`        |            `3` |               `10` |
| `HSET key field value` |            `4` |               `13` |

The envelope then calculates total bytes by walking those parts. The connection validates the parts and creates its own normalized part-array reference list before online batching.

## **5.3 Lifetime of retained references**

Before the envelope is written, it can retain:

* Encoded Buffers.
* Caller-owned Buffers or typed-array memory.
* Command metadata.
* Diagnostic preview values.
* Ticket Promise callbacks.
* Timer and signal state.

After the envelope is completely written:

```js
envelope.release()
```

clears:

```txt
envelope.chunks
envelope.meta
```

When the caller settles, the ticket clears its argument preview and Promise callbacks.

A committed timeout tombstone retains its lifecycle metadata and queue position, but not its original argument preview.

---

# **6. RESP Command Encoding**

`src/redis/utils/encoders.js` is a compatibility re-export. The implementation used by `client.js` resides in:

```txt
src/redis/core/encoders.js
```

## **6.1 No whole-command concatenation in the client hot path**

The client calls:

```js
encodeCommandParts(args)
```

which returns `Buffer[]`.

It does not call the compatibility helper that performs:

```js
Buffer.concat(...)
```

for a complete command.

The same applies to:

* Pipeline encoding.
* Optimized `PUBLISH` encoding.

This avoids one mandatory whole-command concatenation allocation before transport admission.

It does not prove that no copying occurs anywhere in the operation.

## **6.2 Argument conversion and ownership**

| Input                                   | Encoder behavior                                   |
| --------------------------------------- | -------------------------------------------------- |
| Buffer                                  | Reuses the same Buffer object                      |
| String                                  | Measures UTF-8 bytes and allocates a Buffer        |
| Finite number                           | Converts to decimal text and allocates a Buffer    |
| BigInt                                  | Converts to decimal text and allocates a Buffer    |
| Boolean                                 | Reuses a module-level `true` or `false` Buffer     |
| `null`                                  | Reuses a module-level `null` Buffer by default     |
| ArrayBuffer                             | Creates a Buffer over the supplied memory          |
| Typed-array/DataView                    | Creates a Buffer view over the supplied byte range |
| Other value, default compatibility mode | Calls `String(value)` and allocates a Buffer       |
| `undefined`                             | Rejected by default                                |

> **Binary ownership**
>
> Buffers, ArrayBuffers, and typed-array views can remain connected to caller-owned memory until the command is written. Do not modify that memory while an envelope can still be offline-queued, batched, or written.

## **6.3 Encoder limits**

| Limit                     |     Default |
| ------------------------- | ----------: |
| Arguments per command     | `1,000,000` |
| Commands per pipeline     | `1,000,000` |
| Bytes per bulk argument   |   `512 MiB` |
| Encoded bytes per command |     `1 GiB` |

These limits are acceptance ceilings, not recommended command or pipeline sizes.

`RawNodeRedis` calls the module-level encoder functions without passing per-client encoder options. The current client constructor does not expose these canonical encoder limits as `RawNodeRedis` tuning options.

## **6.4 Module-level header caches**

| Cache                             |                                          Bound |
| --------------------------------- | ---------------------------------------------: |
| RESP array headers                |                       Counts `0` through `256` |
| Small bulk headers                |                     Lengths `0` through `1024` |
| Direct-mapped larger bulk headers | `4096` slots for common lengths up to `64 KiB` |
| String publish-channel packets    |                                 `4096` entries |
| Buffer publish-channel packets    |                Weakly keyed by Buffer identity |

These caches are shared at module scope among clients in the same Node.js process.

The string publish-channel cache removes its earliest iterated key when full. It is bounded, but it is not an access-order LRU cache.

## **6.5 Generated method dispatch**

`installCommandMethods(RawNodeRedis)` runs once when the module is evaluated.

The current source installs:

```txt
170 simple command forwarders
6 specialized command methods
4 scan iterators
180 methods total
```

Ordinary generated calls are prototype-method calls. They do not allocate a per-call Proxy.

The fluent pipeline builder is different: every builder creates a mutable state object, builder object, and Proxy.

---

# **7. Online Write Batching**

## **7.1 Admission behavior**

When the main connection is ready, an envelope enters the online write batch.

For a small batch:

```txt
admit envelope
      │
      ▼
schedule process.nextTick(_flushBatch)
```

When the current batch reaches its byte threshold or part threshold:

```txt
admit envelope
      │
      ▼
flush immediately
```

## **7.2 `batchThreshold`**

The default is:

```txt
16 KiB
```

Its current meaning is:

* At or above the threshold, flush immediately.
* Below the threshold, schedule a next-tick flush.
* It is not a delay measured in milliseconds.
* Small batches are still flushed on the next tick.

| Adjustment       | Source-backed tradeoff                                                              |
| ---------------- | ----------------------------------------------------------------------------------- |
| Lower threshold  | More envelopes trigger immediate flushes; less opportunity for same-turn coalescing |
| Higher threshold | More sub-threshold work can collect before the scheduled next-tick flush            |
| `1`              | Any non-empty online batch normally flushes immediately                             |

A higher value does not cause the client to hold a small batch indefinitely.

## **7.3 Corked writes**

Each `_flushBatch()` call executes:

```txt
socket.cork()
multiple socket.write(part) calls
socket.uncork()
```

The connection writes the existing Buffer parts rather than first concatenating the complete batch.

## **7.4 Flush budget**

`flushBudgetParts` defaults to:

```txt
8192 parts
```

One flush invocation stops when:

* The batch is exhausted.
* The part budget is reached.
* Socket backpressure begins.
* A fatal write error occurs.

If parts remain and the socket is writable, another next-tick flush is scheduled.

| Adjustment    | Source-backed tradeoff                                                         |
| ------------- | ------------------------------------------------------------------------------ |
| Lower budget  | Less synchronous part-processing per flush; more scheduled flush continuations |
| Higher budget | More parts processed in one turn; longer flush loops are possible              |

One command argument normally contributes three protocol parts. A budget of 8192 parts is therefore not equivalent to 8192 Redis commands.

## **7.5 Write-batch maxima are rollover controls**

The defaults are:

```txt
maxWriteBatchBytes = 64 MiB
maxWriteBatchParts = 65,536
```

When adding a new envelope would exceed a maximum and a batch already exists, the connection first flushes the existing batch.

These values are not hard rejection limits for a single envelope.

A single envelope larger than one of these values can still be admitted and then processed across one or more flush-budget turns.

## **7.6 Backpressure**

When `socket.write()` returns `false`:

```txt
_needDrain = true
stop writing
wait for socket "drain"
_needDrain = false
resume remaining batch
```

The connection exposes current backpressure and batch sizes through:

```js
redis.snapshot().connection
redis.health().connection
```

`publishFast()` reports a false write result when the publisher is already backpressured, but a later scheduled flush can also encounter backpressure after `publishFast()` has returned.

---

# **8. Offline Queue Performance**

Commands submitted before readiness can be retained as fully encoded envelopes.

## **8.1 What an offline entry retains**

An offline envelope can retain:

* The complete encoded Buffer list.
* Newly allocated string and numeric argument Buffers.
* Caller-owned binary references.
* Command tickets and Promises.
* Per-ticket timers.
* AbortSignal listeners.
* Command metadata.

A pipeline is one offline envelope for queue-count purposes, but it retains every encoded command and every ticket.

## **8.2 Queue bounds**

| Option                 |  Default | Unit                   |
| ---------------------- | -------: | ---------------------- |
| `maxOfflineQueue`      |   `1000` | Envelopes              |
| `maxOfflineQueueBytes` | `64 MiB` | Encoded envelope bytes |
| `offlineQueueStrategy` |  `error` | Overflow action        |
| `failFastWhenOffline`  |  `false` | Admission policy       |

## **8.3 Overflow strategies**

| Strategy                    | Current behavior                                                  |
| --------------------------- | ----------------------------------------------------------------- |
| `error`                     | Reject the incoming envelope and emit a connection error          |
| `drop-oldest`               | Remove older envelopes until the incoming one fits, when possible |
| `drop-newest`               | Reject the incoming envelope                                      |
| `failFastWhenOffline: true` | Reject before placing the envelope in the offline queue           |

## **8.4 Count-versus-byte implications**

A large pipeline can consume:

```txt
1 envelope slot
many command tickets
many encoded parts
substantial byte capacity
```

Conversely, many tiny commands can reach the envelope-count limit before the byte limit.

Tune both limits; neither substitutes for the other.

## **8.5 Zero limits**

The normalized options permit:

```js
maxOfflineQueue: 0
maxOfflineQueueBytes: 0
```

Any non-empty offline envelope then exceeds at least one configured queue budget and follows the selected overflow behavior.

For explicit immediate rejection while disconnected, `failFastWhenOffline: true` more directly expresses that admission policy.

---

# **9. Pending Reply FIFO and Tombstone Cost**

## **9.1 Queue structure**

The committed pending queue is a singly linked `FastQueue`.

| Operation                      | Complexity |
| ------------------------------ | ---------: |
| Append one ticket              |       O(1) |
| Remove one reply ticket        |       O(1) |
| Append `N` pipeline tickets    |       O(N) |
| Reject all pending tickets     |       O(P) |
| Clear all pending tickets      |       O(P) |
| Calculate tombstone statistics |       O(P) |

`P` is the current committed pending-ticket count.

## **9.2 Node pooling**

The client enables linked-list node reuse:

```txt
node pooling = enabled
maximum retained free nodes = 4096
```

When a node leaves the queue, its `value` is set to `undefined` before the node can be pooled.

The pool can retain node objects, but it does not intentionally retain removed command tickets through those nodes.

## **9.3 The pending queue is unbounded**

`WireReplyQueue` does not receive a `maxLength` option from `RawNodeRedis`.

Therefore:

```txt
maxPendingCommands
```

does not reject, throttle, or cap command admission. It is used by health reporting.

Applications that require a hard in-flight-command limit must impose that bound before calling the client.

## **9.4 Important reply-path scan behavior**

After every normal routed reply, the client executes:

```js
this._scheduleTombstonePressureCheck();
```

That method calls:

```js
this.pendingQueue.tombstoneStats();
```

which walks the entire remaining queue—even when no tombstones exist.

For an isolated burst of `P` replies with no new command admission, the queue-node visits can approach:

```txt
(P - 1) + (P - 2) + ... + 1 + 0
= P × (P - 1) / 2
```

This is quadratic cumulative local scan work for that isolated drain sequence.

The same full scan also occurs after:

* A direct command timeout.
* A direct command abort.
* The scheduled tombstone-age timer fires.

> **Operational implication**
>
> A very large pipeline or very large committed in-flight burst can make reply processing materially more expensive than the queue’s O(1) `shift()` operation alone suggests.

Splitting a burst into smaller groups reduces the maximum queue length seen by each scan, but increases envelope preparation, batching, and application coordination. Measure both sides of that tradeoff.

## **9.5 Timeout timer cost**

A positive ticket timeout creates:

* One `setTimeout()`.
* One timeout closure.
* Cleanup work when the command settles.

A supplied `AbortSignal` adds one listener per ticket.

For a pipeline of `N` commands:

```txt
N tickets
N Promises
up to N timeout timers
up to N AbortSignal listeners
```

The enterprise profile enables a `5000ms` default ticket timeout, while the compat profile disables it by default.

`unrefTimers: true` prevents supported ticket timers from independently keeping the process alive. It does not eliminate the timer allocation or callback bookkeeping.

## **9.6 Tombstone safety budgets**

| Option                                       |   Default |
| -------------------------------------------- | --------: |
| `timeouts.maxTombstones`                     |   `10000` |
| `timeouts.maxTombstoneAgeMs`                 | `60000ms` |
| `disconnectOnTombstonePressure` — compat     |   `false` |
| `disconnectOnTombstonePressure` — enterprise |    `true` |

The tombstone age timer is always unreferenced.

Resetting on pressure releases future FIFO alignment by rejecting pending tickets and reconnecting, but it treats outstanding committed work as ambiguous.

---

# **10. RESP Parsing and Memory Retention**

## **10.1 Chunk-oriented input**

The parser appends incoming socket chunks to an array.

It does not concatenate the complete buffered input for every `process()` call.

For incomplete frames, it records:

```txt
head
offset
remaining length
consumed byte count
```

and restores those values when more data is needed.

## **10.2 Bulk-string paths**

| Input layout                            | Current parser behavior                         |
| --------------------------------------- | ----------------------------------------------- |
| Entire bulk payload in one socket chunk | Return a `Buffer.subarray()` view by default    |
| Bulk spans several chunks               | Allocate one output Buffer and copy the pieces  |
| `returnBuffers: false`                  | Convert bulk bytes to UTF-8 text                |
| Small-copy threshold enabled            | Copy same-chunk bulks at or below the threshold |

## **10.3 Retaining socket chunks through Buffer views**

A small same-chunk bulk reply can be a view into a much larger incoming socket Buffer.

If the application stores that small Buffer for a long time, the larger backing allocation can remain retained.

This matters for:

* Long-lived application caches.
* `ClientTrackingCache`, which stores values by reference.
* Pub/Sub handlers retaining Buffer payloads.
* Stream handlers retaining raw field values.

The parser option:

```js
parserOptions: {
  copyBulkStringsBelowBytes: 4096,
}
```

causes eligible small bulk values to be copied into independent Buffers.

| Setting            | Tradeoff                                                                        |
| ------------------ | ------------------------------------------------------------------------------- |
| `0`                | Avoids those defensive copies; small views can retain larger chunks             |
| Positive threshold | Allocates and copies qualifying small bulks; reduces large-chunk retention risk |

## **10.4 Buffer versus string replies**

The default:

```txt
returnBuffers = true
```

avoids UTF-8 decoding for bulk strings.

Setting:

```js
parserOptions: {
  returnBuffers: false,
}
```

converts bulk replies to strings and adds decoding/allocation work.

Use Buffer replies when application code can process bytes directly. Use string replies when the conversion cost is preferable to repeated application-side decoding.

## **10.5 Chunk-array compaction**

The parser compacts consumed chunk references when:

```txt
consumed head count >= compactAfterChunks
or
consumed head count > half of the chunk array
```

The default `compactAfterChunks` is `64`.

| Adjustment   | Source-backed tradeoff                                                                 |
| ------------ | -------------------------------------------------------------------------------------- |
| Lower value  | More frequent `Array.slice()` compaction; fewer consumed chunk references retained     |
| Higher value | Fewer compaction allocations; more consumed chunk-array entries can remain temporarily |

## **10.6 Encoder and parser limits differ**

The default outbound encoder accepts a bulk argument up to:

```txt
512 MiB
```

The default parser accepts an inbound bulk reply up to:

```txt
32 MiB
```

A command can therefore be encodable while a similarly large reply would exceed the parser’s default bulk limit.

When increasing parser limits, account for:

* Buffered socket bytes.
* Per-reply bytes.
* Bulk allocation.
* Aggregate length.
* Application retention.

## **10.7 Parser metrics**

Parser metrics are disabled by default.

Enable them through parser options only when their additional counters are needed:

```js
parserOptions: {
  metrics: true,
}
```

The resulting parser state is exposed under:

```js
redis.snapshot().connection.parser
```

---

# **11. Pipeline Performance**

## **11.1 Synchronous preparation**

A direct pipeline performs these operations before transport submission:

```txt
validate every command
evaluate every command policy
build every command metadata record
encode every command
allocate per-command Buffer[] arrays
allocate one flattened Buffer-reference array
allocate one ticket and Promise per command
configure timers and signals
allocate one envelope
```

This work runs on the calling JavaScript thread.

Large pipelines can delay the event loop before the returned Promise is available to the caller.

## **11.2 Peak preparation memory**

During `encodePipeline()` the encoder temporarily retains:

```txt
one Buffer[] per command
+
one flattened Buffer[] reference array
```

After encoding returns, the temporary per-command array collection becomes eligible for collection, while the flattened array remains in the envelope.

## **11.3 Commitment behavior**

At commitment:

```js
pendingQueue.pushMany(tickets)
```

adds every pipeline ticket to the pending FIFO.

A large pipeline can therefore cause an immediate jump in:

```txt
pending queue length
pending metric
maxPendingSeen
tombstone scan length
```

## **11.4 Result behavior**

Pipeline completion uses:

```js
Promise.all(ticketPromises)
```

The first rejected ticket rejects the returned pipeline Promise, but remaining ticket/reply processing continues.

Detailed mode adds another redaction pass on successful completion:

```js
commands.map(redactedCommandPreview)
```

## **11.5 Pipeline builder retention**

A fluent pipeline builder retains captured command arrays until:

```js
exec()
```

settles and clears its mutable command state in `finally`.

`commands()` allocates shallow copies for inspection.

Do not retain large builders longer than necessary, and do not use one builder concurrently.

## **11.6 Blocking-command boundary**

Pipeline execution does not route blocking commands through the blocking-role pool.

A blocking command inside a pipeline can delay later replies on that pipeline connection.

Use direct role-aware command dispatch when blocking isolation is required.

## **11.7 Pipeline is not command reduction**

⚠️ **External Redis behavior:** a Redis pipeline still represents multiple Redis commands. The client groups their transport preparation and socket writing; it does not combine their server-side execution into one command.

A pipeline is also not a Redis transaction unless the command sequence explicitly uses transaction commands or the transaction API.

## **11.8 Encoder ceiling is not an operational recommendation**

The canonical encoder accepts up to:

```txt
1,000,000 pipeline commands
```

The client would still need to allocate and retain:

* One ticket per command.
* One Promise per command.
* Encoded argument Buffers.
* A flattened parts array.
* Pending queue nodes.
* Timeout timers under a positive default.
* Result-array entries.
* Repeated tombstone scans while replies drain.

---

# **12. Publishing Performance**

## **12.1 Main-connection publish**

The normal acknowledged path uses:

* The optimized PUBLISH encoder.
* One ticket.
* One pending FIFO position.
* Normal reply parsing.
* Promise settlement.

It returns Redis’s parsed reply.

## **12.2 Dedicated publisher**

An enabled publisher creates another `RedisConnection`.

The default dedicated publisher settings are:

```txt
replyOff = true
writeOnly = true
```

After bootstrap, the parser is removed in write-only mode.

`publishFast()` uses a ticketless envelope and therefore avoids:

* `CommandTicket` allocation.
* Pending FIFO insertion.
* Reply correlation.
* Per-command timeout tracking.
* Per-publish Promise settlement.
* Runtime parsing when the parser is removed.

It still uses:

* RESP encoding.
* Envelope allocation.
* Offline queueing.
* Online write batching.
* Socket writes.
* Backpressure handling.
* Another Redis socket.

## **12.3 Acknowledgement tradeoff**

| Path                                 | Client-side reply work         | Caller evidence         |
| ------------------------------------ | ------------------------------ | ----------------------- |
| Main `publish()`                     | Ticket, FIFO, parser, Promise  | Parsed Redis reply      |
| `publishFast()`                      | No ticket or reply correlation | Immediate local boolean |
| `publish()` routed through publisher | No correlated Redis reply      | Synthetic `-1`          |

No throughput multiplier is established by the source.

## **12.4 Publish channel cache**

String channel packets are cached up to 4096 entries.

Buffer channel packets are weakly cached by Buffer identity.

Applications with a stable, bounded channel set can reuse those encoded packets. High-cardinality string channels continually rotate the bounded cache.

## **12.5 Fast Buffer lifetime**

The optimized publisher retains the payload Buffer by reference.

`publishFast()` has no per-message completion Promise. Application code therefore has no public signal identifying when a specific payload Buffer is no longer retained by an offline queue or write batch.

Use immutable payload Buffers or a defensive copy when later mutation is required.

---

# **13. Worker-Thread JSON Stringification**

## **13.1 Lazy resource creation**

The client begins with:

```js
_jsonStringifyPool = null
```

Enabling JSON worker policy does not immediately spawn workers.

The first publish selected for offload constructs the pool and spawns the configured worker group.

## **13.2 Automatic selection**

Default automatic thresholds are:

| Value kind              |                 Offload threshold |
| ----------------------- | --------------------------------: |
| String                  |              `64 KiB` UTF-8 bytes |
| Buffer/ArrayBuffer/view |                `64 KiB` raw bytes |
| Array                   |                     `4096` length |
| Other object            | `1024` enumerable own string keys |
| Number/Boolean/null     |                       Main thread |

The heuristics do not first serialize the value.

They therefore do not calculate actual JSON output size or structural depth.

## **13.3 Worker count**

When no count is configured:

```txt
workers = min(4, max(1, available CPU count - 1))
```

The pool’s default maximum is:

```txt
4096 in-flight jobs
```

The client additionally clamps its configured `maxInFlight` to at least:

```txt
128
```

A client-level value below 128 does not create a smaller pool limit.

## **13.4 Main-thread work remains**

Worker selection moves the worker’s serialization operation off the event-loop thread.

The main thread still performs:

* Heuristic inspection.
* Pool construction.
* Worker selection.
* `postMessage()`.
* Structured-clone processing.
* Promise bookkeeping.
* Worker-result handling.
* Redis publish encoding.
* Transport admission.

Do not treat worker enablement as proof that the complete publication path is non-blocking.

## **13.5 Input and output transfer behavior**

The input value is posted to a worker without an input transfer list. Structured cloning can copy the value graph.

The worker serializes to text, writes UTF-8 bytes into a dedicated Buffer, and transfers that output backing memory to the parent.

The resulting Buffer is then supplied to the PUBLISH encoder.

## **13.6 Waiting queue**

The default:

```txt
maxQueued = 0
```

disables waiting-job queueing.

To use overflow policy `queue`, configure a positive `maxQueued`.

The default queued-byte limit is:

```txt
64 MiB
```

However, the pool’s queued-byte estimate is zero for values such as ordinary objects and arrays. For those values, `maxQueued` is the effective source-backed bound; `maxQueuedBytes` does not represent the retained object graph accurately.

## **13.7 Overflow behavior at the client boundary**

The pool recognizes:

```txt
sync
reject
drop
queue
```

`publishJSON()` catches every worker-pool rejection and performs main-thread fallback unless the client’s configured overflow value is exactly:

```txt
reject
```

| Configured overflow | High-level behavior under pool rejection                                   |
| ------------------- | -------------------------------------------------------------------------- |
| `sync`              | Pool can stringify synchronously                                           |
| `reject`            | Error propagates; no client compatibility fallback                         |
| `drop`              | Pool rejects, then client normally stringifies synchronously and publishes |
| `queue`             | Queues when possible; queue rejection normally falls back synchronously    |

> **Policy Integration Boundary**
>
> At the `publishJSON()` level, `drop` is not a guaranteed message-drop policy. Exact `reject` is the source-supported setting that prevents client-side synchronous fallback after worker-pool errors.

## **13.8 Worker policy versus fallback**

Worker-specific serialization options do not apply to the client’s native `JSON.stringify()` fallback.

Representation and error behavior can therefore differ between:

* Successful worker serialization.
* Automatic main-thread selection.
* Pool-internal sync overflow.
* Client catch-and-fallback.

Use strict rejection when representation consistency requires worker policy to be mandatory.

## **13.9 Worker references**

`JsonStringifyPool` supports internal `unrefWorkers` and `unrefTimers` options.

`RawNodeRedis` does not forward those fields into its pool options.

Client-owned stringify workers and their pool timers therefore use the pool defaults:

```txt
unrefWorkers = false
unrefTimers = false
```

Once created, the worker pool can keep the Node.js process active until client cleanup.

---

# **14. Pub/Sub Handler and JSON Performance**

## **14.1 Subscriber connection distribution**

`pubsub.poolSize` defaults to one.

Subscription names are assigned to local subscriber-connection slots through an FNV-1a hash.

Increasing the pool size can create more subscriber sockets as distinct slots are used.

It does not perform Redis Cluster routing.

## **14.2 Raw payload conversion**

The effective default is:

```txt
returnBuffers = false
```

Buffer payloads are converted to UTF-8 strings before handler dispatch.

Setting:

```js
pubsub: {
  returnBuffers: true,
}
```

avoids that conversion, but a retained payload can remain a view over a larger parser chunk.

## **14.3 Non-serial handler admission**

Defaults:

```txt
maxHandlerConcurrency = 64
maxBacklog = 10000
handlerOverflow = drop-oldest
handlerTimeoutMs = 0
```

When active handlers reach the concurrency limit, new tasks enter the shared manager backlog.

## **14.4 Backlog data structure**

The backlog is a JavaScript array.

The manager removes its first entry with:

```js
shift()
```

when:

* Dropping the oldest task.
* Draining the next waiting task.

Front removal from a large array can require moving later array entries. Large sustained backlogs can therefore add significant local CPU and allocation pressure.

Keep backlog size bounded according to measured handler throughput.

## **14.5 Handler timeout is not cancellation**

A configured timeout races the handler Promise against a timer.

When the timeout wins:

* The timeout error is reported.
* The manager decrements its active-handler counter.
* Backlog draining continues.
* The original handler Promise can continue running.

Actual application work can therefore exceed `maxHandlerConcurrency` after timed-out handlers continue in the background.

## **14.6 Serial handles**

A subscription configured with:

```js
{
  serial: true,
}
```

uses a Promise chain for that handle.

This preserves per-handle completion order, but the serial path does not initially enter through the global non-serial concurrency gate.

Several serial handles can therefore execute independently.

## **14.7 JSON parsing threshold**

The Pub/Sub JSON path defaults to:

```txt
64 KiB
```

Below the threshold, `JSON.parse()` runs on the main thread.

At or above the threshold, the manager lazily creates `JsonParsePool`.

The manager forwards only:

```txt
workers
maxInFlight
overflow
```

to that pool.

As a result:

* The parse waiting queue remains disabled by default.
* The pool retains its `32 MiB` payload-size default.
* Worker and timer unref options remain disabled.
* Large JSON parse workers can keep the process active until Pub/Sub cleanup.

## **14.8 Parser-buffer safety in the worker path**

The JSON parse pool deliberately does not transfer Buffer-backed parser slices by default.

Structured cloning copies the payload rather than detaching memory that other parsed values can share.

This protects parser-buffer ownership but adds copying for worker-offloaded Pub/Sub JSON.

---

# **15. Dedicated Role Pools**

## **15.1 Resource cost per role client**

Each role resource is a complete duplicate client containing:

* Its own main Redis connection.
* Its own parser.
* Its own pending queue.
* Its own metrics and observability objects.
* Fresh Script, Stream, Function, primitive, and Pub/Sub managers.
* Its own cache and worker state when those features are later used.

Role and publisher recursion are disabled on the duplicate, but the resource is still substantially more than a bare socket wrapper.

## **15.2 Pool defaults**

| Role          | Default maximum |
| ------------- | --------------: |
| `blocking`    |            `16` |
| `transaction` |             `8` |
| Other roles   |             `2` |

The enterprise profile provides:

| Role          | Maximum | Maximum waiters |
| ------------- | ------: | --------------: |
| `blocking`    |    `16` |          `4096` |
| `transaction` |     `8` |          `2048` |
| `monitor`     |     `1` |            `32` |
| `topology`    |     `2` |           `128` |

General fallback defaults are:

```txt
min = 0
acquire timeout = 5000ms
idle timeout = 30000ms
```

## **15.3 Lazy creation**

Role pools are not created at parent construction time.

The first request for a role creates the corresponding pool.

If its configured `min` is positive, warming begins in a microtask after pool construction.

## **15.4 Reuse and waiter order**

| Resource path       | Ordering                              |
| ------------------- | ------------------------------------- |
| Idle resource reuse | Last-in, first-out through `pop()`    |
| Waiting borrowers   | First-in, first-out through `shift()` |

The pool’s idle-sweep interval is unreferenced.

## **15.5 Acquisition-timeout boundary**

`options.timeoutMs` for role acquisition applies after:

* The pool has reached its maximum size.
* The borrower has entered the waiter queue.

It does not time-bound the construction of a new role client while capacity remains.

New-client connection uses the role pool’s separate connection timeout.

## **15.6 Socket-count model**

A parent client can own approximately:

```txt
1 main connection
+ 1 optional publisher connection
+ up to pubsub.poolSize used subscriber connections
+ sum of active/idle role-pool clients
+ caller-owned manual duplicates
```

Only connection slots or pool resources actually created consume sockets.

## **15.7 Blocking-command isolation**

When roles are enabled, metadata-classified blocking commands can automatically acquire a blocking-role client.

Pipelines do not use that automatic routing.

The automatic blocking wrapper also does not enable `destroyOnError`. A role client that remains “ready” after a command timeout can be returned to the pool even when it still owns a pending tombstone or Redis-side blocking operation.

Explicit `withRole()` callers can use:

```js
{
  destroyOnError: true,
}
```

when a failed operation should make the resource non-reusable.

## **15.8 Pool validation boundary**

The default role-pool validator checks readiness.

It does not check:

* Pending ticket count.
* Timeout tombstones.
* Transaction state.
* Monitor mode.
* Changed database.
* Other connection-scoped mutations.

Mark or release such a lease as dirty when reuse is unsafe.

---

# **16. Client Tracking Cache**

## **16.1 Map-based behavior**

The cache uses a JavaScript `Map`.

A successful `get()` performs:

```txt
delete current entry
insert it again
```

which refreshes access order.

Insertion evicts the oldest entries until count and estimated-byte limits permit the new value.

Typical Map access is constant-time on average, while one insertion can evict several entries.

## **16.2 Default bounds**

```txt
maxEntries = 10000
maxBytes   = 64 MiB
ttlMs      = 0
```

TTL expiry is checked lazily. No per-entry expiration timer is created.

## **16.3 Estimated bytes are not heap accounting**

The cache estimates:

* Key UTF-8 bytes.
* Exact Buffer or Uint8Array bytes.
* String UTF-8 bytes.
* `JSON.stringify()` length for other values.
* A fallback of 64 bytes when stringification fails.

It does not include complete JavaScript runtime overhead for:

* Object graphs.
* Map entries.
* Promise objects.
* Buffer view backing-store retention.
* Cache bookkeeping.

## **16.4 Values are stored by reference**

The cache does not clone values.

A cached Buffer can retain parser chunk memory, and mutation by one caller changes what later cache readers observe.

## **16.5 Loader coalescing**

`remember()` shares one Promise for concurrent requests using the same normalized key.

The number of distinct in-flight keys is not globally bounded.

A large burst across unique keys can therefore create a correspondingly large `inFlight` Map.

## **16.6 Tracked Redis miss cost**

In `optin` mode, one cache miss sends a two-command pipeline:

```txt
CLIENT CACHING YES
GET <key>
```

A miss therefore creates:

* Two encoded commands.
* Two tickets.
* One pipeline envelope.
* Two Redis replies.

A cache hit sends no Redis command.

⚠️ **External Redis behavior:** client-tracking invalidation and server-side caching semantics remain controlled by Redis.

---

# **17. Higher-Level Manager Costs**

The client’s feature managers reuse the same command path but can add local preparation and extra Redis commands.

| Integration           | Source-backed performance behavior                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Script definition     | Computes SHA-1 synchronously and retains Lua source                                             |
| Script execution      | Normally starts with `EVALSHA`; `NOSCRIPT` recovery can add `SCRIPT LOAD` and another execution |
| Script preload        | Starts loading registered definitions; maximum active loads is `4096`                           |
| Function registration | Computes SHA-256 synchronously and retains source                                               |
| Function preload      | Uses a default concurrency of `4`                                                               |
| Transaction execution | Sends `MULTI`, every queued command, and `EXEC` as separate command operations                  |
| Stream field JSON     | `JSON.stringify()` and optional `JSON.parse()` execute on the main thread                       |
| Stream processing     | Repeated blocking reads, handler Promises, local delays, and optional reclaim commands          |
| Fluent key chain      | Compiles commands locally; counter-plus-TTL can require multiple commands or a script           |

## **17.1 Transaction command count**

For `N` queued commands, `TransactionChain.exec()` normally sends:

```txt
MULTI
N transaction commands
EXEC
```

That is:

```txt
N + 2 command tickets
```

before optional `WATCH` or `UNWATCH` operations are considered.

The transaction helper does not pack these into one pipeline envelope.

## **17.2 Stream consumer defaults**

Important defaults include:

```txt
batchSize = 1
blockMs = 2000
maxInFlight = 1
maxConsumers = 10000
maxFieldCount = 100000
```

With roles enabled, an `XREADGROUP ... BLOCK ...` command can automatically use a blocking-role client.

Stream-manager delay timers are referenced timers. Active consumer loops can keep the Node.js process active until stopped.

---

# **18. Observability Overhead**

## **18.1 Basic metrics are always updated**

The client’s basic `_metrics` counters are updated regardless of:

```txt
observability.enabled
observability.metrics
```

There is no current option that disables those basic field increments.

## **18.2 Labeled metrics and flight recording**

The default `RedisMetrics` and `FlightRecorder` are controlled by:

```js
observability.metrics !== false
```

Setting only:

```js
observability: {
  enabled: false,
}
```

does not disable those two internal systems.

To disable default labeled metrics and flight recording:

```js
observability: {
  metrics: false,
}
```

Basic client counters continue.

## **18.3 Flight-recorder cost**

The flight recorder uses a fixed-size circular array.

Record insertion is O(1).

Default capacities are:

```txt
compat     512
enterprise 2048
```

To retain labeled metrics while disabling diagnostic history:

```js
observability: {
  historyLimit: 0,
}
```

## **18.4 Metric-series cardinality**

`RedisMetrics` stores labeled series in Maps.

The default maximum is:

```txt
4096 counter, gauge, and histogram series combined
```

Every new label combination requires:

* Label-key sorting.
* String conversion.
* Series-key construction.
* Map lookup or insertion.

Use stable, low-cardinality `commandName` values. Request IDs, Redis keys, user IDs, or channel names are unsuitable command metric labels.

## **18.5 Pending-queue metrics use another switch**

The linked-list queue’s optional push/shift metrics are enabled when:

```js
observability.enabled === true
```

This is separate from:

```js
observability.metrics
```

## **18.6 Event listeners and dispatchers**

`_emitSafe()` invokes every direct listener synchronously inside `try/catch`.

When external observability dispatching is enabled, it then invokes the configured dispatcher. A returned Promise is not awaited, but the dispatcher function call itself begins on the current event path.

Listener count and dispatcher work therefore contribute to hot-path overhead.

## **18.7 Snapshot and Prometheus allocation**

These methods build new nested objects or strings:

```js
metrics()
pressure()
snapshot()
health()
diagnostics().snapshot()
prometheus()
```

Full snapshots can traverse:

* Role pools.
* Pub/Sub slots and subscriptions.
* Stream consumers.
* Function manifests.
* Tracking-cache state.
* Worker pools.
* Metric series.
* Pending tombstones.

`health()` also performs a pending FIFO tombstone scan.

Do not call comprehensive inspection methods once per Redis command without measuring their allocation and CPU cost.

---

# **19. Timers, Workers, and Process Liveness**

| Resource                           | Creation condition                  |                   Referenced by default? |
| ---------------------------------- | ----------------------------------- | ---------------------------------------: |
| Direct command timeout             | Positive ticket timeout             |    Compat: yes; enterprise: unreferenced |
| Pipeline command timeout           | Positive ticket timeout per command |    Compat: yes; enterprise: unreferenced |
| Connection connect/reconnect timer | Connection lifecycle requires it    |                    Follows `unrefTimers` |
| Main drain timer                   | Positive drain timeout              |         Unreferenced by high-level drain |
| Tombstone age timer                | Tombstones exist below age budget   |                             Unreferenced |
| Role-pool idle sweep               | Positive role idle timeout          |                             Unreferenced |
| Role-pool waiter timer             | Borrower waits with timeout         |                             Unreferenced |
| Pub/Sub handler timeout            | Positive handler timeout            |                             Unreferenced |
| JSON stringify workers             | First selected stringify offload    |                               Referenced |
| Pub/Sub JSON parse workers         | First qualifying JSON message       |                               Referenced |
| Stream retry/read-delay timers     | Active consumer loop needs delay    |                               Referenced |
| Redis sockets                      | Active connections                  | Referenced by Node.js transport behavior |

`unref()` changes whether a timer or worker can independently keep the process running. It does not remove the underlying work, allocation, or callback.

Always close clients and stop Stream consumers. Do not rely on timer unref behavior as resource cleanup.

---

# **20. Operational Tuning Matrix**

| Goal                                         | Relevant setting or API                                    | Source-backed tradeoff                                     |
| -------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| Reduce same-turn flush delay                 | Lower `batchThreshold`                                     | Less coalescing; more immediate flush invocations          |
| Bound work in one flush loop                 | Lower `flushBudgetParts`                                   | More next-tick continuations and cork/uncork cycles        |
| Increase same-turn coalescing                | Raise `batchThreshold`                                     | More encoded parts can remain queued until next tick       |
| Bound offline memory                         | Lower `maxOfflineQueue` and `maxOfflineQueueBytes`         | More commands reject or drop while disconnected            |
| Avoid offline retention                      | `failFastWhenOffline: true`                                | Commands reject rather than waiting for readiness          |
| Protect against stale timeout positions      | Configure tombstone limits and optional pressure reconnect | Pressure reset rejects outstanding work as ambiguous       |
| Hard-cap application concurrency             | Application-level semaphore or request bound               | No built-in committed pending-queue cap exists             |
| Avoid main-connection blocking               | Enable roles and use direct blocking commands              | Additional sockets and duplicate-client state              |
| Keep blocking commands out of pipelines      | Use direct role-aware dispatch instead                     | More separate API operations                               |
| Remove per-command reply work for publishing | Dedicated publisher with reply suppression                 | No subscriber-count reply or per-message acknowledgement   |
| Reduce Buffer-view retention                 | Set `copyBulkStringsBelowBytes`                            | Adds Buffer allocation and copying                         |
| Avoid bulk UTF-8 decoding                    | Keep `returnBuffers: true`                                 | Application must handle Buffers                            |
| Move selected JSON stringify work off-thread | Enable `json.stringify`                                    | Structured-clone and worker coordination overhead          |
| Prevent synchronous JSON fallback            | Configure exact `overflow: 'reject'`                       | Publishes can reject under worker pressure or failure      |
| Bound JSON waiting jobs                      | Positive `maxQueued` and `maxQueuedBytes`                  | Queued object graphs can be undercounted by byte estimates |
| Bound Pub/Sub handler memory                 | Lower `maxBacklog`                                         | More handler tasks drop under pressure                     |
| Increase Pub/Sub handler parallelism         | Raise `maxHandlerConcurrency`                              | More concurrent application work and memory                |
| Preserve per-handle handler completion order | Manager subscription with `serial: true`                   | Reduced per-handle parallelism; separate from global gate  |
| Bound tracking-cache memory                  | Lower `maxEntries` and `maxBytes`                          | Higher Redis miss rate                                     |
| Bound role sockets                           | Lower per-role `max`                                       | More acquisition waiters and timeouts                      |
| Retire unused role clients sooner            | Lower `idleTimeoutMs`                                      | More client reconnection and bootstrap work                |
| Reduce labeled-series overhead               | Lower `maxSeries`                                          | New series are dropped after the cap                       |
| Disable labeled metrics and flight history   | `observability.metrics: false`                             | Only basic metrics remain                                  |
| Disable flight history only                  | `historyLimit: 0`                                          | No recent-operation diagnostic ring                        |
| Reduce comprehensive-inspection overhead     | Poll compact fields less frequently                        | Less immediate operational detail                          |

---

# **21. Illustrative Tuning Configurations**

These are source-valid examples, not built-in presets and not benchmark-backed recommendations.

## **21.1 Immediate-admission, fail-fast example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  // Any non-empty online batch reaches this threshold.
  batchThreshold: 1,

  // Bound the number of Buffer parts processed in one flush invocation.
  flushBudgetParts: 1_024,

  // Do not retain commands while the connection is unavailable.
  failFastWhenOffline: true,

  // Copy small bulk replies so they do not retain larger socket chunks.
  parserOptions: {
    copyBulkStringsBelowBytes: 4_096,
  },
});

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const reply = await redis.sendCommand(['PING']);
  console.log(reply);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Tradeoffs**

* Online envelopes normally flush immediately.
* Same-turn batching opportunity is reduced.
* Offline commands reject instead of waiting.
* Small bulk replies incur a defensive copy.

## **21.2 Bounded JSON offload example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  json: {
    stringify: {
      enabled: true,
      mode: 'auto',
      thresholdBytes: 128 * 1024,
      arrayThreshold: 8_192,
      objectKeyThreshold: 2_048,

      maxInFlight: 1_024,
      maxQueued: 256,
      maxQueuedBytes: 32 * 1024 * 1024,

      // Prevent client-side main-thread fallback after pool errors.
      overflow: 'reject',
    },
  },
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  await redis.publishJSON(
    'events:snapshots',
    {
      type: 'snapshot',
      items: Array.from(
        { length: 10_000 },
        (_, index) => ({ index }),
      ),
    },
  );
} finally {
  await redis.close({
    drain: true,
  });
}
```

### **Tradeoffs**

* Selected values use workers.
* The first selected call creates the worker group.
* Queue depth is bounded by job count.
* Object graphs are not accurately bounded by `maxQueuedBytes`.
* Worker pressure or failure rejects rather than falling back to synchronous serialization.

## **21.3 Bounded Pub/Sub handler example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  pubsub: {
    poolSize: 2,
    returnBuffers: true,

    maxHandlerConcurrency: 32,
    maxBacklog: 1_000,
    handlerOverflow: 'drop-oldest',
    handlerTimeoutMs: 5_000,

    json: {
      thresholdBytes: 64 * 1024,
      maxInFlight: 1_024,
      overflow: 'reject',
      preserveOrder: true,
    },
  },
});

redis.on('error', console.error);
redis.on('pubsub:handler_error', console.error);
redis.on('pubsub:json_error', console.error);

let subscription;

try {
  subscription = redis.subscribe(
    'events:binary',
    async (payload) => {
      // Copy only when the value must outlive handler processing.
      const retained = Buffer.from(payload);
      await processPayload(retained);
    },
  );

  subscription.on('error', console.error);
  await subscription.ready();
} finally {
  await subscription?.unsubscribe().catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

### **Tradeoffs**

* Up to two subscriber sockets can be created as local hash slots are used.
* Buffer payload decoding is avoided.
* Handler tasks are bounded but can be dropped.
* Timed-out handlers can continue running after timeout reporting.

---

# **22. What to Measure**

## **22.1 Client and connection measurements**

| Question                                 | Source-backed inspection                              |
| ---------------------------------------- | ----------------------------------------------------- |
| How many committed commands are pending? | `redis.metrics().pending`, `redis.snapshot().pending` |
| What was the largest pending count?      | `redis.metrics().maxPendingSeen`                      |
| Is the socket backpressured?             | `redis.snapshot().connection.needDrain`               |
| How large is the current online batch?   | `writeBatchBytes`, `writeBatchParts`                  |
| How often did backpressure occur?        | `connection.metrics.backpressureCount`                |
| How many batches were flushed?           | `connection.metrics.batchesFlushed`                   |
| How many Buffer parts were written?      | `connection.metrics.chunksWritten`                    |
| How many encoded bytes were written?     | `connection.metrics.bytesWritten`                     |
| How large is the offline queue?          | `offlineQueueLength`, `offlineQueueBytes`             |
| Is tombstone pressure rising?            | `redis.health().probes.pressure`                      |
| Are reply underflows occurring?          | `redis.metrics().pendingUnderflows`                   |

## **22.2 Delegated subsystem measurements**

| Subsystem                    | Inspection                                                           |
| ---------------------------- | -------------------------------------------------------------------- |
| Role pools                   | `redis.health().pools`, `redis.snapshot().pools`                     |
| JSON stringify workers       | `redis.snapshot().jsonStringify.pool`                                |
| Pub/Sub                      | `redis.pubsub.snapshot()`, `redis.pubsub.health()`                   |
| Stream consumers             | `redis.streams.snapshot()`, `redis.streams.health()`                 |
| Tracking cache               | `redis.trackingCache().snapshot()`                                   |
| Function manager             | `redis.functions.snapshot()`                                         |
| Script manager               | `redis.scripts.snapshot()`                                           |
| Protocol routing             | `redis.snapshot().protocol`                                          |
| Labeled metric cardinality   | `redis.metrics().enterprise.droppedSeries`                           |
| Parser copying and buffering | `redis.snapshot().connection.parser` when parser metrics are enabled |

## **22.3 Prometheus coverage boundary**

```js
redis.prometheus()
```

formats the internal labeled `RedisMetrics` series only.

It does not automatically include all:

* Basic client counters.
* Connection counters.
* Pool state.
* Pub/Sub statistics.
* Stream statistics.
* Cache metrics.
* Worker-pool metrics.

Use additional application instrumentation or snapshot extraction where those measurements are required.

## **22.4 External measurements remain necessary**

The client does not measure all process or server effects.

Measure outside this module where necessary:

```txt
event-loop delay
CPU usage
heap usage
external Buffer memory
garbage-collection pauses
socket send-buffer pressure
Redis server command latency
Redis server CPU and memory
network round-trip time
subscriber processing latency
```

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **23. Confirmed Performance Limitations**

| Limitation                                           | Current-source consequence                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Committed pending queue is unbounded                 | `maxPendingCommands` reports health pressure but does not cap admission                            |
| Every normal reply triggers a full tombstone scan    | Large isolated pending bursts can incur quadratic cumulative queue-node visits                     |
| Pipeline preparation is synchronous                  | Large command sets can delay the event loop before submission                                      |
| Pipeline encoder accepts very large counts           | Encoder acceptance does not establish operational suitability                                      |
| Write-batch maxima do not reject one large envelope  | A single envelope can exceed the nominal batch rollover values                                     |
| Pipeline blocking commands are not role-routed       | One blocking command can delay later pipeline replies                                              |
| Transactions are separate command operations         | A transaction with `N` queued commands normally uses `N + 2` command tickets                       |
| Buffer replies can be parser-chunk views             | Long-lived small values can retain larger socket allocations                                       |
| Small-bulk copy mitigation allocates                 | Reduced backing-store retention is exchanged for copying                                           |
| Worker input uses structured cloning                 | Worker serialization still imposes main-thread coordination and possible copying                   |
| Default worker overflow permits synchronous work     | Worker pressure can move `JSON.stringify()` back to the event-loop thread                          |
| High-level JSON `drop` falls back                    | It does not guarantee that an overloaded publish is dropped                                        |
| JSON worker options do not apply to sync fallback    | Serialization behavior can differ between paths                                                    |
| Client does not expose worker unref options          | Created JSON workers can keep the process active                                                   |
| Pub/Sub backlog uses repeated `Array.shift()`        | Very large backlogs increase front-removal work                                                    |
| Pub/Sub handler timeout is not cancellation          | Actual running handler work can exceed the configured concurrency count                            |
| Role-pool validation checks readiness only           | Tombstones or altered connection state can remain undetected                                       |
| Automatic blocking-role failures do not dirty leases | A still-ready but unsuitable resource can return to the pool                                       |
| Tracking-cache byte limits are estimates             | Actual retained heap or backing-store memory can be higher                                         |
| Distinct cache loaders are unbounded                 | Coalescing limits duplicates per key, not total unique-key concurrency                             |
| Comprehensive snapshots allocate and traverse state  | Very frequent inspection can become measurable                                                     |
| Dedicated publisher removes acknowledgements         | Reduced reply work also removes per-publication Redis result evidence                              |
| No end-to-end copy-free guarantee exists             | Strings, cross-chunk replies, JSON, structured cloning, and defensive options can allocate or copy |

---

# **24. Chapter Summary**

`RawNodeRedis` performance depends on several independent stages:

```txt
synchronous validation and encoding
        │
        ▼
offline or online envelope retention
        │
        ▼
next-tick batching and corked socket writes
        │
        ▼
socket backpressure
        │
        ▼
committed FIFO reply ownership
        │
        ▼
RESP parsing and Promise settlement
```

The main source-backed tuning principles are:

```txt
The client hot path uses Buffer[] command encoding rather than mandatory
whole-command concatenation.

Small online batches flush on process.nextTick(); threshold-sized batches
flush immediately.

flushBudgetParts bounds one write-loop invocation, not total command size.

Offline queue limits do not bound the committed pending queue.

The pending FIFO has O(1) insertion and removal, but current tombstone
accounting scans the remaining queue after every normal reply.

Large pipelines allocate and encode their complete command set synchronously.

Parser Buffer views reduce copying but can retain larger socket chunks.

Dedicated publishing removes ticket and reply-processing work but also
removes Redis acknowledgement evidence.

JSON workers are lazy and bounded, but structured cloning and synchronous
fallback remain possible.

Pub/Sub handler concurrency and backlog limits report and drop pressure;
handler timeouts do not cancel application work.

Role pools isolate connection-scoped workloads at the cost of full duplicate
clients and additional sockets.

Tracking-cache bounds are estimates and values remain stored by reference.

Observability and comprehensive snapshots consume CPU and memory independently
of basic command dispatch.
```

Operational tuning should be based on the pressure source that is actually observed: preparation latency, online batch size, socket backpressure, offline retention, pending-ticket depth, tombstone scans, worker saturation, handler backlog, role-pool waiters, cache occupancy, or diagnostic cardinality.

Reply: “Begin Chapter 16” to continue.
