# Architecture

## System map

```text
Application
  │
  ├── Compatibility profile: v1 | strict | production
  ├── Application provider profile: minimal | http | api | realtime | testing | full
  ├── Facade application context
  │
  ▼
ServiceProviderManager
  ├── Provider registry and stable IDs
  ├── Dependency graph and deterministic ordering
  ├── Discovery and production manifests
  └── Deferred-provider state machines
  │
  ▼
Bootstrapper
  ├── Transactional registration
  ├── init phase
  ├── boot phase
  ├── readiness transition
  ├── rollback
  └── reverse teardown
  │
  ▼
ServiceContainer public facade
  ├── Binding registry
  ├── Alias canonicalizer
  ├── Synchronous resolver
  ├── Asynchronous graph resolver
  ├── Contextual binding engine
  ├── Scope manager
  ├── Disposal registry
  ├── Plugin lifecycle
  ├── Inspector and manifests
  └── Metrics and readiness
  │
  ▼
Controllers · Middleware · Listeners · Commands · Jobs · Protocol handlers
  │
  ▼
RawMongo · Redis · Cache · Auth · Mail · Views · HTTP · WS · TCP · UDP
```

## Compatibility boundary

The files that applications already import remain stable public facades:

```text
src/foundation/Application.js
src/foundation/Bootstrapper.js
src/foundation/Config.js
src/foundation/Container.js
src/foundation/ServiceContainer.js
src/foundation/ServiceProviderManager.js
src/foundation/index.js
src/support/Facade.js
```

The new subdirectories isolate responsibilities without forcing existing imports to change.

## Synchronous resolution

The synchronous resolver remains the warmed request-path default. With metrics disabled and no active asynchronous graph, `resolve()` uses the dedicated fast path:

```text
requested key
  → contextual/alias lookup
  → deferred reservation check only when reservations exist
  → circular guard
  → hooks only when enabled
  → interceptors only when registered
  → direct scope/cache lookup
  → optimized 0–4 dependency construction
  → cached finalization metadata
  → result
```

The resolver avoids forcing promises, tracing objects, or generic event dispatch into every resolution.

## Asynchronous resolution

The asynchronous resolver has an isolated graph context in `AsyncLocalStorage`:

```text
root service
  → async provider readiness
  → awaited dependency descriptors
  → awaited class/factory creation
  → awaited property/method injection
  → awaited decorators
  → finalized singleton/scope cache
```

Every graph context carries:

- Dependency path
- Circular-detection set
- Root key
- `AbortSignal`
- Deadline
- Optional metadata

Concurrent singleton creation uses one in-flight promise. Rejection clears the promise and non-value instance state so explicit retry remains possible.

## Binding records

Every public binding API normalizes into one internal record. Records track:

- Service key
- Kind: class, factory, or value
- Scope
- Declared dependencies
- Asynchronous creation flag
- Owner provider/plugin
- Tags, decorators, and interceptors
- Raw/finalized instance state
- In-flight creation
- Disposal policy

This keeps fluent and classic APIs on one resolver.

## Provider graph

Providers may declare:

```js
static id = 'rawnode.cache';
static dependsOn = ['rawnode.config'];
static optionalDependsOn = ['rawnode.redis'];
static before = ['rawnode.http'];
static after = ['rawnode.logger'];
static priority = 20;
```

Ordering is:

1. Validate hard dependencies.
2. Add before/after edges.
3. Topologically sort.
4. Use priority as a tie-breaker.
5. Use original registration order as the final tie-breaker.

## Lifecycle transaction

```text
created
  → registering
  → initializing
  → booting
  → ready
  → stopping
  → stopped
```

A boot failure enters rollback:

```text
failure
  → restore provider-owned bindings, aliases, tags, decorators, and interceptors
  → tear down providers that started
  → retain original cause and rollback errors
```

Application and bootstrap operations are single-flight and idempotent.

## Deferred providers

```text
dormant
  → loading
  → bindings-registered
  → initializing
  → booting
  → ready
```

A provider has one shared state record even when it supplies multiple services. Sync resolution may use registered bindings under the compatibility contract; async resolution waits for readiness. Failure remains visible until an explicit retry/cleanup policy is invoked.

Production freeze reserves declared deferred keys so only the owning provider can fill those slots after compilation.

## Scope hierarchy

```text
application
└── tenant
    └── request | connection | command | job
        └── message | transaction | operation
```

Each active scope is a `Map` with hidden metadata:

- Stable scope ID
- Scope name
- Parent
- Creation/close timestamps
- State
- Metadata
- Reverse-order disposer stack

The active scope set supports graceful shutdown and leak diagnostics.

## Disposal

Disposal is deterministic and reverse ordered. A binding can use:

- Explicit disposer callback
- Explicit method name
- `Symbol.asyncDispose`
- `Symbol.dispose`
- `dispose()`
- `close()`
- `destroy()`

Automatic method discovery is profile/binding controlled to avoid surprising legacy services.

## Structural fingerprints

Container manifests include runtime fields for inspection, but the SHA-256 fingerprint is calculated only from the structural contract:

- Profile
- Binding kinds, scopes, owners, async flags, and dependencies
- Aliases
- Tags
- Dependency graph

Resolution, cache state, deferred progress, registry counters, and compile/freeze state do not change the deployable graph fingerprint.

## Facade isolation

Facade resolution order is:

1. Current `AsyncLocalStorage` application context
2. Existing static application root

This preserves V1 behavior while enabling parallel tests and multiple applications in one process.
