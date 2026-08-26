# Changelog

## Unreleased

### Developer experience and secret safety

- Added `jwt:secret:generate {bytes?}` and standalone `secret:generate`.
- Added exact `base64:`, `base64url:`, and `hex:` environment-value generation.
- Added atomic `.env` persistence with mode `0600`, symbolic-link rejection, duplicate detection, and overwrite protection.
- Added `--encoding` forwarding to standalone HMAC key generation.
- Added framework-neutral argument parsing so provider-registered JWT commands work through RawNode Console's `parse(argv)` then `handle()` lifecycle.
- Preserved `jwt:key:generate` behavior and default redaction.

## 2.0.0 — Enterprise upgrade

### Security

- Added centralized key classification and algorithm binding.
- Closed asymmetric-JWK-to-HMAC confusion.
- Made `kid` and tenant selection prototype-safe.
- Added strict bounded compact parsing, duplicate-header detection, critical-header enforcement, and exact expiration boundaries.
- Added JWKS SSRF, redirect, response-size, key-set, negative-cache, rate-limit, backoff, and circuit-breaker controls.
- Added durable namespaced revocation and refresh-token reuse detection.
- Hardened optional middleware and cookie-CSRF behavior.
- Added JWE oracle-resistant failure normalization and DPoP confirmation binding.

### Architecture

- Added `JwtRuntime`, `KeyRing`, token policies, fluent builders, resources, lifecycle, health, and plugins.
- Separated standalone `public.js` from RawNode cache-coupled `index.js`.
- Added metrics, audit events, diagnostics channel, and AsyncLocalStorage context.

### Features

- Added Ed25519 and Ed448.
- Added compact JWE (`dir`, `RSA-OAEP-256`, `ECDH-ES` with `A256GCM`).
- Added OAuth/OIDC token profiles, confirmation claims, and DPoP.
- Added enterprise console commands and standalone CLI.
- Added JSDoc/TypeScript declarations.

### Compatibility

- Preserved the original public facade and valid call signatures.
- Preserved `RawNodeCache` on the framework-integrated entry.
- Preserved legacy `jwt.signer.verify()` null-on-failure behavior.
- Added `v1`, `strict`, `production`, and `fips` profiles.
