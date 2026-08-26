# Architecture

## Canonical request flow

```text
RawNode HTTP controller / job / CLI / webhook worker
  → Payment facade, PaymentManager, or immutable PaymentScope
  → AsyncLocalStorage PaymentContext
  → operation catalog + bounded validation + Money normalization
  → idempotency reservation + stable request-hash comparison
  → bulkhead + scoped circuit breaker + payment-safe retry policy
  → capability-aware provider adapter
  → shared pooled HTTPS transport
  → provider-attempt record
  → normalized PaymentResult
  → transaction store + append-only hash-chained ledger
  → lifecycle events + durable outbox
  → audit + bounded metrics
```

Direct methods, fluent builders, queued jobs, framework bindings, reconciliation, and compatibility adapters all use the same operation executor. This removes the historical divergence between the basic, extended, plugin, and copied implementations.

## Write safety

A financial write can retry only when it has a provider idempotency key or is explicitly proven idempotent. The idempotency store records a stable request hash and a reservation owner. Concurrent duplicates with the same hash wait for or replay the original result. Reusing a key with different request data raises an idempotency conflict. Completion and release are owner-checked so one worker cannot finalize another worker's reservation.

Ambiguous network failures are retained as separate provider-attempt records. The runtime never blindly sends an uncertain write to a second provider.

## Persistence model

- **Payment store:** current operation records and provider references.
- **Attempt store:** every provider attempt, including ambiguity and provider request IDs.
- **Ledger:** append-only, sequence-ordered, hash-chained financial history.
- **Webhook inbox:** signature-verified provider events, leases, retry state, and processing outcome.
- **Outbox:** lifecycle events awaiting leased, retryable publication.
- **Idempotency store:** owner-scoped reservations and replay results.
- **Reconciliation store/report:** local-versus-provider mismatch evidence.

Memory drivers are bounded and intended for compatibility, tests, and single-process development. RawMongo and Redis adapters provide multi-process durability and ownership semantics.

## Provider model

Providers declare exact capabilities such as `payments.create`, `payments.capture`, `refunds.create`, and `webhooks.verify`. Unsupported operations fail before any side effect. Provider serializers own API-specific fields. The transport owns sockets, TLS policy, deadlines, cancellation, response-size limits, decoding, request IDs, and HTTP error conversion.

## Webhook flow

```text
raw bytes
  → provider signature and timestamp verification
  → body-size and replay policy
  → durable event-ID reservation
  → processing lease + ordering guard
  → immediate acknowledgement
  → bounded memory queue or Redis Stream
  → idempotent handlers
  → inbox processed / retry / dead state
  → lifecycle events and audit
```

Queues, webhooks, and outbox events use at-least-once delivery. Durable idempotency converts repeated delivery into one business effect; the framework does not claim exactly-once transport.

## Non-blocking guarantees

Enterprise request paths use promises, asynchronous Node networking, asynchronous store adapters, `AsyncLocalStorage`, bounded queues, pooled keep-alive sockets, abortable deadlines, and bounded response collection. No synchronous filesystem discovery occurs in enterprise request execution. Synchronous plugin discovery exists only in the preserved legacy compatibility shim and is not used by the canonical runtime.

## Multi-tenancy

Tenant, actor, provider account, request, trace, and operation identifiers live in `PaymentContext`. Store keys, idempotency scopes, circuits, attempts, ledgers, events, webhooks, audit entries, reports, and credential resolution carry tenant context. Credential selection must come from trusted server-side policy and must never accept arbitrary credential material from request payloads.
