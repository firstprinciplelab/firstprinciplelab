# RawNode Helper Fabric Architecture

## Layers

```text
Named ESM imports / app.helper() / View / browser subset
                         │
                  HelperRuntime
                         │
        compiled slots + exact async contracts
                         │
   registry ─ policy ─ context adapter ─ observability
                         │
             Foundation invocation context
                         │
 HTTP request | WS/TCP connection/message | UDP | CLI | Job | Tenant
                         │
 Auth · Access · Cache · Routes · Session · RawMongo · Redis · View
```

## Pure and contextual paths

Pure helpers are direct ESM functions. Calling `blank()`, `dataGet()`, `slug()`, `str()`, or `seq()` does not touch the container, context storage, registry, or metrics.

Contextual helpers are compiled definitions. The runtime resolves a compact compiled entry, derives the current `HelperContext`, verifies required capabilities, applies a bounded cache policy, enforces the declared sync/async contract, and records bounded telemetry.

## Canonical context

The package does not instantiate `AsyncLocalStorage`. `HelperContextAdapter` reads the Foundation storage published under:

```js
Symbol.for('rawnode.foundation.invocation.storage')
```

It also consumes active container scopes for request, connection, message, job, tenant, principal, locale, cancellation, deadline, and correlation metadata. Explicit contexts can be bound for tests and non-standard execution.

An invocation record owned by one application cannot be consumed by another Helper Runtime. Enterprise and stricter profiles reject unowned invocation state; `compat` can accept it during migration.

## Definition contract

Every helper is immutable and declares:

- stable name, aliases, owner, and version
- kind and scope
- server/View/browser/worker/console targets
- exact async contract
- context and capability requirements
- side effects
- dependency graph
- sensitivity, idempotency, retry safety, hot-path status
- bounded cache policy and optional deterministic cache key
- deprecation and arbitrary frozen metadata

Kinds:

```text
pure · contextual · service · operation · fluent
```

Scopes:

```text
global · application · tenant · invocation · request · connection · message · job
```

## Compilation

Compilation performs:

1. deterministic sorting and dependency ordering
2. missing dependency and cycle validation
3. metadata byte-budget validation
4. canonical alias admission and collision resolution
5. compact slot/table creation
6. immutable compiled-table creation
7. registry freeze in production profiles
8. deterministic helper-manifest generation

Canonical names cannot be shadowed by aliases. Only aliases actually admitted by the registry enter compiled tables, View exposure, or browser manifests.

## Cache policy

Supported policies are:

```text
none · application · invocation · tenant · request · connection · message · job
```

Application and scoped caches deduplicate both values and in-flight Promises. Rejected Promises are evicted. Scope caches are bounded and use stable identifiers when available, then object identities as a fallback.

An argumented helper bypasses caching unless the definition provides a deterministic `cacheKey`. Cache invalidation can target a helper, a policy, or an identity.

## Runtime location

The runtime registry tracks applications through a `WeakMap`. Lookup order is:

1. explicit runtime
2. runtime attached to the current invocation
3. runtime bound to the current or explicitly supplied application
4. exactly one active runtime
5. exactly one available runtime when its profile permits fallback
6. fail with an ambiguity or unavailability error

Closed runtimes are removed and can never be returned through stale application mappings. Supplying an explicit application never falls back to another application's runtime.

## Module ownership

The Helper Fabric owns ergonomics, metadata, compilation, context access, exposure, manifests, and observability. Domain modules remain authoritative:

```text
rawnode-auth     → authentication and principals
rawnode-access   → authorization decisions
rawnode-cache    → repositories, tags, locks, stampede control
rawnode-routes   → named routes and signing
rawnode-session  → session, flash, CSRF
rawmongo         → database and model operations
rawnode-events   → dispatch, queues, workflows
rawnode-view     → rendering and trusted HTML
```

Contributors bridge those services into helper definitions without importing domain modules into `rawnode-helpers`.

## Bridges

- **ViewHelperBridge** installs only approved helpers, preserves existing helpers, and restores exact descriptors.
- **UniversalHelperBridge** emits only reviewed pure browser/worker definitions and admitted aliases.
- **GlobalHelperBridge** is disabled by default, requires explicit names, and restores exact prior globals.
- **ModuleHelperBridge** provides a stable contributor contract for RawNode modules.

## Lifecycle

```text
register → discover contributors → compile/freeze → bridge/verify → ready
                                                           │
                                                      teardown
                                                           │
                      restore View/globals/readiness/runtime locator → closed
```

Provider registration is side-effect free with respect to listeners, workers, transport startup, and background loops.
