# Changelog

## 2.0.0 — Enterprise compatibility-preserving runtime

### Added

- One canonical `HashManager` shared by focused, functional-core, and legacy adapters.
- Immutable versioned policy profiles and custom profile registry.
- Strict PHC parser and universal legacy record inspector.
- Pepper keyring, rotation, bounded historical candidates, and asynchronous tenant-aware resolvers.
- Bounded KDF scheduler with global, queue-byte, priority, deadline, abort, and per-tenant controls.
- Reusable KDF worker pool with crash recovery, cancellation, drain, and secure result disposal.
- Capability-detected native Argon2id driver.
- Fluent password, digest, MAC, scope, signed-envelope, and tenant APIs.
- Versioned canonical encoders.
- Hook bus and plugin manager with lifecycle controls.
- Bounded metrics, Prometheus output, audit redaction, health, diagnostics, and known-answer self-tests.
- RawNode provider, Auth adapter, eight console commands, configuration validator, calibration, benchmarking, and migration planner.
- First-party TypeScript declarations, testing utilities, security documentation, and compatibility corpus.

### Preserved

- Callable facade and focused class APIs.
- Functional core APIs and metrics shapes.
- Legacy app class APIs, record formats, events, hooks, token helpers, streams, UUID, and slug functions.
- Byte-for-byte fixed vectors for every historical password preprocessing profile, canonicalizer, digest, and HMAC surface.

### Corrected

- ESM/CommonJS wiring defects in historical adapters.
- Caller-owned secret buffer mutation.
- Old pepper buffer retention and mutable pepper exposure.
- Unbounded stored KDF cost acceptance.
- Worker-per-request PBKDF2 behavior.
- Duplicate `needsRehash` implementation ambiguity.
- Unsafe audit payloads.
- Close-event ordering and shutdown lifecycle edge cases.
