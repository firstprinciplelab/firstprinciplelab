# Changelog

## Enterprise Foundation Upgrade

### Added

- `v1`, `strict`, and `production` compatibility profiles
- Explicit class/factory/async-factory/value binding APIs
- Fluent binding builder
- Injection tokens and dependency descriptors
- True asynchronous dependency graph
- Abort, timeout, and deadline propagation
- Canonical alias chains and cycle detection
- Generalized nested scopes
- Tenant, connection, message, and job scope helpers
- Deterministic resource disposal
- Child containers
- Managed plugins
- Method invocation injection
- Transactional provider registration
- Provider dependency graph
- Provider lifecycle states and rollback
- Deferred-provider readiness state machine and retry
- Atomic provider manifests
- Container structural manifests and fingerprints
- Graphviz DOT output
- Bounded metrics and Prometheus formatter
- Readiness/liveness registry
- Foundation doctor/inspection commands
- Application provider profiles
- Graceful scope drain and signal handling
- `AsyncLocalStorage` facade application isolation
- First-party TypeScript declarations
- Dry-run/apply/restore installer

### Changed

- `Container.js` is implemented as a compatibility adapter over the advanced container while preserving legacy inference.
- `Application`, `Bootstrapper`, and `Config` use retryable single-flight lifecycle operations.
- Provider discovery is root-aware, deterministic, asynchronous, and manifest-capable.
- Injection metadata caching is constructor-aware, inheritance-aware, and version invalidated.
- Hot paths avoid deferred/interceptor/metrics work when those features are inactive.

### Compatibility

- V1 remains the default.
- Original public and underscored method surfaces remain available.
- New exports are additive.
- Strict and production behavior is opt-in.
