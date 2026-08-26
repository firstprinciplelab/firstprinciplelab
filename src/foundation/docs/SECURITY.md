# Security and Production Hardening

## Scope isolation

Strict and production profiles reject scoped service resolution when the required scope is inactive. This prevents accidental process-global fallback state for request, tenant, connection, message, and job services.

## Captive dependencies

Compilation detects long-lived services that capture shorter-lived dependencies, such as a singleton directly depending on a request-scoped service. Resolve these with a lazy/factory descriptor or redesign the lifetime.

## Mutation control

Production compilation freezes the normal registry. Late arbitrary binding, alias, tag, decorator, or interceptor mutation throws `FrozenContainerError`.

Declared deferred providers receive narrowly scoped mutation ownership for only their reserved services.

## Async cancellation

`makeAsync()` supports:

- `AbortSignal`
- Relative timeout
- Absolute deadline

Cancellation propagates through the graph context without mutating unrelated already-created singleton services.

## Failure containment

- Provider registration is transactional.
- Boot rollback removes provider-owned changes.
- Deferred provider failures retain their original cause.
- Production observability hooks are isolated from service resolution.
- Teardown aggregates failures and continues cleanup.

## Resource cleanup

Scoped and singleton disposers run in reverse creation order. Async disposal is awaited during async shutdown. Explicit binding-level disposal is preferred for sensitive resources.

## Manifest integrity

Provider manifests are written atomically and include a SHA-256 fingerprint. Loading rejects mismatched content before importing provider modules.

Container fingerprints describe the structural graph and can be compared across replicas.

## Error hygiene

Structured foundation errors expose codes, service keys, phases, and causal errors. Production logging should redact secrets from provider metadata and application-specific dependency keys where necessary.

## Listener and metrics bounds

V1 keeps unlimited listener behavior for compatibility. Strict and production profiles use a bounded default listener limit unless configured.

Container metrics bound service cardinality and aggregate excess service keys into an overflow record.

## Recommended production settings

```bash
APP_ENV=production
NODE_ENV=production
RAWNODE_CONTAINER_PROFILE=production
RAWNODE_APP_PROFILE=api
```

Operational recommendations:

- Compile after provider registration.
- Treat readiness failure as removal from load balancing.
- Set shutdown and scope-drain deadlines.
- Keep provider manifests inside trusted deployment artifacts.
- Compare graph fingerprints during rollout.
- Enable strict profile in CI before production promotion.
- Use explicit disposer declarations for database, Redis, network, watcher, worker, and file resources.
