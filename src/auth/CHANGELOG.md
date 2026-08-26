# Changelog

## 2.0.0-identity.0 — RawNode Identity Platform

### Compatibility

- Preserved the existing `AuthManager`, `AuthRequestContext`, guards, providers, middleware factories, facades, exceptions, request helpers, token APIs, and testing APIs.
- Added a frozen public compatibility manifest and behavior probes.
- Added an installed package-consumer test covering every package subpath.
- Added a canonical module-owned provider plus a Foundation compatibility re-export.

### Identity runtime

- Added immutable `AuthPrincipal` and `AuthenticationResult` contracts.
- Added protocol-neutral `AuthExecutionContext` with abort/deadline propagation.
- Added extensible credential extraction and conflict arbitration.
- Added a single-pass authentication pipeline and account eligibility policy.
- Added assurance levels, step-up challenges, and trusted-device support.
- Added purpose-separated, rotation-aware key coordination.

### Atomic security state

- Added process-local linearizable and RawNode Redis atomic stores.
- Added atomic one-time credential consumption.
- Added atomic login throttling.
- Added remember-token replacement rotation and replay-family revocation.
- Added refresh-token family rotation and reuse detection.
- Added atomic recovery-code use and TOTP replay prevention.

### Sessions, tokens, and devices

- Added device registry and session control-plane integration.
- Added session listing, current/other/all-device revocation, and revocation epochs.
- Added token families, audience/origin/network/device constraints, idle/absolute expiry, use ceilings, security stamps, and revocation reasons.

### Account lifecycle

- Added password reset, password confirmation, history/expiry hooks, rehash coordination, and security-stamp rotation.
- Added email verification and email-change challenge flows.
- Added account active/locked/suspended/deleted/tenant/verification/password-expiry policies.

### Advanced identity

- Added MFA factor registry and encrypted factor material.
- Added passkey/WebAuthn challenge, credential, verification, and counter support.
- Added federation provider registry and one-time state handling.
- Added dual-identity impersonation with actor/subject audit context.

### Authorization and security

- Added Gate-to-RawNode-Access delegation while preserving local policies and hooks.
- Added RawNode Security risk/admission/audit integration.
- Added adaptive challenge, deny, and quarantine decisions.

### Operations and DX

- Added fluent auth, token, session, and challenge builders.
- Added expanded middleware vocabulary.
- Added configuration compiler, redacted fingerprints, drift diagnostics, and capability checks.
- Added bounded metrics, tracing, flight recorder, liveness/readiness/degraded health, CLI commands, scaffolding, and Identity Studio.
- Added strict ESM TypeScript declarations and deterministic testing fakes.
- Added zero-dependency benchmarks, manifests, installer verification, and rollback tooling.
