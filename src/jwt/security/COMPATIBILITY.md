# Compatibility Profiles

## `v1` / `compat`

Preserves historical acceptance behavior where doing so does not retain a vulnerability:

- permissive Base64URL
- legacy expiration equality behavior
- optional middleware may ignore invalid presented credentials
- no minimum key-size policy
- no mandatory algorithm allow-list

Security fixes that reject dangerous or nonsensical inputs apply to every profile, including asymmetric-key/HMAC confusion and prototype-chain lookup.

## `strict`

Adds canonical parsing, fatal UTF-8, duplicate-header rejection, blocked dangerous keys, strict claim types, exact expiration boundaries, 32-byte HMAC minimums, 2048-bit RSA minimums, and rejection of invalid presented optional credentials.

## `production`

Includes strict behavior and additionally requires an explicit algorithm allow-list or an algorithm-bound key, uses tighter token limits, and defaults revocation failures to fail closed.

## `fips`

Uses the production posture and restricts algorithms to the configured FIPS-compatible set. `jwt:doctor` checks whether the active Node runtime reports FIPS mode when the FIPS profile is selected.

## Preserved contracts

- Public export names and argument order
- Async return values
- Existing twelve algorithms
- Existing error names and codes
- Existing JWKS and multi-tenant factory names
- Existing middleware factory
- Existing decode behavior in `v1`
- Existing `RawNodeCache` export from the framework-integrated entry
- Existing `jwt.signer.verify()` null-on-failure binding
