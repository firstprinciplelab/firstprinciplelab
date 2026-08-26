# Changelog

All notable changes are documented here.

## 1.1.0 — 2026-07-16

### Compatibility

- Preserved the original CommonJS constructor and `module.exports = Phone` behavior.
- Preserved `sendSMS()` raw provider responses.
- Preserved registration, verification, password-reset, notification, and invoice helpers.
- Preserved receipt callbacks, retry options, provider selection, fallback order, scheduling input, Unicode flags, and media options.
- Retained the historical `BandwithProvider` export as an alias while adding the correctly spelled `BandwidthProvider`.
- Added native ESM and conditional package exports without removing CommonJS.

### Provider platform

- Replaced the hard-coded provider switch with `ProviderRegistry`.
- Activated Twilio, Vonage, Bandwidth, Plivo, Infobip, Telnyx, and MessageBird through the same configuration path.
- Added Log and Null development providers.
- Aligned CommonJS and native ESM Null-provider semantics: intentional no-op deliveries now return an accepted result in both loaders.
- Fixed custom-provider validation and legacy `sendSMS()` provider adaptation.
- Removed the Infobip case-sensitive import failure.
- Added provider capability metadata, health checks, response normalization, webhook parsing, and inbound normalization.

### Reliability

- Added shared bounded HTTP transport, keep-alive pools, abort propagation, connection/response deadlines, response-size limits, and retry hints.
- Added structured error classification, bounded jittered backoff, circuit breakers, bulkheads, rate limiting, idempotency, and provider routing strategies.
- Added ambiguous-delivery handling to prevent unsafe retries and fallbacks.
- Added Redis and RawMongo idempotency stores with atomic cross-worker reservations, owner leases, bounded waiters, cached fulfilled results, and public `phone/reliability` exports.
- Fixed a same-process idempotency race by publishing the shared in-flight promise before the first asynchronous store read.
- Corrected awaited timer behavior so active retries, scheduling waits, and idempotency polling cannot let Node exit early; background lease-renewal timers remain unreferenced.
- Moved all post-accept callbacks outside the fallback boundary so metrics, logging, events, alerts, or hooks cannot duplicate an accepted message.
- Alerts now occur only after the complete provider policy fails.

### Messaging and DX

- Added immutable normalized messages and normalized `MessageResult` values.
- Added E.164 validation, media URL policies, GSM-7/UCS-2 detection, segment counting, recipient and segment limits.
- Added fluent builders, batch delivery, provider-specific options, tags, metadata, tenant context, idempotency keys, and scheduling.
- Added `Phone.fake()`, `PhoneFake`, `FakeProvider`, assertions, and deterministic fault injection.
- Added strict TypeScript declarations and package subpath exports.

### Durable delivery

- Added memory, Redis Stream, and RawMongo queue stores.
- Added delayed-job promotion, worker leases, stale lease recovery, retries, dead-letter storage, cancellation hooks, graceful worker drain, and queue metrics.
- Added a transactional outbox with memory and RawMongo stores.
- Added enterprise RawMongo migrations.
- Added the TTL-indexed `phone_idempotency` collection migration for distributed RawMongo coordination.

### Trust boundaries

- Added verified, replay-protected provider webhooks.
- Added deduplicated receipts and monotonic delivery-state transitions.
- Added verified inbound-message processing and keyword routing.
- Added suppressions, quiet hours, destination controls, and tenant quotas.
- Added hashed one-time verification challenges with expiration and attempt limits.
- Added redaction, audit records, health reporting, structured metrics, and Prometheus output.

### Tooling

- Replaced placeholder tests with contract, unit, integration, end-to-end, smoke, and type tests.
- Added syntax, import, export, type, zero-dependency, source-bundle, benchmark, and prepack gates.
- Removed credential-bearing examples from the distributable package.
