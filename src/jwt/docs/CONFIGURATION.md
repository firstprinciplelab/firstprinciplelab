# RawNode JWT Configuration Reference

The shipped `config/jwt.js` is an ESM RawNode configuration module. Environment variables are read once when the configuration module is loaded, then the service provider merges application overrides and freezes the resulting top-level configuration.

## Profiles

| Value | Intended use | Core behavior |
|---|---|---|
| `v1` / `compat` | Existing applications | Preserves accepted legacy inputs and optional-auth behavior where safe |
| `strict` | Migration and test environments | Canonical parsing, key-family enforcement, stricter claims and identifiers |
| `production` | Internet-facing production | Strict behavior plus strong keys, bounded resources, fail-closed security services, metrics |
| `fips` | FIPS-constrained deployments | Production posture restricted to configured FIPS-compatible algorithms/runtime capabilities |

Use `JWT_PROFILE=production` for new production applications.

## Root settings

| Key | Environment | Default | Meaning |
|---|---|---:|---|
| `profile` | `JWT_PROFILE` | `v1` | Compatibility/security profile |
| `environment` | `APP_ENV` / `NODE_ENV` | `development` | Revocation and audit namespace |
| `secret` | `JWT_SECRET` / `APP_KEY` | unset | Compatibility symmetric key |
| `keys` | `JWT_KEYS_JSON` | unset | Optional KeyRing entries; secret-provider binding is preferred |
| `keyRingName` | `JWT_KEYRING` | `default` | Logical key-ring name |

For asymmetric production deployments, bind `jwt.signingKey`, `jwt.verificationKey`, `jwt.keys`, or `jwt.externalSigner` in the container rather than placing private material in environment JSON.

## Startup

| Key | Environment | Default |
|---|---|---:|
| `startup.warmup` | `JWT_WARMUP` | true in production |
| `startup.failFast` | `JWT_FAIL_FAST` | true for production/fips |
| `startup.failOnDoctorCritical` | `JWT_FAIL_ON_DOCTOR_CRITICAL` | false |

Warmup imports configured keys and warms remote stores. Fail-fast prevents readiness when required signing or verification resources are unusable.

## Signing

| Key | Environment | Default |
|---|---|---:|
| `sign.algorithm` | `JWT_ALGORITHM` | `HS256` |
| `sign.algorithms` | `JWT_SIGN_ALGORITHMS` | selected algorithm |
| `sign.issuer` | `JWT_ISSUER` | unset |
| `sign.audience` | `JWT_AUDIENCE` | unset |
| `sign.expiresIn` | `JWT_EXPIRES_IN` | `15m` |
| `sign.nonBlocking` | `JWT_NON_BLOCKING` | true |
| `sign.minimumHmacBytes` | `JWT_MIN_HMAC_BYTES` | 32 in hardened profiles |
| `sign.minimumRsaBits` | `JWT_MIN_RSA_BITS` | 2048 in hardened profiles |

## Verification

| Key | Environment | Default |
|---|---|---:|
| `verify.algorithms` | `JWT_VERIFY_ALGORITHMS` | signing algorithm set |
| `verify.issuer` | `JWT_ISSUER` | unset |
| `verify.audience` | `JWT_AUDIENCE` | unset |
| `verify.clockTolerance` | `JWT_CLOCK_TOLERANCE` | 0 seconds |
| `verify.maxAge` | `JWT_MAX_AGE` | unset |
| `verify.deadlineMs` | `JWT_VERIFY_DEADLINE_MS` | 10000 |
| `verify.nonBlocking` | `JWT_NON_BLOCKING` | true |

Production verification should always configure an explicit algorithm set and normally configure issuer and audience.

## Parser and identifier limits

| Key | Environment | Default |
|---|---|---:|
| `limits.maxTokenBytes` | `JWT_MAX_TOKEN_BYTES` | 65536 |
| `limits.maxHeaderBytes` | `JWT_MAX_HEADER_BYTES` | 16384 |
| `limits.maxPayloadBytes` | `JWT_MAX_PAYLOAD_BYTES` | 49152 |
| `limits.maxSignatureBytes` | `JWT_MAX_SIGNATURE_BYTES` | 16384 |
| `limits.maxJsonDepth` | `JWT_MAX_JSON_DEPTH` | 32 |
| `limits.maxJsonKeys` | `JWT_MAX_JSON_KEYS` | 4096 |
| `limits.maxArrayItems` | `JWT_MAX_ARRAY_ITEMS` | 10000 |
| `limits.maxStringBytes` | `JWT_MAX_STRING_BYTES` | 65536 |
| `limits.maxKidBytes` | `JWT_MAX_KID_BYTES` | 512 |
| `limits.maxTenantIdBytes` | `JWT_MAX_TENANT_BYTES` | 512 |

These are hard allocation and parser-abuse controls, not ordinary validation rules.

## Remote JWKS

Enable through `JWT_JWKS_URI` or `JWT_JWKS_ENABLED=true`.

| Key | Environment | Default |
|---|---|---:|
| `jwks.uri` | `JWT_JWKS_URI` | unset |
| `jwks.allowedHosts` | `JWT_JWKS_ALLOWED_HOSTS` | empty |
| `jwks.timeout` | `JWT_JWKS_TIMEOUT_MS` | 5000 ms |
| `jwks.cacheTtl` | `JWT_JWKS_CACHE_TTL` | 300 s |
| `jwks.staleTtl` | `JWT_JWKS_STALE_TTL` | 3600 s |
| `jwks.negativeTtl` | `JWT_JWKS_NEGATIVE_TTL` | 30 s |
| `jwks.maxNegativeEntries` | `JWT_JWKS_NEGATIVE_MAX` | 2048 |
| `jwks.maxResponseBytes` | `JWT_JWKS_MAX_RESPONSE_BYTES` | 1 MiB |
| `jwks.maxJwkBytes` | `JWT_JWKS_MAX_KEY_BYTES` | 64 KiB |
| `jwks.maxKeys` | `JWT_JWKS_MAX_KEYS` | 256 |
| `jwks.maxRedirects` | `JWT_JWKS_MAX_REDIRECTS` | 2 |
| `jwks.maxPendingMisses` | `JWT_JWKS_MAX_PENDING_MISSES` | 1024 |
| `jwks.maxRefreshesPerWindow` | `JWT_JWKS_REFRESH_BUDGET` | 20 |
| `jwks.refreshWindowMs` | `JWT_JWKS_REFRESH_WINDOW_MS` | 60000 ms |
| `jwks.circuitFailures` | `JWT_JWKS_CIRCUIT_FAILURES` | 5 |
| `jwks.circuitOpenMs` | `JWT_JWKS_CIRCUIT_OPEN_MS` | 30000 ms |
| `jwks.baseBackoffMs` | `JWT_JWKS_BACKOFF_BASE_MS` | 500 ms |
| `jwks.maxBackoffMs` | `JWT_JWKS_BACKOFF_MAX_MS` | 30000 ms |
| `jwks.backoffJitter` | `JWT_JWKS_BACKOFF_JITTER` | 0.2 |
| `jwks.honorRetryAfter` | `JWT_JWKS_RETRY_AFTER` | true |
| `jwks.allowInsecureHttp` | `JWT_JWKS_ALLOW_HTTP` | false |
| `jwks.allowPrivateNetwork` | `JWT_JWKS_ALLOW_PRIVATE_NETWORK` | false |
| `jwks.allowSymmetricJwks` | `JWT_JWKS_ALLOW_SYMMETRIC` | false |
| `jwks.allowPrivateJwks` | `JWT_JWKS_ALLOW_PRIVATE_KEYS` | false |
| `jwks.requireJsonContentType` | `JWT_JWKS_REQUIRE_JSON` | true |
| `jwks.backgroundRefresh` | `JWT_JWKS_BACKGROUND_REFRESH` | true in production |

Production should set an explicit host allow-list. Redirect targets are revalidated under the same network policy.

## Tenancy

| Key | Environment | Default |
|---|---|---:|
| `tenancy.enabled` | `JWT_TENANCY_ENABLED` | false |
| `tenancy.tenantsBinding` | `JWT_TENANTS_BINDING` | `jwt.tenants` |
| `tenancy.defaultTenant` | `JWT_DEFAULT_TENANT` | unset |
| `tenancy.maxTenantIdBytes` | `JWT_MAX_TENANT_BYTES` | 512 |

Bind a `Map`, own-property-safe object, or supported tenant descriptor at `jwt.tenants`. Tenant resolution is allow-list-only.

## Revocation

| Key | Environment | Default |
|---|---|---:|
| `revocation.enabled` | `JWT_REVOCATION_ENABLED` | false |
| `revocation.cacheBinding` | `JWT_REVOCATION_CACHE` | `cache` |
| `revocation.prefix` | `JWT_REVOCATION_PREFIX` | `rawnode:jwt:revocation:` |
| `revocation.failClosed` | `JWT_REVOCATION_FAIL_CLOSED` | true in hardened profiles |
| `revocation.channel` | `JWT_REVOCATION_CHANNEL` | `rawnode:jwt:revoked` |
| `revocation.checkLegacy` | `JWT_REVOCATION_CHECK_LEGACY` | false |
| `revocation.writeLegacy` | `JWT_REVOCATION_WRITE_LEGACY` | false |

Legacy blacklist compatibility is opt-in so new deployments do not collapse enterprise namespaces into a bare JTI key.

## Middleware

| Key | Environment | Default |
|---|---|---:|
| `middleware.userProperty` | `JWT_USER_PROPERTY` | `user` |
| `middleware.authProperty` | `JWT_AUTH_PROPERTY` | `auth` |
| `middleware.headerName` | `JWT_HEADER` | `authorization` |
| `middleware.cookieName` | `JWT_COOKIE` | unset |
| `middleware.credentialConflict` | `JWT_CREDENTIAL_CONFLICT` | `reject` |
| `middleware.csrfRequired` | `JWT_COOKIE_CSRF` | true for production cookie JWTs |
| `middleware.exposeErrors` | `JWT_EXPOSE_ERRORS` | false |

`credentialConflict` accepts `reject`, `header`, or `cookie`. Cookie credentials on unsafe HTTP methods require a CSRF validator in the production profile unless explicitly disabled.

## Policies

The configuration includes `access` and `refresh` examples. Additional policies can be added under `policies` and selected through `runtime.profile(name)` or the `policy` operation option.

A policy can set `typ`, `algorithms`, `issuer`, `audience`, `requiredClaims`, `requireJti`, `requireNonce`, `maxLifetime`, `maxFutureIat`, custom claim schemas, and custom validators.

## Metrics and audit

| Key | Environment | Default |
|---|---|---:|
| `metrics.enabled` | `JWT_METRICS` | true |
| `metrics.prefix` | `JWT_METRICS_PREFIX` | `rawnode_jwt` |
| `metrics.maxSeries` | `JWT_METRICS_MAX_SERIES` | 1024 |
| `metrics.historyLimit` | `JWT_METRICS_HISTORY` | 256 |
| `audit.enabled` | `JWT_AUDIT` | true |
| `audit.historyLimit` | `JWT_AUDIT_HISTORY` | 256 |
| `audit.diagnostics` | `JWT_DIAGNOSTICS` | true |

## Key cache

`JWT_KEY_CACHE_MAX` controls the bounded shared key-import cache. Promise entries deduplicate concurrent imports; rejected imports are evicted.

## Recommended production baseline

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
JWT_MIN_RSA_BITS=2048
JWT_REVOCATION_ENABLED=true
JWT_REVOCATION_FAIL_CLOSED=true
JWT_JWKS_URI=https://identity.example.test/.well-known/jwks.json
JWT_JWKS_ALLOWED_HOSTS=identity.example.test
JWT_JWKS_BACKGROUND_REFRESH=true
JWT_EXPOSE_ERRORS=false
```
