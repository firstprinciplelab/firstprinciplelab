# Architecture

## Public layers

```text
Legacy Phone facade          Fluent builder          RawNode service provider
        │                         │                            │
        └─────────────────────────┴──────────────┬─────────────┘
                                                 ▼
                                           PhoneManager
                                                 │
                          normalize → policies → idempotency
                                                 │
                                         ProviderRouter
                                                 │
                         rate limit → circuit → bulkhead → retry
                                                 │
                                         Provider adapter
                                                 │
                                    bounded HTTP transport
                                                 │
                                          MessageResult
                                                 │
                                receipts / events / metrics / audit
```

## Component responsibilities

| Component | Responsibility |
|---|---|
| `Phone` | Compatibility facade and fluent entry point. |
| `PhoneManager` | Composes all subsystems and owns lifecycle. |
| `MessageNormalizer` | Immutable canonical messages and safety limits. |
| `ProviderRegistry` | Provider discovery, aliases, factories, metadata, closure. |
| `ProviderRouter` | Capability-aware provider selection and routing strategy. |
| `DeliveryPipeline` | Admission, retries, fallback, ambiguous-state handling, acceptance boundary. |
| `HttpTransport` | Primitive Node HTTPS, keep-alive, deadlines, aborts, bounded responses. |
| `PhoneQueue` / `PhoneWorker` | Durable scheduling and at-least-once dispatch. |
| `PhoneOutbox` | Transaction-to-queue reliability. |
| `ReceiptProcessor` | Verified, deduplicated, monotonic delivery state. |
| `InboundProcessor` | Verified inbound normalization, deduplication, routing. |
| `VerificationManager` | Hashed one-time challenges. |
| `DeliveryPolicy` | Suppression, quiet hours, destination and tenant controls. |
| Observability | Redacted logs, metrics, audit, health, events. |

## Non-blocking behavior

- Network calls use asynchronous Node transport and pooled sockets.
- Delays use abortable timers.
- Queue work is bounded by concurrency and store leases.
- Batch delivery uses bounded cooperative concurrency.
- No synchronous filesystem call exists in the delivery hot path.
- Durable scheduling persists work rather than keeping a long timer alive.
- Every long-lived component exposes `close()` or worker `stop()`.

## Compatibility architecture

The CommonJS facade and native ESM core share the same safety model but preserve their established return shapes. New normalized APIs are additive. Legacy provider classes are wrapped rather than rewritten at the public boundary.
