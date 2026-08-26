# RawNode SessionServiceProvider Enterprise Upgrade

## Purpose

This upgrade makes `SessionServiceProvider` the composition root for the entire
RawNode Session v3 runtime while preserving every existing framework import,
binding, middleware alias, callable health contract, direct session access
pattern, and console integration.

The canonical implementation now lives at:

```text
src/session/integrations/SessionServiceProvider.js
```

The Foundation path is intentionally a thin re-export:

```text
src/foundation/providers/SessionServiceProvider.js
```

This removes the previous split-brain architecture in which the Foundation
provider independently parsed environment variables and activated only a subset
of the session platform.

## Main architectural upgrades

### One configuration authority

`SessionConfiguration` is the only runtime policy normalizer. The provider no
longer deep-merges a module-evaluated `compat` snapshot over a selected
`production` or `strict` profile. This prevents compatibility values—especially
`token.writeVersion=2`—from weakening stronger profiles.

`config/session.js` remains the environment-facing adapter and now supports:

- key rotation through `SESSION_KEY_PRIMARY` and `SESSION_KEYS`;
- legacy `SESSION_DOMAIN`, `SESSION_SECURE`, and `SESSION_TTL_SECONDS` aliases;
- provider boot/shutdown policy;
- Mongo/Redis registry and revocation selection;
- dedicated Redis publisher/subscriber/stream bindings;
- health, diagnostics, ownership, and deployment requirements;
- the canonical RawNode Cache binding `cache.store.sessions`.

### Complete service graph

The provider binds the configuration, named-store manager, active store,
serializer, metrics, flight recorder, registry, revocation service, invalidation
bus, manager, request facade, middleware, CSRF, health, diagnostics, Prometheus
formatter, capabilities, secret diagnostics, and all seven commands.

Legacy aliases remain present, including:

```text
session
sessions
session.store
session.middleware
middleware.session
session.csrf
csrf.middleware
middleware.csrf
session.health
session.doctor
```

### Production preflight

Before publishing a production runtime, the provider can fail fast on:

- missing, weak, or placeholder session keys;
- explicitly insecure production cookies;
- token envelope versions below v3;
- a non-durable store when durable storage is required;
- local-only registries or revocation stores when distributed topology is required;
- required invalidation being disabled;
- unauthenticated invalidation policy;
- conflict modes that require unsupported atomic CAS;
- binding collisions under strict policy.

Diagnostics redact keys and session identifiers.

### Store and infrastructure integration

The provider resolves existing RawNode services instead of creating parallel
infrastructure:

- Native store: `cache.store.sessions`, then CacheManager fallbacks;
- Mongo: `database`, `mongo.db`, RawMongo manager/client fallbacks;
- Redis store: `redis`, `redis.client`, or named session bindings;
- invalidation publisher: `redis.publisher`;
- invalidation subscriber: `redis.subscriber`;
- durable stream: a dedicated binding or duplicated client.

Injected clients remain application-owned. Session wrappers are drained and
closed without shutting down shared Cache, Redis, or RawMongo services.

### Lifecycle

Registration, boot, and teardown are idempotent and promise-coalesced.

Boot performs:

1. immutable configuration normalization;
2. secret and topology preflight;
3. store/registry/revocation/invalidation construction;
4. invalidation start;
5. manager startup and optional doctor/health gates;
6. View and Console synchronization;
7. redacted boot report publication.

Teardown performs bounded drain and reverse-order closure, restores application
helpers installed by the provider, and returns a structured teardown report.

### Health and observability

The legacy callable `await app.resolve('session.health')()` contract remains
valid. New services expose richer integration:

```text
session.health.service
session.health.check
session.readiness
session.liveness
session.diagnostics
session.stats
session.prometheus
session.capabilities
session.secretDiagnostics
```

### Application helpers

The provider installs and later restores:

```js
app.session();
app.sessions();
app.sessionStore('default');
app.sessionExtend('driver', factory);
app.sessionHealth();
app.sessionHealthService();
app.sessionReadiness();
app.sessionLiveness();
app.sessionDiagnostics();
app.sessionStats();
app.sessionPrometheus();
app.sessionCapabilities();
app.csrf();
```

### View and console integration

View receives `csrfField`, `csrfHeader`, and `csrfMeta` helpers and the
`@csrf`, `@csrfMeta`, and `@method` directives without duplicate registration.

The Console registry receives:

```text
session:doctor
session:stats
session:store:probe
session:prune
session:revoke
session:keys:check
session:benchmark
```

## Current Mama Africa VIP environment findings

The supplied environment currently enables RawMongo and disables Cache Redis.
The best immediate enterprise topology is therefore:

```text
Mongo session store
Mongo session registry
Mongo user/tenant revocation epochs
Redis invalidation disabled for the single local process
```

The current `SESSION_SECRET` is a recognizable development placeholder and
would override the stronger application key. Remove it or replace it with a
new independent key before enabling production/strict fail-fast policy.

The legacy `SESSION_DOMAIN`, `SESSION_SECURE`, and lowercase `SESSION_SAME_SITE`
inputs remain accepted, but the replacement examples use the canonical names:

```text
SESSION_COOKIE_DOMAIN
SESSION_COOKIE_SECURE
SESSION_SAME_SITE=Lax
```

Use `docs/examples/session.development.mongo.env` for the present local setup.
Use `docs/examples/session.production.mongo.env` for a production deployment
without Redis, or `docs/examples/session.production.redis.env` when Redis is
available for the lowest-latency distributed topology.

## Database migrations

Apply all Session v3 migrations before enabling Mongo registry/revocation:

```text
20260626000000_create_sessions_collection.js
20260727000000_upgrade_sessions_enterprise.js
20260727000100_create_session_registry_collection.js
20260727000200_create_session_revocation_epochs_collection.js
```

They are additive and retain legacy metadata indexes during migration.

## Deployment sequence

1. Copy the overlay while keeping `SESSION_PROFILE=compat`.
2. Run source, compatibility, and provider tests.
3. Apply Session migrations.
4. Remove the placeholder `SESSION_SECRET` and install a generated key ring.
5. Switch local/staging to `SESSION_PROFILE=enterprise` and Mongo topology.
6. Run `session:keys:check`, `session:store:probe`, and `session:doctor`.
7. Observe zero-write unchanged requests, conflict counters, queue pressure,
   registry health, and revocation health.
8. Switch production to `SESSION_PROFILE=production` with secure cookies and
   strict deployment requirements.
9. Add Redis durable invalidation only after publisher/subscriber/stream probes
   pass against the live deployment.

## Validation coverage

The provider-specific suite covers:

- canonical and legacy bindings;
- disabled-CSRF no-op behavior;
- compat `flushConfig()` behavior;
- legacy `SessionStoreManager(provider)` construction;
- production placeholder-secret rejection;
- authenticated Redis invalidation and client ownership;
- durable Mongo store/registry/revocation topology.

The complete package suite also validates token/cookie security, session
lifecycle, atomic Redis/Mongo semantics, distributed revocation, declarations,
package exports, V1 compatibility, zero runtime dependencies, and clean package
installation.
