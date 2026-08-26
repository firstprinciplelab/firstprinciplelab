# RawNode JWT API Reference

This reference summarizes the additive enterprise API. Existing direct signatures remain supported.

## Direct JWS API

### `sign(payload, key, options?)`

Returns a compact JWS string. Important options include `alg`/`algorithm`, `algorithms`, `expiresIn`, `notBefore`, `issuer`, `audience`, `subject`, `jwtid`, `keyid`, `header`, `mutatePayload`, `noTimestamp`, `nonBlocking`, `externalSigner`, `compatibilityProfile`, and `policy`.

### `verify(token, keyOrResolver, options?)`

Verifies signature, claims, policy, confirmation binding, and revocation. Returns the payload by default. `complete: true` preserves the established `{ header, payload }` shape; `returnMetadata: true` returns the richer verified-token metadata object.

### `verifySafe(token, keyOrResolver, options?)`

Returns `{ ok: true, value }` or `{ ok: false, error }` without throwing.

### `decode(token, options?)` / `decodeUnverified(token, options?)`

Parses without verifying. Use only for diagnostics or routing among preconfigured key stores. `complete: true` returns header, payload, and signature bytes.

### `inspect(token, options?)`

Returns explicitly untrusted diagnostic information suitable for CLI output and debugging.

### `createSigner(key, defaults?)`

Returns a callable compiled signer. `.token()` creates a fluent builder.

### `createVerifier(keyOrResolver, defaults?)`

Returns a callable compiled verifier. `.safe()` returns a discriminated result and `.builder()` creates a fluent verifier.

## Runtime

### `createJwtRuntime(options?)`

Creates an isolated `JwtRuntime`.

Core methods:

```text
sign(payload, keyOrOptions?, options?)
verify(token, keyOrOptions?, options?)
verifySafe(token, keyOrOptions?, options?)
createSigner(key?, defaults?)
createVerifier(key?, defaults?)
token(payload?, options?)
verifier(token, options?)
profile(name, options?)
authenticate(options?)
runWithContext(context, callback, ...args)
context()
warmup(options?)
health()
snapshot()
close()
```

The runtime accepts `compatibility`, `signKey`, `verifyKey`, `keyRing`, `sign`, `verify`, `policies`, `revocation`, `metrics`, `audit`, `events`, and `logger` options.

## Fluent token builder

```js
await runtime.token({ role: 'admin' })
  .issuer('https://identity.example.test')
  .subject('user-1')
  .audience('rawnode-api')
  .expiresIn('15m')
  .notBefore('2s')
  .id()
  .type('at+jwt')
  .algorithm('RS256')
  .claim('scope', ['orders:read'])
  .claims({ tenant_id: 'acme' })
  .using(key)
  .sign();
```

## Fluent verifier

```js
await runtime.verifier(token)
  .as('access')
  .fromIssuer('https://identity.example.test')
  .forAudience('rawnode-api')
  .require('sub', 'scope')
  .clockTolerance(5)
  .using(publicKey)
  .complete()
  .verify();
```

`.safe()` returns the discriminated result form.

## Key APIs

### `classifyKey(key, options?)`

Returns normalized family, role, material format, curve, strength, and JWK policy information.

### `assertKeyCompatible(key, algorithm, operation, options?)`

Enforces algorithm family, role, curve, JWK `alg`/`use`/`key_ops`, HMAC strength, and RSA modulus policy.

### `KeyRing`

Important operations include key addition, primary selection, signing/verification resolution, rotation, retirement, compromise, warmup, snapshot, and public JWKS publication.

### `jwkThumbprint(jwk)` / `exportPublicJwk(key)` / `jwksEtag(jwks)`

Provide stable public key identities and cache validators.

## Remote and tenant key stores

### `createJWKSKeyStore(options)`

Returns a `JwksKeyStore` implementing async key resolution, warmup, refresh, snapshot, health, background refresh, and close.

### `createJWKSKeyResolver(options)`

Returns a resolver function backed by a JWKS store.

### `createMultiTenantKeyStore(options)`

Returns a tenant allow-list key store. It supports a fixed tenant map plus optional request-context resolution.

## Revocation

### Compatibility helpers

`revoke(tokenOrJti, cache, options?)` and `isRevoked(tokenOrJti, cache, options?)` preserve the existing blacklist API. Set `namespace: true` for enterprise namespacing.

### `RevocationManager`

Supports token, fingerprint, subject, session, tenant, signing-key, and refresh-token operations. `check()` is used by verification. Remote cache failures follow explicit fail-open/fail-closed policy.

## Middleware

### `authenticate(options)`

Creates Connect/RawNode-compatible async middleware. Key options:

```text
secret | runtime | verifier | keyResolver
credentialsRequired
invalidCredentials: reject | ignore
userProperty / authProperty
headerName / cookieName
credentialConflict: reject | header | cookie
maxHeaderBytes / maxTokenBytes
csrfRequired / csrf
verifyOptions (object or async function)
onError
exposeErrors
attachToken
```

### `extractJwtCredential(req, options?)`

Performs bounded header/cookie extraction and conflict detection without verification.

## Policies

### `TokenPolicy` / `createTokenPolicy()`

Create immutable purpose rules.

### `TokenPolicyRegistry`

Registers and resolves named token purposes.

Built-in names include `general`, `access`, `service`, `id-token`, `refresh`, `email-verification`, `password-reset`, and OAuth client-assertion profiles.

## JWE

### `encrypt(payload, key, options?)`

Creates compact JWE using `dir`, `RSA-OAEP-256`, or `ECDH-ES` with `A256GCM`.

### `decryptJwe(token, key, options?)`

Authenticates and decrypts bounded compact JWE input.

### `signThenEncrypt(payload, signingKey, encryptionKey, options?)`

Produces a nested signed-then-encrypted token.

### `decryptThenVerify(token, decryptionKey, verificationKey, options?)`

Authenticates the JWE, then verifies its nested JWS.

## DPoP and confirmation

- `createDPoPProof(request, privateKey, options?)`
- `verifyDPoPProof(proof, request, options?)`
- `confirmationClaim(keyOrCertificate, options?)`
- `assertConfirmationBinding(payload, expected, options?)`
- `certificateThumbprint(certificate)`
- `accessTokenHash(token)`

DPoP supports proof age, nonce, method, URI, access-token hash, replay cache, and `cnf.jkt` binding.

## Observability and diagnostics

- `JwtMetrics`: counters, histograms, snapshots, Prometheus output
- `JwtAudit`: bounded redacted event history and integrations
- `JwtContext`: AsyncLocalStorage correlation
- `JwtDoctor` / `diagnoseJwt`: security posture analysis

## Algorithm registry

- `ALGORITHMS`
- `listAlgorithms()`
- `registerAlgorithm(name, implementation, metadata)`
- `unregisterAlgorithm(name)`

Registration is additive. Production callers should still explicitly allow-list algorithms per token purpose and key.

## Error model

All JWT errors extend `JWTError` and expose stable `name`, `code`, `status`, `category`, `retryable`, `expose`, `publicMessage`, optional `operation`, and redacted `details`. Existing error class names remain exported from `errors` and as named exports through the facade.
