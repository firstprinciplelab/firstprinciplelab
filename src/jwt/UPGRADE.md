# Upgrade Guide

## 1. Overlay the source

Copy the supplied directories into the RawNode repository root:

```text
src/jwt/
src/foundation/providers/JwtServiceProvider.js
config/jwt.js
bin/rawnode-jwt.js
```

RawNode already maps `#jwt` and `#jwt/*` to these paths and already registers `JwtServiceProvider`, so no additional dependency or provider registration is required.

## 2. Start in compatibility mode

```dotenv
JWT_PROFILE=v1
JWT_SECRET=<existing-secret>
JWT_SIGN_ALGORITHMS=HS256
JWT_VERIFY_ALGORITHMS=HS256
```

Run existing tests and `jwt:doctor`.

## 3. Move to strict mode

```dotenv
JWT_PROFILE=strict
```

Resolve diagnostics related to weak keys, missing algorithm lists, noncanonical tokens, issuer/audience, cookie CSRF, and token lifetime.

## 4. Enable production mode

```dotenv
JWT_PROFILE=production
JWT_FAIL_FAST=true
JWT_WARMUP=true
```

Production mode is intended to be used with explicit issuer, audience, algorithms, bounded lifetimes, and shared revocation when revocation is required.

## 5. Introduce KeyRing rotation

Bind `jwt.keys` or configure `JWT_KEYS_JSON` for non-secret metadata. Keep private material in a secret-provider binding. Ensure every signing key has a stable `kid` and algorithm binding.

## 6. Configure remote JWKS safely

Use HTTPS, an allowlisted host, bounded refreshes, and startup warmup. Do not enable private-network JWKS access unless the deployment explicitly requires and protects it.

## 7. Migrate middleware semantics

In `v1`, optional authentication can ignore an invalid token. In production, a missing token remains anonymous, but a presented invalid token is rejected. Applications relying on the old behavior can temporarily set `invalidCredentials: 'ignore'` while migrating.

## 8. Choose token-purpose policies

Use `access`, `refresh`, `id-token`, `service`, `client-assertion`, `email-verification`, or `password-reset` instead of accepting every JWT with one general verifier.

## 9. Validate

```bash
npm run validate
node bin/rawnode-jwt.js doctor
```
