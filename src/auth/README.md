# RawNode Identity Platform

RawNode Identity Platform is the enterprise evolution of `rawnode-auth`: a zero-dependency, ESM-native identity runtime built from primitive Node.js and the existing RawNode ecosystem.

It preserves the current authentication contract while adding immutable principals, structured authentication results, protocol-neutral identity contexts, atomic credential state, assurance levels, device/session management, token families, passkeys, federation, impersonation, security integration, observability, operational commands, and Identity Studio.

## Compatibility contract

The upgrade is intentionally additive:

- `AuthManager` remains the primary public manager.
- `AuthRequestContext` remains the HTTP request-scoped owner.
- Existing guards, providers, middleware names, facades, exceptions, token APIs, request helpers, and test helpers remain available.
- Legacy `user | null` and boolean-returning methods continue to work.
- New code can opt into `AuthPrincipal`, `AuthenticationResult`, assurance, fluent builders, and the Identity Platform control plane.
- Existing token and remember-token records remain readable while new fields are written additively.

## Architecture at a glance

```text
HTTP · WebSocket · TCP · UDP · Live · SDSPA · Console · Jobs
                              │
                              ▼
                    AuthExecutionContext
                              │
                    CredentialBroker
          session · bearer · cookie · explicit · transport
                              │
                    AuthenticationPipeline
      throttle → retrieve → verify → eligibility → risk → assurance
                              │
               AuthPrincipal + AuthenticationResult
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
 AuthRequestContext      Gate / Access       Sessions / Devices
 legacy compatibility    authorization       Tokens / MFA / Keys
        └─────────────────────┼─────────────────────┘
                              ▼
              Audit · Metrics · Trace · Health
```

## Quick start

```js
import { AuthManager } from 'rawnode-auth';

const auth = new AuthManager(config, {
  hash: app.resolve('hash'),
  jwt: app.resolve('jwt.runtime'),
  session: app.resolve('session'),
  access: app.resolve('access'),
  security: app.resolve('security'),
  events: app.resolve('events'),
  logger: app.resolve('logger'),
  db: app.resolve('db'),
  redis: app.resolve('redis'),
});
```

The legacy API remains unchanged:

```js
const user = await auth.attempt(
  { req, res, session: req.session },
  { email, password },
  { guard: 'web', remember: true },
);

if (await auth.check({ req })) {
  const currentUser = await auth.user({ req });
}
```

The new structured API is additive:

```js
const result = await auth.authenticateCredentials(
  { req, res, session: req.session, tenantId: req.tenantId },
  { email, password },
  { guard: 'web', remember: true },
);

if (result.authenticated) {
  console.log(result.principal.subjectId);
  console.log(result.principal.assurance);
}
```

## Fluent API

```js
const user = await auth
  .attempting({ email, password })
  .via('web')
  .remember()
  .in({ req, res, session: req.session })
  .orThrow()
  .user();

const token = await auth
  .tokensFor(user)
  .named('deployment-agent')
  .type('api')
  .abilities('deploy.read', 'deploy.run')
  .tenant(req.tenantId)
  .device(req.deviceId)
  .expiresIn('30d')
  .uses(10_000)
  .create();

await auth
  .sessionsFor(user)
  .exceptCurrent({ req, session: req.session })
  .because('password_changed')
  .revoke();
```

## Identity services

```js
const identity = auth.identity();

identity.configuration;
identity.credentials;
identity.pipeline;
identity.assurance;
identity.keys;
identity.atomic;
identity.sessions;
identity.devices;
identity.passwords;
identity.emailVerification;
identity.mfaFactors;
identity.trustedDevices;
identity.passkeys;
identity.challenges;
identity.federation;
identity.impersonation;
identity.security;
identity.tracer;
identity.flightRecorder;
identity.health;
```

## Profiles

- `compat`: legacy-permissive behavior and compatibility-first defaults.
- `enterprise`: strict request isolation, bounded state, diagnostics, atomic local behavior, and production-oriented observability.
- `production`: fail-closed credential arbitration, stronger key/storage requirements, immutable configuration, and security posture checks.
- `strict`: distributed atomicity, explicit configuration, trusted tenancy, durable audit, and no unsafe compatibility fallbacks.
- `test`: deterministic in-memory services with the same public contracts.

## Middleware

Existing middleware remains available:

```text
auth · auth:optional · guest · can · abilities · mfa
```

Additive middleware includes:

```text
auth:any · auth:all · assurance · verified · password.confirm
account.active · token.type · tenant · risk
```

## Operations

```bash
node raw auth:doctor
node raw auth:config:lint
node raw auth:config:show
node raw auth:keys:list
node raw auth:keys:rotate password-pepper
node raw auth:sessions:list <user>
node raw auth:sessions:revoke <session>
node raw auth:tokens:list <user>
node raw auth:tokens:revoke <token>
node raw auth:mfa:status <user>
node raw auth:policy:explain users.update
node raw auth:audit:verify
node raw auth:benchmark
node raw auth:studio
```

## Validation

```bash
npm test
npm run check
npm run bench -- --iterations 100000
```

The check suite validates source syntax, package exports, the frozen compatibility manifest, the zero-dependency contract, strict TypeScript declarations, and an installed package consumer.

See [ARCHITECTURE.md](./ARCHITECTURE.md), [MIGRATION.md](./MIGRATION.md), and [VALIDATION.md](./VALIDATION.md) for the full system design and rollout process.
