# Compatibility Contract

RawNode Hash uses a permanent compatibility-adapter policy: released public APIs and stored password formats are not removed merely because the internal engine changes.

## Preserved public surfaces

### Callable root facade

The default export remains callable and retains `Hash`, `instance`, `core`, `password`, `sum`, `sumStream`, `sumFile`, `hmac`, `b64url`, `hex`, `stableStringify`, `ctEqual`, `randomBytesSafe`, `hooks`, `use`, `supportedAlgos`, `stats`, pepper controls, and FIPS controls.

### Focused class

`Hash` preserves `passwordHash`, `passwordVerify`, `needsRehash`, digest, stream, HMAC, canonical serialization, hooks, plugins, metrics, events, configuration updates, and lifecycle behavior.

### Functional core

`core/password`, `core/sum`, `core/hmac`, `core/enc`, `core/hooks`, `core/metrics`, and `core/errors` remain importable and delegate to the canonical runtime with the `core-v1` profile.

### Legacy app class

`LegacyHash` preserves colon-delimited password methods, PHC methods inherited from `Hash`, token helpers, HMAC, UUID, slug, hash streams, retry helpers, configuration updates, hooks, plugins, legacy events, and legacy metrics shapes.

## Preserved password formats

| Format | Example prefix/shape | Verification status |
|---|---|---|
| Focused PHC scrypt | `$scrypt$ln=...` | Permanent |
| Focused PHC PBKDF2 | `$pbkdf2-sha256$iter=...` | Permanent |
| Core PHC records | PHC, core-v1 preprocessing | Permanent |
| App PHC records | PHC, app-v1 preprocessing | Permanent |
| Legacy PBKDF2 | `iterations:keylen:digest:salt:hash` | Permanent |
| Legacy scrypt | `scrypt:N:r:p:keylen:salt:hash` | Permanent |
| AuthCrypto scrypt | `scrypt:saltHex:hashHex` | Permanent |

## Compatibility profiles

The original implementations differed in Unicode and pepper preprocessing. Those differences are preserved deliberately:

- `focused-v1`: historical focused NFKC behavior.
- `core-v1`: historical buffer-or-string conversion and prefix-null pepper composition.
- `app-v1`: historical buffer-or-string conversion and append-pepper composition.

The compatibility profile is selected by the adapter that issued the call. Existing hashes do not need bulk rewriting.

## Canonical object encodings

Object hashes and signatures can depend on historical serialization details. RawNode therefore keeps:

- `focused-v1`
- `core-v1`
- `app-v1`
- `canonical-v2`

Existing signatures should continue using their original canonicalizer. New protocols should explicitly record `canonical-v2` in their envelope metadata.

## Intentional security corrections

The following changes do not alter successful cryptographic outputs:

- caller-owned key and pepper buffers are copied before use;
- old internal pepper buffers are wiped on replacement;
- malformed and over-cost stored records are rejected before KDF execution;
- password mismatches never return actionable rehash instructions;
- unsafe audit payloads are redacted by default;
- worker-per-request behavior is replaced by a bounded reusable pool;
- close listeners observe shutdown before listener removal;
- ESM facade wiring no longer relies on `module.exports` or `require.resolve`.

## Compatibility test corpus

The bundled tests assert fixed byte-for-byte vectors for password records, canonical serialization, digests, HMAC, Unicode input, buffer input, peppers, historical return shapes, event names, metrics shapes, and all legacy record parsers.
