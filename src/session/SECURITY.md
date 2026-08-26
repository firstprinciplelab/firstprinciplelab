# Security Model

## Secrets and key rotation

RawNode Session derives independent encryption and signing material from the configured key ring. Version 3 tokens authenticate their purpose, audience, namespace, cookie identity, issue time, expiry, key ID, and payload.

Production keys should contain at least 32 unpredictable bytes. Use separate key rings for separate applications and environments. Do not reuse a development key in production.

The first active key writes new tokens. Retired keys remain read-only. Diagnostics report key IDs and policy findings without revealing secret bytes.

## Token purposes

The following uses are cryptographically separated:

- stateful session-ID cookie;
- stateless session-data cookie;
- encrypted store record;
- invalidation envelope.

A valid token for one purpose is rejected in another context.

## Expiry

Stateful records support idle and absolute expiry. Version 3 stateless tokens carry authenticated expiry, so a copied cookie cannot be replayed indefinitely merely because it is supplied outside a browser.

## Cookies

Production recommendations:

```text
HttpOnly=true
Secure=auto or true
SameSite=Lax or Strict
Path=/
Priority=High
prefixPolicy=auto or host
```

`SameSite=None` requires `Secure`. `__Host-` identity requires a secure cookie, path `/`, and no domain. Trusted-proxy evaluation must match the real reverse-proxy boundary.

Cookie parsing is bounded by total header bytes and pair count. Duplicate names follow an explicit `first`, `last`, or `reject` policy.

## CSRF

The middleware supports:

- intent-scoped tokens;
- optional masking;
- constant-time comparison;
- origin validation;
- trusted-origin lists;
- Fetch Metadata validation;
- configurable form field and headers;
- production rejection of query-string tokens.

Rotate the CSRF token after login, logout, MFA completion, privilege elevation, and session regeneration.

## Session fixation

Authentication should regenerate the session after identity or privilege changes:

```js
await req.session.regenerate({ userId: user.id });
req.session.put('user_id', user.id);
```

Regeneration writes the new record before revoking the old identifier. This avoids an availability gap and prevents fixation.

## Serialization policy

The serializer rejects or strips unsupported values according to profile. It bounds:

- depth;
- object keys;
- array items;
- graph nodes;
- work units;
- key bytes;
- value bytes;
- total session bytes.

Prototype-sensitive property names, cycles, accessors, `toJSON()`, binary values, dates, BigInts, and unsupported JavaScript types follow explicit policies. Production and strict profiles reject ambiguous values.

## Concurrency

`conflict: 'reject'` requires atomic compare-and-swap. `merge` performs a bounded three-way merge based on the mutation journal. Security-sensitive updates should use a distributed lock where the selected driver provides one.

The encrypted-store decorator never silently downgrades an atomic request.

## Revocation

Revocation epochs invalidate all sessions older than the latest epoch for a user or tenant. They avoid full-key scans and remain authoritative after process restart. A fail-closed policy is available for strict deployments.

Pub/Sub invalidation accelerates cache cleanup but is not the sole source of security truth when revocation epochs are enabled.

## Invalidation envelopes

Invalidation messages are bounded, authenticated, namespaced, timestamped, deduplicated, and checked against a replay window. Raw session IDs should not be placed in public logs or metric labels.

## Logging and diagnostics

The flight recorder and diagnostic events redact identifiers and never include complete session payloads by default. Error objects use stable codes and classify retryability and delivery ambiguity.

## Reporting a security issue

Treat session keys, copied tokens, raw store records, and production request traces as secrets. Do not attach them to public issues. Rotate exposed keys and revoke affected user or tenant epochs immediately.
