# Verification

## Current result

The release candidate passed:

```text
JavaScript syntax files checked: 23
Strict TypeScript declaration check: passed
Automated tests: 44 passed, 0 failed
```

The machine-readable report is in `reports/verification.json`.

## Test categories

### V1 contract

- Complete original method surface
- Original named exports remain present
- Singleton, transient, and request scopes
- Contextual bindings
- Tags
- Interceptors and decorators
- Injection
- Circular dependency chains
- Legacy `Container` inference and scoped behavior

### Async graph

- Awaited constructor dependency graph
- Async-only sync-resolution rejection
- Async singleton single-flight
- Retry after rejected creation
- Async injection and decorators
- Abort and deadline behavior

### Lifecycle

- Application boot single-flight
- Idempotent shutdown
- Signal handler deduplication/removal
- Provider graph ordering
- Transaction rollback
- Reverse teardown
- Deferred readiness and first-load contention
- Sticky deferred failure and explicit retry
- Production-frozen deferred slots
- Provider dependency cycle/missing dependency errors

### Scope and disposal

- Nested scope isolation and parent restoration
- Reverse disposal
- Active-scope observation and drain
- Transient disposal ownership
- Tenant, connection, message, and job contexts

### Production diagnostics

- Alias and captive-scope validation
- Compile/freeze mutation rejection
- `why()` and graph diagnostics
- Structural manifest determinism
- Runtime-state-independent fingerprint
- DOT graph output
- Bounded metrics histograms
- Prometheus output
- Provider manifest atomicity and integrity rejection

### Extension behavior

- Child container overrides
- `call()` and `callAsync()` injection
- Managed plugin lifecycle
- Registration ownership
- Production hook isolation
- Facade context isolation
- Dynamic injection/decorator cache invalidation

## Reproduce

```bash
npm run verify
```

Equivalent commands:

```bash
node tools/check-source.js
tsc -p tsconfig.types.json
node --test tests/*.test.js
```

## Target-repository verification

The bundle verifies the foundation in a controlled integration fixture. It does not substitute for running the complete RawNode repository and application suites after installation.

Release gates for the target repository should include:

- Existing unit and integration suites
- HTTP request scope smoke test
- WebSocket/TCP/UDP connection lifecycle tests
- Database/Redis/cache provider startup and shutdown
- Config boot/reload
- Console command discovery
- Facade use under parallel tests
- Graceful `SIGTERM` with active requests/jobs
- Strict-profile validation
- Production compile/freeze
- No active handles after shutdown
