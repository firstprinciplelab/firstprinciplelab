# Security Model

## Immutable publication

Published production snapshots are deeply frozen. Mutations operate on candidates and cannot alter the active snapshot in place.

## Prototype safety and limits

Dangerous object keys are rejected or skipped. Config depth, key count, file size, total bytes, worker queues, histories, audit buffers, caches, and hook durations are bounded.

## Secrets

Secrets should remain provider references until a consumer resolves them. Redaction applies to configured paths, schema-sensitive paths, secret-like keys, diffs, diagnostics, audit payloads, and health output.

## Signed patches

Production patches should require:

- A supported envelope schema version.
- HMAC-SHA-256 or Ed25519 verification.
- A key ID and rotation window.
- Environment and application targeting.
- Expiry and clock-skew checks.
- Base hash and version matching.
- Atomic nonce claims.
- Mutation allow/deny policy.
- Optional monotonic sequence checks.

## Last-known-good

Recovery artifacts are stable-serialized, SHA-256 hashed, optionally HMAC-signed, synced, and atomically renamed. Hash or signature mismatch rejects recovery.

## Tenancy

Production tenant overlays require a trusted resolver. Raw client headers are not trusted by default in production.

## Remote sources

Remote providers should use explicit host/protocol policy, redirect rejection, response byte ceilings, deadlines, circuit behavior, freshness status, and last-known-good fallback.
