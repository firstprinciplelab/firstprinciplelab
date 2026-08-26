# RawNode JWT Security Model

## Security invariants

1. The token header never chooses an algorithm outside the application/key policy.
2. A key is classified and checked against the selected algorithm before import and cryptographic use.
3. Symmetric and asymmetric key families are never interchangeable.
4. Remote token values such as `kid`, issuer, and tenant do not construct arbitrary network or filesystem locations.
5. Protected headers and claims are bounded before expensive work.
6. Invalid presented credentials are rejected in the production middleware profile.
7. Revocation and replay services fail closed when production policy requires them.
8. Observability never records token bodies, private key material, secrets, or unrestricted high-cardinality identities.

## Fixed attack classes

- RSA/EC JWK coerced into an HMAC secret
- Prototype-chain `kid` or tenant lookup
- Permissive/noncanonical Base64URL
- Invalid UTF-8 and unbounded compact segments
- Duplicate protected-header members
- Unsupported critical headers and `b64:false`
- Exact expiration-boundary acceptance
- Optional middleware silently ignoring invalid credentials
- Unknown-`kid` JWKS request amplification
- Unrestricted JWKS redirects and private-network targets
- Oversized/malformed/private/symmetric remote JWKS keys
- Cross-issuer or cross-tenant revocation collisions
- Non-awaited remote revocation persistence
- JWE unwrap/decrypt oracle differences
- DPoP replay and confirmation-key mismatch

## Recommended production posture

- `JWT_PROFILE=production`
- Explicit single-family algorithm allow-lists
- At least 32 random bytes for HMAC secrets
- At least 2048-bit RSA keys; use 3072 bits where organizational policy requires it
- Explicit issuer and audience
- Short-lived access tokens
- `jti` on revocable or refresh tokens
- KeyRing rotation with `kid`
- HTTPS JWKS with an allowlisted host
- Fail-closed shared revocation/replay storage
- Cookie JWTs only with secure, HTTP-only cookies and CSRF protection
- `jwt:doctor` as a deployment gate

## Unverified decoding

`decode()`, `decodeUnverified()`, `inspect()`, and `jwt:token:inspect` do not establish trust. Only `verify()` or a runtime verifier validates a token.

## Key material

Do not store private keys or production HMAC secrets in source control. Bind them from the RawNode configuration/secret provider. CLI output redacts private material unless an explicit reveal or output path is used.

## JWKS and SSRF

Production remote JWKS must use HTTPS. Configure `allowedHosts`. Private/reserved network targets are denied by default. Each redirect is revalidated. DNS validation reduces SSRF risk, but application infrastructure should also enforce outbound network policy because DNS resolution can change between validation and connection.

## JWE

JWE is authenticated encryption, not authorization. Decrypted claims still require application policy. Compression is intentionally unsupported to avoid compression side channels and decompression bombs.

## Reporting

Report security issues privately to the RawNode maintainers. Include affected version, reproduction, impact, and suggested mitigation. Do not include real tokens, secrets, or private keys.
