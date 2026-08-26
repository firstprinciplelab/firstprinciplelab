# Changelog

## 2.0.0

- Preserved the original CommonJS payment facade and deep compatibility adapters.
- Added the ESM `PaymentManager` canonical transaction pipeline.
- Added `v1`, `strict`, `enterprise`, and `production` profiles.
- Added immutable fluent charge, authorization, refund, subscription, and general-operation builders.
- Added capability-aware provider registry and a full primitive-HTTPS Stripe adapter.
- Added bounded keep-alive HTTP transport, cancellation, TLS policy, response limits, typed provider failures, decompression, and request-ID extraction.
- Added safe retry classification, jitter/backoff, provider retry instructions, circuit breakers, and bulkheads.
- Added concurrent durable idempotency with request-hash conflict detection and replay.
- Added transaction and provider-attempt stores, RawMongo adapters, Redis idempotency, and Redis Stream jobs.
- Added hash-chained payment ledger, reconciliation, reports, audit, metrics, Prometheus formatting, and health checks.
- Added signed webhook ingestion, replay protection, ordering guards, durable inbox processing, retry/dead states, and replay tooling.
- Added outbox-backed lifecycle events and retrying outbox dispatcher.
- Added AES-256-GCM key rotation, recursive redaction, bounded validation, and raw-card-data rejection.
- Added RawNode service-provider bindings and CLI commands.
- Added ESM/CommonJS export maps, declaration files, type-consumer checks, zero-dependency checks, documentation, and comprehensive tests.
