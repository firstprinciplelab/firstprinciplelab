# RawNode Identity Platform Architecture

## Design invariants

1. `AuthManager` is a stable public facade, not a request-state container.
2. Every request or connection owns its guard instances and authentication resolution state.
3. Authentication, account eligibility, assurance, authorization, and adaptive security are separate decisions.
4. One-time credentials are consumed atomically.
5. Key material is purpose-separated and rotation-aware.
6. Production state is bounded, observable, cancellable, and explicitly owned.
7. No listener, timer, worker, subscriber, or transport starts during registration.
8. New records are additive and old records remain readable during migration.

## Runtime layers

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Transport adapters                                                  │
│ HTTP · WS · TCP · UDP · Live · SDSPA · CLI · jobs                  │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────┐
│ AuthExecutionContext                                                │
│ request/connection · tenant/team · signal · deadline · correlation │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────┐
│ CredentialBroker                                                    │
│ extract · validate size/syntax · detect conflicts · select policy  │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────┐
│ AuthenticationPipeline                                              │
│ admission → lookup → KDF/token verify → eligibility → risk → MFA   │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────┐
│ AuthPrincipal + AuthenticationResult                                │
│ identity · mechanism · assurance · scopes · device · decision      │
└───────────────┬──────────────────────┬──────────────────────────────┘
                │                      │
┌───────────────▼────────────┐  ┌──────▼─────────────────────────────┐
│ AuthRequestContext         │  │ Authorization                     │
│ legacy user/guard contract │  │ Gate → AccessManager adapter      │
└───────────────┬────────────┘  └──────┬─────────────────────────────┘
                │                      │
┌───────────────▼──────────────────────▼─────────────────────────────┐
│ Identity control plane                                             │
│ sessions · devices · tokens · MFA · passkeys · keys · federation  │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────┐
│ Security and operations                                            │
│ audit · metrics · tracing · risk · health · doctor · studio       │
└─────────────────────────────────────────────────────────────────────┘
```

## Compatibility facade

`AuthManager` continues to expose `guard()`, `user()`, `check()`, `guest()`, `attempt()`, `login()`, `logout()`, `createToken()`, `gate()`, `mfa()`, and the existing extension APIs. Internally it delegates advanced work to `IdentityPlatform`.

`AuthRequestContext` still owns HTTP guard instances, request-local user resolution, guest caching, request helpers, and cleanup. It now additionally caches `AuthPrincipal`, `AuthenticationResult`, and assurance without changing `request.user` semantics.

## Principal and result

`AuthPrincipal` is immutable and records the authenticated subject, actor, guard, mechanism, tenant/team, session/device/token identity, authentication methods, assurance, abilities, roles, permissions, security stamp, risk, and correlation metadata.

`AuthenticationResult` is immutable and captures success, guest, malformed/conflicting/invalid credentials, expiry/revocation/reuse, account policy failures, MFA/step-up requirements, risk denial, throttling, cancellation, timeout, dependency failure, and configuration failure. Legacy callers obtain `result.legacyUser()` or `result.legacyBoolean()`.

## Credential arbitration

Credential extractors are ordered and extensible. Built-ins handle explicit credentials, sessions, Authorization headers, cookies, and opt-in query credentials. The broker enforces header/token byte ceilings, strict syntax, duplicate-header rejection, and credential-source conflict policy before guard verification.

Supported selection policies include compatibility-first selection and production conflict rejection. Production must never silently downgrade from a presented but invalid stronger credential to a weaker credential.

## Authentication pipeline

The password path performs one provider lookup and one KDF verification. Missing accounts verify against a stable dummy hash to reduce timing disclosure. The pipeline then evaluates account eligibility, tenant membership, password state, security risk, and assurance requirements before persistence.

All stages receive an `AbortSignal`, absolute deadline, request/correlation identifiers, and tenant/team context. Timeouts are classified separately from invalid credentials.

## Atomic state

`MemoryAtomicStore` provides per-key linearizable operations for tests, development, and single-process workloads. `RedisAtomicStore` provides distributed compare/exchange, consume, increment, expiry, and fencing through RawNode Redis commands/scripts.

Atomic state powers:

- login throttling;
- one-time reset and verification tokens;
- remember-token rotation and replay detection;
- refresh-token family rotation and reuse detection;
- recovery-code consumption;
- TOTP step replay prevention;
- device approval and step-up challenges.

## Keys

`AuthKeyCoordinator` maintains independent purposes for password peppering, PAT hashing, remember credentials, reset tokens, verification tokens, trusted devices, MFA encryption, device fingerprints, audit pseudonymization, passkey challenges, federation state, and cluster messages.

Each key has a stable ID, purpose, algorithm, creation/activation/retirement timestamps, and primary/verification-only status. Rotation activates a new key while retaining old keys for bounded verification.

## Sessions, devices, and revocation

`IdentitySessionManager` delegates to RawNode Session where available and uses its registry and revocation epochs. Device records are opaque identifiers with bounded metadata, first/last seen timestamps, trust state, assurance, tenant scope, and revocation state.

Logout-all and logout-other-devices coordinate session revocation, remember-token families, refresh-token families, and distributed invalidation rather than only clearing one cookie.

## Authorization

Gate remains the fluent application API. `AccessGateAdapter` delegates role/permission and wildcard decisions to RawNode Access while retaining local closures, policies, before/after hooks, structured responses, denial status, and decision explanation.

## MFA and passkeys

`MfaFactorRegistry` models TOTP, recovery codes, trusted devices, passkeys, and future factors with factor IDs, enrollment state, timestamps, tenant scope, assurance, and versioned encrypted material.

TOTP secrets are encrypted once, pending enrollment expires, accepted time steps cannot be replayed, and recovery codes are atomically consumed. Passkeys use Node crypto plus RawNode CBOR/COSE parsing, challenge storage, RP/origin checks, signature verification, counters, backup state, and credential revocation.

## Federation and impersonation

Federation providers are registered behind a stable adapter contract. State and nonce material use one-time credentials and purpose-separated keys. Impersonation retains both actor and subject identities, reason, scope, start/expiry, assurance, and audit correlation.

## Observability

Metrics use bounded label schemas and series ceilings. User IDs, emails, IP addresses, arbitrary tenant strings, session IDs, and token IDs are never metric labels. The tracer exposes hook-based spans for credential extraction, guard resolution, provider lookup, password verification, account policy, MFA, authorization, and persistence.

Health separates liveness, readiness, degraded capability, and deep diagnostics. Identity Studio is loopback-only and read-only by default; mutations require explicit enablement, authorization, recent MFA assurance, a reason, and critical audit recording.

## Lifecycle ownership

The canonical module provider owns configuration compilation, bindings, middleware, commands, optional warmup, and teardown. Foundation only re-exports the canonical provider. Tenant managers share root-owned services and never close them. Root teardown closes owned stores and resources exactly once.
