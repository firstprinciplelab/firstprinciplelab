# RawNode JWT Enterprise Architecture

## Design goals

RawNode JWT is organized as a compatibility facade over an isolated, policy-driven security runtime. The architecture keeps the established `sign()`, `verify()`, middleware, resolver, and revocation contracts while placing strict parsing, key classification, token-purpose validation, bounded remote I/O, observability, and lifecycle management behind those APIs.

The implementation uses only Node.js primitives and Web Platform APIs available in supported Node releases. No runtime dependency is required.

## Request flow

```text
HTTP / WS / TCP authentication boundary
        │
        ▼
Credential extraction and conflict policy
        │
        ▼
Bounded compact-token parser
  ├─ exact three-segment JWS shape
  ├─ canonical Base64URL
  ├─ fatal UTF-8
  ├─ duplicate protected-header detection
  └─ JSON depth/key/string/array limits
        │
        ▼
Token policy resolution
  ├─ compatibility profile
  ├─ purpose profile (access, refresh, ID token, ...)
  ├─ issuer/audience/claim schema
  └─ algorithm allow-list
        │
        ▼
Key resolution
  ├─ static key / async resolver
  ├─ KeyRing
  ├─ remote JWKS store
  ├─ tenant allow-list store
  └─ external signer contract
        │
        ▼
Key classification and algorithm binding
  ├─ symmetric / RSA / EC / OKP
  ├─ public / private / secret
  ├─ curve and key-operation checks
  └─ strength requirements
        │
        ▼
Node Crypto or WebCrypto signature operation
        │
        ▼
Claims, confirmation, and revocation validation
        │
        ▼
Verified payload + bounded metadata
        │
        ├─ RawNode request context
        ├─ metrics and diagnostics_channel
        ├─ redacted audit event
        └─ controller / guard / policy
```

## Layering

### Compatibility facade

`src/jwt/public.js` is the standalone public surface. It preserves the direct functional API and adds the runtime, fluent, JWE, DPoP, KeyRing, policy, metrics, and diagnostics exports.

`src/jwt/index.js` is the RawNode-integrated entry. It extends the standalone facade with the existing RawNode cache export without making the standalone core depend on framework internals.

### JOSE mechanism layer

- `algs/` contains HMAC, RSA, RSA-PSS, ECDSA, and Edwards-curve implementations.
- `security/TokenParser.js` owns compact JWS parsing and bounded JSON decoding.
- `jwe/index.js` owns compact JWE encryption/decryption and nested sign/encrypt helpers.
- `utils/key-cache.js` provides bounded, promise-aware key import caching.

The mechanism layer does not decide token purpose. It performs cryptographic operations only after policy and key compatibility have been established.

### Key subsystem

`security/KeyClassifier.js` is the single source of truth for key family, material type, key role, curve, strength, JWK metadata, and algorithm compatibility.

`keys/KeyRing.js` models key lifecycle with primary, active, retiring, retired, and compromised states plus signing and verification windows. It can publish public-only JWKS documents with stable ETags.

`keys/JwksKeyStore.js` resolves remote public keys through a bounded, abortable state machine. It includes conditional requests, negative key caching, refresh budgets, backoff, circuit breaking, SSRF controls, and stale-key policy.

`keys/MultiTenantKeyStore.js` allows untrusted routing claims or request context to select only from a preconfigured tenant map. Tenant values never become arbitrary network locations or paths.

### Policy subsystem

`policy/TokenPolicy.js` compiles token-purpose rules. A policy can constrain:

- JOSE `typ` and algorithm set
- issuer and audience
- required claims
- maximum lifetime and future timestamps
- JWT ID and nonce requirements
- custom synchronous or asynchronous claim validation
- confirmation-key requirements

`compatibility/CompatibilityProfile.js` controls parser strictness, claim boundaries, optional-auth semantics, key strength, and operational defaults independently of token purpose.

### Runtime subsystem

`runtime/JwtRuntime.js` is the enterprise composition root. It owns:

- normalized sign and verify defaults
- compatibility and purpose policies
- signing and verification keys
- key rings and remote stores
- revocation manager
- metrics and audit services
- plugins and hooks
- health, warmup, snapshot, and shutdown

Configuration is compiled once and reused by signer/verifier factories and fluent builders. Per-operation overrides remain additive and request-scoped.

### Revocation subsystem

`revocation/RevocationManager.js` supports:

- token/JTI revocation
- token-fingerprint revocation
- subject-wide revoked-before cutoffs
- session revocation
- tenant-wide revoked-before cutoffs
- signing-key compromise cutoffs
- refresh-token family/reuse protection

Keys are scoped by application, environment, issuer, tenant, token type, and identity. Broader revocations use explicit wildcard lookups rather than collapsing namespaces.

### Observability subsystem

- `JwtMetrics` stores bounded low-cardinality counters and histograms and can emit Prometheus text.
- `JwtAudit` emits redacted structured records to bounded history, RawNode Events, RawNode Logger, and diagnostics channels.
- `JwtContext` uses `AsyncLocalStorage` for request correlation without global mutable state.
- `JwtDoctor` evaluates production posture and reports critical, warning, and informational findings.

Secrets, private keys, raw tokens, subjects, JWT IDs, and unrestricted tenant values are excluded from metric labels and normal audit records.

## Async and non-blocking guarantees

The module avoids synchronous file and network I/O in request paths. Cryptographic work selects WebCrypto for asymmetric operations when available and can force non-blocking execution through `nonBlocking: true`. Remote JWKS, cache, resolver, external signer, revocation, and custom validator operations are asynchronous and accept cancellation/deadline context where applicable.

Backpressure is enforced through bounded pending misses, refresh budgets, negative caches, circuit breakers, queue limits, and lifecycle cancellation. Background JWKS refresh timers are unreferenced and are stopped during runtime shutdown.

## Failure boundaries

The runtime distinguishes:

- malformed token
- unsupported or disallowed algorithm
- incompatible key material
- invalid signature
- expired/not-active token
- claim-policy failure
- revoked token
- key-resolution failure
- JWKS transient failure
- JWKS permanent/security failure
- cancellation/deadline expiration

Public middleware responses remain intentionally generic unless safe error exposure is explicitly enabled. Internal errors retain stable class names, codes, categories, retryability, status, and redacted details.

## Extension model

New algorithms are registered through the bounded algorithm registry. New token purposes are added to a policy registry. New runtime hooks use plugins with isolated production error handling. New key sources implement the async key-store contract. New revocation stores implement cache-like `get`, `set`, and optional atomic `add` operations.

The extension points are additive; the original facade does not need to change when a new provider or policy is introduced.
