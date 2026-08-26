# RawNode Framework Integration

## Overlay layout

Copy the overlay files into the RawNode repository root. The paths intentionally match the existing framework layout:

```text
bin/rawnode-jwt.js
config/jwt.js
src/foundation/providers/JwtServiceProvider.js
src/jwt/**
types/**
```

The framework package already maps `#jwt` and `#jwt/*` to `src/jwt`, so no new npm dependency or package alias is required. The RawNode-integrated `src/jwt/index.js` imports the existing cache module and re-exports `RawNodeCache`; the standalone `src/jwt/public.js` remains framework-independent.

## Service provider

Register `JwtServiceProvider` in the existing provider list. The provider is additive and keeps these compatibility bindings:

```text
jwt
jwt.library
jwt.signer
```

It adds:

```text
jwt.config
jwt.runtime
jwt.verifier
jwt.middleware
jwt.keyring
jwt.revocation
jwt.metrics
jwt.audit
jwt.doctor
```

The provider also tags all JWT console commands with `console.command` so the existing RawNode command registry can discover them.

## Existing controller compatibility

Existing code using the compatibility service continues working:

```js
const jwt = req.app.resolve('jwt.signer');
const token = await jwt.sign({ sub: user.id });
const payload = await jwt.verify(token); // null on invalid input, as before
```

New code should use the throwing verifier or runtime:

```js
const verify = req.app.resolve('jwt.verifier');
const payload = await verify(token);

const runtime = req.app.resolve('jwt.runtime');
const result = await runtime.verifySafe(token);
```

## Middleware registration

Bind an alias through the existing HTTP kernel/router convention:

```js
const jwtMiddleware = app.resolve('jwt.middleware');
router.use('/api', jwtMiddleware({
  credentialsRequired: true,
  policy: 'access',
}));
```

Optional authentication in production should leave `invalidCredentials: 'reject'`. This permits anonymous requests only when no credential was presented.

## Key material bindings

Preferred binding order:

1. `jwt.keys` for a KeyRing descriptor or KeyRing instance
2. `jwt.signingKey` and `jwt.verificationKey`
3. `jwt.externalSigner` for a private-key boundary
4. `config.jwt.signingKey` and `config.jwt.verificationKey`
5. compatibility `config.jwt.secret`

Example provider binding:

```js
app.instance('jwt.keys', [
  {
    id: '2026-07-primary',
    material: privateKeyObject,
    algorithms: ['RS256'],
    purposes: ['access'],
    status: 'primary',
  },
]);
```

Private key files should be loaded by a boot-time secret provider using asynchronous file I/O, not synchronously in a request path.

## Remote JWKS

Set `JWT_JWKS_URI` and `JWT_JWKS_ALLOWED_HOSTS`. The provider replaces the verification key source with a hardened `JwksKeyStore`, registers it as a runtime resource, warms it during boot when configured, starts optional background refresh, and closes it during application teardown.

## Multi-tenancy

Bind `jwt.tenants` to a preconfigured allow-list and enable tenancy:

```js
app.instance('jwt.tenants', new Map([
  ['acme', acmeKeyStore],
  ['globex', globexKeyStore],
]));
```

Optionally bind `jwt.tenantResolver` to map trusted request context to a tenant identifier. Unverified JWT claims may route among configured tenants, but cannot create URLs or arbitrary key sources.

## Cache and Redis revocation

Enable `JWT_REVOCATION_ENABLED=true`. The provider resolves the configured RawNode cache binding and optionally the RawNode Redis binding. Revocation writes are awaited before success is returned. Redis publication can invalidate local caches across workers without changing the verification API.

## Events and logger

When `events` and `logger` bindings are present, the module emits redacted JWT lifecycle events and structured diagnostic messages. Integrations are optional and do not introduce imports from those modules into the standalone core.

## Lifecycle

The service provider implements `boot`, `tearDown`, `terminate`, and `shutdown`. Shutdown closes runtime resources, cancels JWKS requests/timers, clears bounded histories where appropriate, and prevents new operations on a closed runtime.

## Deployment sequence

1. Apply the overlay.
2. Keep `JWT_PROFILE=v1` for the first compatibility deployment.
3. Run `jwt:doctor` and the application contract suite.
4. Configure explicit algorithms, issuer, audience, and strong keys.
5. Move staging to `JWT_PROFILE=strict`.
6. Enable fail-closed revocation/JWKS posture as required.
7. Move production to `JWT_PROFILE=production` and enable warmup/fail-fast.
8. Rotate signing keys through KeyRing rather than replacing a single key in place.

See `UPGRADE.md` for behavior changes that intentionally reject unsafe inputs.
