# RawNode SessionServiceProvider Enterprise v3.1.0

## Result

The provider upgrade is complete against the current uploaded Session v3 source,
Foundation provider, session configuration, and Mama Africa VIP environment.

The implementation deliberately does not keep two large providers. The complete
composition root now lives at:

```text
src/session/integrations/SessionServiceProvider.js
```

The existing Foundation path remains stable as a compatibility re-export:

```text
src/foundation/providers/SessionServiceProvider.js
```

This is the only reliable way to prevent the standalone Session module and the
RawNode framework from drifting again.

## Changed runtime files

```text
config/session.js
src/foundation/providers/SessionServiceProvider.js
src/session/index.js
src/session/integrations/SessionServiceProvider.js
src/session/store-manager.js
```

The framework patch contains a large canonical-provider replacement plus a small
additive root-export correction across five runtime files. Most deletions remove the duplicated 1,200-line Foundation
implementation rather than removing behavior.

## Provider capabilities

The canonical provider now owns:

- immutable profile-aware configuration;
- key-ring and placeholder-secret preflight;
- named stores and custom store drivers;
- Native/Redis/RawMongo service resolution;
- explicit external-resource ownership;
- Redis/Mongo registry selection;
- Redis/Mongo user and tenant revocation epochs;
- authenticated Pub/Sub invalidation;
- optional Redis Stream replay and dead-lettering;
- SessionManager, serializer, metrics, flight recorder, and facade wiring;
- regular and read-only middleware;
- enabled or no-op CSRF middleware;
- View helpers/directives with duplicate protection;
- Console command tagging and registry synchronization;
- health, readiness, liveness, diagnostics, stats, Prometheus, and capabilities;
- idempotent registration, boot, shutdown, and teardown;
- bounded startup and shutdown deadlines;
- structured redacted boot and teardown reports;
- installation and restoration of application helper methods.

## Preserved compatibility

The upgrade preserves:

- `#providers/SessionServiceProvider.js`;
- root-level `SESSION_PROVIDER_BINDINGS` matching the provider subpath declarations;
- the default and named `SessionServiceProvider` exports;
- the `SessionStoreManager` export and `new SessionStoreManager(provider)` form;
- `session`, `sessions`, `session.store`, and middleware aliases;
- callable `await app.resolve('session.health')()` behavior;
- existing application helpers;
- existing View/CSRF integration;
- all seven Session commands;
- current Session v3 runtime behavior and V1 public contracts.

## Important correctness correction

The previous provider deep-merged a module-evaluated `compat` configuration over
runtime input. A partial `production` configuration could therefore retain
compatibility choices such as token envelope v2. The new provider passes the
selected input directly to `SessionConfiguration`, which owns all profile
presets and normalization. Production and strict profiles now reliably write
v3 tokens.

## Environment conclusion

The reviewed environment currently has RawMongo enabled and required, while
Cache Redis is disabled. The immediate production-shaped local topology is:

```text
RawMongo session store
RawMongo session registry
RawMongo user/tenant revocation epochs
Redis invalidation disabled for the current single-process development runtime
```

The supplied session secret is a recognizable development placeholder and would
override the stronger application key. It must be removed or rotated before
production. Real-looking secrets from the supplied environment are not repeated
in any generated artifact.

## Validation

```text
Provider contract tests:                 7 / 7 passed
Complete Session behavior tests:        61 / 61 passed
Release validation gates:                8 / 8 passed
JavaScript modules/imports checked:      84
V1 exports preserved:                    41
V1 classes preserved:                    13
Package entrypoints validated:            7
Strict declaration check:              passed
Installed package consumer:            passed
Zero runtime dependencies:             passed
Unchanged-session zero-write invariant: passed
Exact patch apply-and-compare:          passed (14 files)
RawNode ServiceContainer integration:   passed
```

The actual current Foundation `ServiceContainer` was used to verify canonical
aliases, `SessionManager` construction, callable health, seven command tags,
application helpers, and idempotent lifecycle.

Redis and RawMongo operational semantics remain covered by deterministic
API-compatible adapters. This validation did not connect to a live Redis server
or live RawMongo deployment; `session:store:probe` and `session:doctor` remain
required deployment gates.

## Environment profiles included

```text
docs/session/examples/session.development.mongo.env
docs/session/examples/session.production.mongo.env
docs/session/examples/session.production.redis.env
```

The development Mongo profile matches the services currently enabled in the
supplied Mama Africa VIP environment.
