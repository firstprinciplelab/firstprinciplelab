# RawNode JWT Enterprise Upgrade

A zero-dependency, modern-ESM JWT/JOSE security subsystem for RawNode. This upgrade keeps the established RawNode JWT facade and its valid inputs while adding strict security profiles, isolated runtimes, key lifecycle management, hardened remote JWKS resolution, durable revocation, fluent APIs, observability, JWE, OAuth/OIDC policies, DPoP, CLI tooling, and comprehensive contract/security tests.

## Compatibility promise

Existing application code remains valid:

```js
import jwt from '#jwt';

const token = await jwt.sign({ sub: 'user-1' }, secret, {
  alg: 'HS256',
  expiresIn: '15m',
});

const payload = await jwt.verify(token, secret, {
  algorithms: ['HS256'],
});
```

The following established exports remain available:

- `sign`, `verify`, `decode`, `decodeJSON`, `decodePart`
- `revoke`, `isRevoked`, `authenticate`
- `createSigner`, `createVerifier`
- `createJWKSKeyStore`, `createJWKSKeyResolver`, `createMultiTenantKeyStore`
- `RawNodeCache` from the RawNode-integrated `src/jwt/index.js`
- All original error class names and codes

The default compatibility profile remains `v1`. New applications should select `production`; existing applications can migrate deliberately through `strict` first.

## Major capabilities

### Security boundary

- Central key classification for raw secrets, `oct` JWKs, PEM/DER, X.509, Node `KeyObject`, WebCrypto `CryptoKey`, RSA, EC, OKP, and wrapped key entries.
- Algorithm-to-key enforcement before and after key import.
- Protection against asymmetric-JWK-to-HMAC confusion.
- Prototype-safe `kid` and tenant resolution.
- Canonical Base64URL, fatal UTF-8, duplicate protected-header detection, critical-header enforcement, dangerous-key rejection, and bounded JSON parsing.
- Exact `exp` boundary and strict NumericDate support.
- Minimum HMAC and RSA key strength in strict/production profiles.
- Explicit token-purpose policies to prevent cross-JWT confusion.

### Algorithms

- HMAC: `HS256`, `HS384`, `HS512`
- RSA PKCS#1 v1.5: `RS256`, `RS384`, `RS512`
- RSA-PSS: `PS256`, `PS384`, `PS512`
- ECDSA: `ES256`, `ES384`, `ES512`
- Fully specified Edwards curves: `Ed25519`, `Ed448`
- Legacy `EdDSA` remains available in compatibility mode

### Enterprise runtime

`JwtRuntime` owns immutable defaults, policies, metrics, audit events, key rings, remote key stores, revocation, plugins, health, warmup, and lifecycle shutdown.

```js
import { createJwtRuntime } from '#jwt';

const jwt = createJwtRuntime({
  compatibility: 'production',
  key: secret,
  sign: {
    algorithm: 'HS256',
    algorithms: ['HS256'],
    issuer: 'https://identity.example.test',
    audience: 'rawnode-api',
    expiresIn: '15m',
  },
  verify: {
    algorithms: ['HS256'],
    issuer: 'https://identity.example.test',
    audience: 'rawnode-api',
  },
});

const token = await jwt.sign({ sub: 'user-1' });
const user = await jwt.verify(token);
```

### Fluent API

```js
const token = await jwt
  .profile('access')
  .token()
  .issuer('https://identity.example.test')
  .subject('user-1')
  .audience('rawnode-api')
  .claim('scope', ['orders:read'])
  .expiresIn('15m')
  .algorithm('RS256')
  .sign();

const verified = await jwt
  .profile('access')
  .verifier(token)
  .fromIssuer('https://identity.example.test')
  .forAudience('rawnode-api')
  .require('sub', 'scope')
  .complete()
  .verify();
```

### KeyRing and rotation

```js
import { KeyRing } from '#jwt';

const ring = new KeyRing([
  {
    id: '2026-07-primary',
    material: privateKey,
    algorithms: ['RS256'],
    status: 'primary',
    purposes: ['access'],
  },
]);

ring.rotate(
  {
    id: '2026-08-primary',
    material: nextPrivateKey,
    algorithms: ['RS256'],
  },
  { verifyFor: 24 * 60 * 60 },
);

const { jwks, etag } = await ring.publishJwks();
```

The previous primary becomes a verification-only retiring key. Compromised keys can be disabled immediately, while `signUntil` and `verifyUntil` permit controlled grace periods.

### Remote JWKS

```js
const store = jwt.createJWKSKeyStore({
  jwksUri: 'https://identity.example.test/.well-known/jwks.json',
  allowedHosts: ['identity.example.test'],
  cache,
  timeout: 5_000,
  cacheTtl: 300,
  staleTtl: 3_600,
  negativeTtl: 30,
  maxResponseBytes: 1024 * 1024,
  maxKeys: 100,
  maxPendingMisses: 1_000,
  maxRefreshesPerMinute: 20,
  circuitFailures: 5,
  baseBackoffMs: 500,
  maxBackoffMs: 30_000,
  backgroundRefresh: true,
});

await store.warmup();
const payload = await jwt.verify(token, store, { algorithms: ['RS256'] });
```

The store includes conditional requests, `304` handling, cache-control TTLs, external-cache persistence, stale-on-transient-failure, negative `kid` caching, refresh budgets, backpressure, Retry-After support, exponential backoff, circuit breaking, redirect revalidation, HTTPS policy, DNS/private-network controls, response/key limits, duplicate-`kid` detection, public-key-only validation, and abortable shutdown.

### Multi-tenancy

```js
const tenants = jwt.createMultiTenantKeyStore({
  tenants: new Map([
    ['acme', acmeKeyStore],
    ['globex', globexKeyStore],
  ]),
  resolveTenant: async (_header, _token, context) => context.tenant,
});
```

Tenant values only select from a preconfigured allow-list. They never construct an arbitrary URL or filesystem path.

### Revocation

```js
import { RevocationManager } from '#jwt';

const revocation = new RevocationManager({
  cache,
  redis,
  application: 'orders-api',
  environment: 'production',
  failClosed: true,
});

await revocation.revoke({ token, payload, header });
await revocation.revokeSubjectBefore(userId, issuedAt, { issuer });
await revocation.revokeSession(sessionId);
await revocation.revokeTenantBefore(tenantId);
await revocation.revokeSigningKey(compromisedKid);
await revocation.consumeRefreshToken(refreshClaims);
```

Revocation keys are namespaced by application, environment, issuer, tenant, token type, and identity. Subject/session/tenant/key cutoffs support wildcard scope checks. Refresh-token consumption uses an atomic cache operation when available and detects reuse.

### Middleware

```js
app.use(jwt.authenticate({
  runtime: jwtRuntime,
  credentialsRequired: false,
  invalidCredentials: 'reject',
  cookieName: 'access_token',
  credentialConflict: 'reject',
  csrfRequired: true,
}));
```

Production semantics distinguish missing credentials from invalid presented credentials:

- no token + optional authentication → continue anonymously
- valid token → attach `req.user` and verified metadata at `req.auth`
- malformed, expired, revoked, or invalid token → reject

Header/cookie conflicts, token size limits, custom extractors, dynamic per-request verification options, Bearer challenges, safe error exposure, and cookie-CSRF checks are supported.

### JWE

Compact JWE supports:

- `dir` + `A256GCM`
- `RSA-OAEP-256` + `A256GCM`
- `ECDH-ES` + `A256GCM`
- sign-then-encrypt and decrypt-then-verify helpers

```js
const encrypted = await jwt.encrypt(
  { sub: 'user-1', secret: 'confidential' },
  encryptionKey,
  { alg: 'RSA-OAEP-256' },
);

const payload = await jwt.decrypt(encrypted, decryptionKey);
```

The implementation rejects compression and unknown critical headers, bounds every compact segment, rejects duplicate protected-header members and private ephemeral keys, and normalizes key-unwrapping/authentication failures.

### OAuth/OIDC and DPoP

Built-in token policies include access tokens, service tokens, ID tokens, refresh tokens, client assertions, email-verification tokens, and password-reset tokens.

```js
const proof = await jwt.dpop.create(
  {
    method: 'POST',
    url: 'https://api.example.test/orders',
    accessToken,
  },
  dpopPrivateKey,
  { alg: 'ES256' },
);

const verifiedProof = await jwt.dpop.verify(proof, {
  method: 'POST',
  url: 'https://api.example.test/orders',
  accessToken,
  accessTokenPayload,
  replayCache: cache,
  replayRequired: true,
});
```

DPoP validates `typ`, embedded public JWK, method, URI, nonce, access-token hash, proof age, replay identity, and the access token’s `cnf.jkt` binding.

### Observability

- Low-cardinality counters and histograms
- Prometheus text output
- Structured redacted audit history
- RawNode Events integration
- RawNode Logger integration
- `node:diagnostics_channel`
- `AsyncLocalStorage` request context
- Runtime and dependency health/readiness

```js
const snapshot = jwtRuntime.snapshot();
const prometheus = jwtRuntime.metrics.prometheus();
const health = jwtRuntime.health();
```

Token bytes, private keys, secrets, subjects, JWT IDs, and unrestricted tenant/issuer values are not emitted as metric labels.

## Configuration

Copy `config/jwt.js` into the RawNode application. Important environment variables include:

```dotenv
JWT_PROFILE=production
JWT_ALGORITHM=RS256
JWT_SIGN_ALGORITHMS=RS256
JWT_VERIFY_ALGORITHMS=RS256
JWT_ISSUER=https://identity.example.test
JWT_AUDIENCE=rawnode-api
JWT_EXPIRES_IN=15m
JWT_WARMUP=true
JWT_FAIL_FAST=true
JWT_REVOCATION_ENABLED=true
JWT_REVOCATION_FAIL_CLOSED=true
JWT_JWKS_URI=https://identity.example.test/.well-known/jwks.json
JWT_JWKS_ALLOWED_HOSTS=identity.example.test
JWT_JWKS_BACKGROUND_REFRESH=true
```

See [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) for the full configuration model.

## Documentation map

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — security/runtime layering and async flow
- [`docs/API.md`](docs/API.md) — public functions, runtime, fluent, JWE, DPoP, and error APIs
- [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) — complete configuration and environment reference
- [`docs/INTEGRATION.md`](docs/INTEGRATION.md) — compatibility-first RawNode overlay procedure
- [`docs/BENCHMARK.md`](docs/BENCHMARK.md) — reproducible regression methodology
- [`SECURITY.md`](SECURITY.md) — threat model, reporting, and operational security guidance
- [`COMPATIBILITY.md`](COMPATIBILITY.md) and [`UPGRADE.md`](UPGRADE.md) — preserved contracts and migration stages

## RawNode container bindings

`JwtServiceProvider` preserves old bindings and adds enterprise services:

| Binding | Purpose |
|---|---|
| `jwt` | Existing facade |
| `jwt.runtime` | Enterprise runtime |
| `jwt.signer` | Legacy-compatible signer/verifier facade |
| `jwt.verifier` | Strict throwing verifier |
| `jwt.middleware` | Configured HTTP middleware |
| `jwt.keyring` | Key lifecycle manager |
| `jwt.revocation` | Revocation manager |
| `jwt.metrics` | Metrics registry |
| `jwt.audit` | Audit event service |
| `jwt.doctor` | Security diagnostic service |
| `jwt.config` | Normalized configuration |

The legacy `jwt.signer.verify()` behavior that returns `null` on invalid input is retained. Use `jwt.verifier`, `jwt.runtime.verify()`, or `jwt.signer.verifyOrThrow()` when failures must throw.

## CLI

Standalone:

```bash
node bin/rawnode-jwt.js doctor
node bin/rawnode-jwt.js secret:generate 32 --encoding base64 --reveal --value-only
node bin/rawnode-jwt.js secret:generate 32 --env-file .env --name JWT_SECRET
node bin/rawnode-jwt.js key:generate RS256 --out storage/keys
node bin/rawnode-jwt.js key:inspect file:storage/keys/private.pem
node bin/rawnode-jwt.js token:inspect "$TOKEN"
node bin/rawnode-jwt.js bench --iterations 10000
```


`jwt:secret:generate` uses cryptographically secure random bytes and emits an
explicitly prefixed value such as `base64:...`, `base64url:...`, or `hex:...`.
It redacts the generated value unless `--reveal` is supplied. Prefer
`--env-file=.env --name=JWT_SECRET` to update an env file without exposing the
secret in terminal output. Existing non-placeholder values require `--force`.

Through the RawNode application console:

```bash
node raw jwt:secret:generate 32 --encoding=base64 --reveal --value-only
node raw jwt:secret:generate 64 --encoding=base64 --reveal --value-only
node raw jwt:secret:generate 32 --encoding=base64 --env-file=.env --name=JWT_SECRET
```

The JWT command objects implement RawNode Console's `parse(argv)` → `handle()`
lifecycle without importing the Console package, preserving the standalone
zero-dependency module boundary.

RawNode Console commands:

```text
jwt:doctor
jwt:policy:list
jwt:key:generate
jwt:secret:generate
jwt:key:inspect
jwt:key:rotate
jwt:jwks:show
jwt:jwks:warm
jwt:token:inspect
jwt:token:revoke
jwt:bench
```

## Validation

```bash
npm run validate
npm run test:security
npm run test:enterprise
npm run bench -- --iterations 5000 --json
```

The validation pipeline checks syntax, relative imports, package exports, loadable entrypoints, TypeScript declarations, the zero-dependency contract, compatibility tests, adversarial security tests, enterprise integration tests, and advanced JOSE flows.

## Runtime support

- ESM
- Node.js 20+
- Primitive Node.js modules only
- No runtime, optional, or peer dependencies

Node currently reports Ed448 WebCrypto as experimental on some releases. RawNode exposes Ed448 but production deployments should verify support in their exact Node build and security policy.
