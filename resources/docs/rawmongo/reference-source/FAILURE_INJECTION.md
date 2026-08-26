# Security and Failure-Injection Runbook

RawMongo failure testing must prove state and cleanup invariants, not merely produce an error. The key invariant is that delivery/commit history cannot move backward.

| Injected failure | Expected invariant | Validation class |
|---|---|---|
| Truncated 16-byte message header | Wire parser rejects before BSON decode | Offline fixture |
| Declared frame below header size | Protocol error; connection not admitted | Offline fixture |
| Declared frame above negotiated maximum | Resource/protocol rejection before allocation | Offline fixture |
| Valid frame larger than ordinary inbound high-water mark | Frame reservation allows completion; additional frames remain backpressured | Live or scripted transport |
| CRC corruption in header/body/sequence/checksum | CRC-32C mismatch; response not exposed | Offline test |
| Unknown strict OP_MSG flag | Protocol rejection in strict mode | Offline fixture |
| Unsafe sequence identifier path | Protocol/security rejection | Offline fixture |
| Disconnect before socket write | Delivery remains not-admitted/queued; retry may be considered by command policy | Scripted connection |
| Disconnect during write | Delivery becomes possibly-executed/outcome-unknown; write is not blindly replayed | Scripted/live fault proxy |
| Disconnect after write before response | Outcome-unknown surfaced with operation metadata | Scripted/live fault proxy |
| Cache invalidation failure after acknowledgement | Post-ack error with `committed: true`; no command replay | Offline test |
| Result codec failure after acknowledgement | Post-ack result-processing failure; no command replay | Offline test |
| Observer/tracing failure | Isolated or propagated according to observer policy; never rewrites delivery history | Offline test |
| Primary stepdown during read | Retry only when descriptor, labels, deadline and budget allow | Replica set |
| Primary stepdown during write | Delivery state and retryable-write identity decide safety | Replica set |
| Pool clear during checkout | Stale generation rejected; waiter settles exactly once | Scripted pool |
| Wait queue capacity exceeded | Bounded timeout/capacity error; no unbounded waiter growth | Offline pool test |
| Transaction commit returns unknown result | Commit retry path only; application callback is not replayed after confirmed commit | Replica set |
| Post-commit callback throws | Database remains committed; structured post-commit error/policy applies | Offline test |
| Cursor closed during getMore | Queued consumer settles and resources close once | Scripted cursor |
| Concurrent cursor reads | Serialized/bounded queue or explicit cursor concurrency error | Offline/scripted cursor |
| Change-stream resumable error | Resume uses last token/checkpoint within bounded attempts | Replica set/sharded |
| Change-stream history lost | Terminal change-stream error; operator recovery required | Replica set/sharded |
| Interrupted GridFS upload | Upload aborts and orphan inspection/repair identifies incomplete chunks | Live integration |
| GridFS download consumer abort | Cursor/stream closes and socket resources are released | Live integration |
| Migration lease expires and another owner takes over | Old owner fails fencing assertion and cannot advance state | Offline/live migration test |
| Backfill worker uses stale fence | Write/checkpoint rejected before ownership advance | Offline/live backfill test |
| Tenant context crosses async request boundary | Tenant-aware identity/query filters reject cross-tenant access | Offline application test |
| Audit record modified | Chain verification fails with RawMongo audit verification error | Offline test |
| Credential or TLS context rotation fails | Old context remains authoritative or connection fails according to rotation policy | TLS/auth integration |

## Existing automated probes

`tests/offline/failure-injection.test.mjs` verifies acknowledged retry prohibition, post-ack failure metadata, hierarchical resource admission, checksum rejection, audit tamper detection, write-path conflict detection and deterministic scripted failures. `tests/offline/active-handles.test.mjs` verifies owned test clients and tracing runtimes close without retaining timers.

## Production fault-proxy procedure

1. Use an isolated test database and a unique operation ID.
2. Record the operation context, selected server, connection ID, transaction number, statement ID and delivery transition.
3. Inject the fault at one precisely defined transport phase.
4. Reconnect without automatically replaying application logic.
5. Reconcile the operation by idempotency key, document state or audit/outbox state.
6. Assert that no duplicate mutation occurred.
7. Assert pool waiters, sessions, cursors, streams and timers return to baseline.
8. Retain the redacted flight-recorder excerpt as evidence.

## Never do this

```js
try {
  await orders.insertOne(order);
} catch {
  // Unsafe: the first write may already have executed.
  await orders.insertOne(order);
}
```

Use retryable-write support, stable identifiers/idempotency keys, and RawMongo delivery metadata. When `delivery === 'outcomeUnknown'`, reconcile; do not guess.
