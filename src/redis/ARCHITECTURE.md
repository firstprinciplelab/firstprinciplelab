# RawNode Redis architecture

## Data plane and control plane

RawNode Redis deliberately separates the byte-processing data plane from the enterprise control plane.

```text
Application API
  │
  ├─ generated command methods / codecs / namespaces / transactions
  │
  ├─ CommandEnvelope + CommandTicket
  │      ├─ timeout / abort / delivery state
  │      └─ redacted metadata
  │
  ├─ RedisConnection admission
  │      ├─ offline admission queue
  │      ├─ atomic write batch
  │      └─ socket backpressure
  │
  ├─ node:net or node:tls
  │
  ├─ chunk-aware RESP parser
  │
  ├─ ProtocolDemultiplexer
  │      ├─ ordinary reply → WireReplyQueue
  │      ├─ RESP3 push → push router
  │      ├─ attributes → following reply metadata
  │      ├─ Pub/Sub → PubSubManager
  │      └─ invalidation → ClientTrackingCache
  │
  └─ caller Promise
```

The encoder, parser, queue, and socket-write path remain compact. Topology, observability, retry classification, role isolation, and fluent features wrap those paths rather than replacing them.

## Non-negotiable reply-order invariant

Redis replies are ordered by the command stream on a physical connection. Therefore:

1. A command waiting in an offline queue is **not** a wire-reply ticket.
2. A ticket enters `WireReplyQueue` only when its envelope is committed to the socket stream.
3. A pipeline is committed atomically.
4. A timeout or abort after commit leaves a lightweight tombstone in the queue.
5. The eventual late reply consumes that tombstone and is discarded.
6. RESP3 push frames never shift the wire-reply queue.
7. An endpoint-generation change rejects in-flight tickets as potentially ambiguous before reuse.

This prevents queue overflow, timeouts, reconnects, and push frames from handing one caller another caller's reply.

## Command lifecycle

```text
created
  → admitted
       ├─ queued_offline
       └─ committed
             → written_reply_missing
                  ├─ reply_received → resolved/rejected
                  ├─ timed_out → tombstone → late_reply_discarded
                  ├─ aborted → tombstone → late_reply_discarded
                  └─ disconnect → possibly_written / ambiguous
```

Errors carry `delivery`, `ambiguous`, and `retryable` information. A non-idempotent write is never automatically retried after ambiguous delivery.

## Connection bootstrap

`RedisConnection` owns a state machine rather than treating TCP connect as readiness:

```text
wait
  → connecting / tls_connecting
  → bootstrapping
  → authenticating
  → selecting
  → configuring
  → ready
```

RESP3 can combine `HELLO 3`, ACL authentication, and client name. RESP2 uses explicit `AUTH` and `CLIENT SETNAME`. Optional `CLIENT SETINFO` failures can be ignored for compatibility with older servers.

## Backpressure and admission

The transport owns two different queues:

- **offline admission queue:** commands not yet committed to a socket; individual commands can be safely dropped/rejected according to policy.
- **wire reply queue:** commands already committed in stream order; entries cannot be removed merely because the caller timed out.

Writes use scatter/gather Buffers with cork/uncork, bounded batch parts/bytes, flush budgets, and socket `drain` handling. `whenWritable()` and `drain()` expose pressure to bulk producers.

## Role-based connection isolation

Some Redis operations change or occupy connection state. The enterprise profile uses bounded role pools:

```text
general       ordinary multiplexed commands
transaction   WATCH / MULTI / EXEC
blocking      BLPOP / XREAD BLOCK / XREADGROUP BLOCK / WAIT
subscriber    Pub/Sub mode
publisher     optional CLIENT REPLY OFF write-only path
monitor       MONITOR mode
 topology     Cluster/Sentinel discovery and verification
```

A `ConnectionLease` has acquisition timeout, abort support, dirty-client destruction, idle cleanup, and pool health metrics.

## Standalone, Cluster, and Sentinel

All topologies implement the same application-facing concepts. The topology owner differs:

### Standalone

One primary command connection plus optional role pools, publisher, and Pub/Sub pool.

### Cluster

```text
ClusterRouter
  ├─ command key specification
  ├─ slot calculation
  ├─ retry classification
  └─ read policy

ClusterTopology (immutable generation)
  ├─ 16,384 slot routes
  ├─ masters / replicas
  └─ completeness validation

ClusterNodeRegistry
  ├─ endpoint mapping
  ├─ per-node RawNodeRedis clients
  └─ lifecycle / health
```

A refresh builds a new topology snapshot and swaps it atomically. A malformed or incomplete discovery response cannot silently replace a valid complete topology.

`ASKING` and the redirected command use an exclusive connection. Cluster pipelines group commands by destination node, execute node-local atomic pipelines, then restore caller order.

### Sentinel

`SentinelTopology` keeps Sentinel clients separate from Redis master clients. It resolves votes, verifies candidates with `ROLE`, tracks a master generation, listens to `+switch-master`, and polls as fallback. Failover invalidates every role that was bound to the old master generation.

## Scripting and Functions

`ScriptManager` tracks named Lua source, SHA-1, expected key count, validation, and loaded scopes. `NOSCRIPT` recovery reloads and retries safely.

`FunctionManager` tracks versioned library source, SHA-256 checksum, source limits, minimum version metadata, loaded scopes, bounded deployment concurrency, and topology invalidation.

## Pub/Sub

Each subscription call creates an ownership handle. Internal channel state maintains a reference count and a set of handlers. Redis receives `UNSUBSCRIBE` only when the final local owner leaves.

Handler execution is bounded by concurrency and backlog controls. Async handler failures are isolated and observable. JSON parsing can use worker threads while preserving configured channel ordering.

## Streams

The original Streams runtime remains the execution engine. The enterprise layer adds delayed promotion, durable retries, dead-letter replay, lag inspection, and idempotency-oriented helpers. Blocking reads acquire blocking-role connections.

## Observability

`AsyncLocalStorage` propagates request/trace/tenant/job context to bounded flight-recorder events. Metrics include counters, gauges, and histograms with a maximum series budget. Prometheus text formatting has no runtime dependency.

Operational state is exposed at four levels:

- liveness
- readiness
- Redis dependency availability
- resource pressure

## Shutdown

Graceful shutdown proceeds in dependency order:

```text
stop new application work
  → drain active command batches/replies
  → stop Streams consumers
  → close role pools
  → close tracking/functions/workers
  → close publisher and Pub/Sub connections
  → close main transport
```

Forced disconnect remains available for crash/error paths.
