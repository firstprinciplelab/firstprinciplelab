# RawNode Foundation Enterprise Upgrade

This bundle is a drop-in, zero-dependency upgrade for RawNode's IoC container, dependency-injection engine, provider manager, bootstrap lifecycle, application composition root, configuration compatibility layer, and facade context.

It preserves the current RawNode V1 behavior by default and adds opt-in `strict` and `production` profiles for enterprise semantics.

## Release status

- **44 automated tests passing**
- **All JavaScript source passes `node --check`**
- **Type declarations pass strict TypeScript checking**
- **No runtime npm dependencies added**
- **Original public and underscored V1 method surface contract-tested**
- **Installer is dry-run by default and creates restorable backups**

## Bundle layout

```text
rawnode-foundation-enterprise-upgrade/
├── overlay/                     # Production files copied into RawNode
├── src/                         # Full implementation used by verification
├── types/                       # First-party declarations
├── tests/                       # Contract, lifecycle, scope, async, and failure tests
├── contracts/                   # Locked V1 public-surface manifest
├── benchmarks/                  # Reproducible container microbenchmark
├── reports/                     # Machine-readable verification and benchmark reports
├── tools/install-upgrade.mjs    # Dry-run/apply/restore installer
├── docs/                        # Architecture, compatibility, operations, and security
└── patch/                       # Unified source patch against the supplied V1 files
```

Only `overlay/` is installed. Test fixtures are intentionally excluded.

## Install safely

Preview the exact file plan without changing anything:

```bash
node tools/install-upgrade.mjs --target /path/to/rawnode
```

Apply the upgrade:

```bash
node tools/install-upgrade.mjs --target /path/to/rawnode --apply
```

The installer creates:

```text
/path/to/rawnode/.rawnode-upgrade-backup/<timestamp>/
/path/to/rawnode/.rawnode-upgrade-reports/<timestamp>.json
```

Restore the previous files:

```bash
node tools/install-upgrade.mjs \
  --target /path/to/rawnode \
  --restore .rawnode-upgrade-backup/<timestamp> \
  --apply
```

See [Integration Guide](docs/INTEGRATION-GUIDE.md) for staged rollout and package-export details.

## Compatibility profiles

### `v1` — default

Preserves the current behavior:

- One-hop aliases
- Existing `resolveAsync()` behavior
- Request-scope fallback outside an active request
- Existing singleton decorator/finalization semantics
- Runtime mutations remain allowed
- Existing hook error propagation

No existing application must opt into stricter semantics to keep working.

### `strict`

Adds correctness-oriented behavior:

- Canonical multi-hop aliases with cycle detection
- True asynchronous dependency graphs
- Stable finalized singleton identity
- Strict inactive-scope errors
- Missing dependency and captive-scope validation
- Explicit deferred-provider retry policy
- Ambiguous synchronous/async usage errors
- Strict provider identity and duplicate detection

### `production`

Builds on `strict` and adds:

- Container metrics and bounded histograms
- Isolated observability-hook failures
- Compile and freeze support
- Reserved deferred-service slots after freeze
- Structural graph fingerprints
- Readiness/liveness reporting
- Graceful scope draining and deterministic disposal

Enable it without changing source:

```bash
RAWNODE_CONTAINER_PROFILE=production node server.js
```

Application provider profiles are separate:

```bash
RAWNODE_APP_PROFILE=api RAWNODE_CONTAINER_PROFILE=production node server.js
```

Available application profiles are `minimal`, `http`, `api`, `realtime`, `testing`, and `full`. `full` remains the default.

## Major capabilities

### Container and dependency injection

- Singleton, transient, request, tenant, connection, message, job, and custom scopes
- Explicit class, factory, async-factory, value, and constant bindings
- Fluent binding builder
- Constructor auto-wiring
- Property and method injection with inherited metadata
- Contextual bindings
- Tags and tagged resolution
- Sync and async interceptors
- Ordered decorators and one-time decorators
- Lazy, optional, tagged, config, scope, factory, forward-reference, and literal descriptors
- Named symbol-backed injection tokens
- Parent/child containers and local overrides
- Managed plugin lifecycle
- Method invocation injection through `call()` and `callAsync()`

### Correct asynchronous graphs

`makeAsync()` and strict/production `resolveAsync()` now:

- Await constructor dependencies before constructing parents
- Await async factories, contextual factories, interceptors, injection, and decorators
- Single-flight concurrent async singleton creation
- Remove rejected creation promises so explicit retry can succeed
- Preserve causal errors
- Support `AbortSignal`, timeout, and deadline propagation
- Detect circular dependencies in concurrent async graphs

### Provider lifecycle

- Deterministic provider IDs and ordering
- `dependsOn`, `optionalDependsOn`, `before`, and `after`
- Topological sorting with priority and registration-order tie-breaking
- Transactional provider registration with rollback
- Single-flight application and bootstrap lifecycle
- Register, initialize, boot, ready, stop, and failure states
- Reverse-order teardown
- Timeout-aware lifecycle operations
- Deferred-provider readiness state machine
- Sticky failures with explicit cleanup and retry
- Atomic provider manifests with SHA-256 validation

### Scopes and resources

- Nested `AsyncLocalStorage` scope hierarchy
- Request, tenant, connection, message, job, and arbitrary named scopes
- Scope metadata and inspection
- Active-scope tracking and graceful drain
- Reverse-creation-order disposal
- `dispose`, `close`, `destroy`, `Symbol.dispose`, `Symbol.asyncDispose`, or explicit disposer support
- Singleton and scoped resource cleanup
- Captive-dependency validation

### Operations and diagnostics

- Container list/show/why/graph/manifest commands
- Provider list/show/graph/manifest/retry commands
- Scope list/leak commands
- Readiness and doctor commands
- JSON and Graphviz DOT dependency graphs
- Structural graph fingerprints
- Bounded per-service metrics
- Prometheus text output
- Readiness and liveness registry
- Graceful `SIGTERM`/`SIGINT` support

## Fluent examples

```js
import {
  ServiceContainer,
  token,
  optional,
  tagged,
  configValue,
} from '#foundation';

const container = new ServiceContainer({ profile: 'production' });
const PaymentGateway = token('PaymentGateway');

container
  .service(PaymentGateway)
  .toClass(StripeGateway)
  .singleton()
  .tag('payments')
  .autoDispose()
  .register();

class CheckoutService {
  static dependencies = [
    PaymentGateway,
    optional('fraud.detector', null),
    tagged('checkout.observer'),
    configValue('checkout.currency', 'USD'),
  ];

  constructor(gateway, fraud, observers, currency) {
    Object.assign(this, { gateway, fraud, observers, currency });
  }
}

container.singleton(CheckoutService, CheckoutService);
container.compile();
const checkout = await container.makeAsync(CheckoutService);
```

Request and tenant isolation:

```js
await app.runInTenantScope(tenantId, async () => {
  await app.container.runInRequestScope(async () => {
    const tenant = app.currentTenant();
    const service = await app.makeAsync(RequestService);
    await service.handle();
  });
});
```

## Verify this bundle

```bash
npm run verify
```

Individual checks:

```bash
npm run check
npm run check:types
npm test
```

Run the local microbenchmark:

```bash
node benchmarks/container-bench.mjs \
  --baseline /path/to/original/ServiceContainer.js \
  --json
```

The benchmark is a local resolver microbenchmark, not an HTTP throughput claim. See [Benchmarks](docs/BENCHMARKS.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Integration Guide](docs/INTEGRATION-GUIDE.md)
- [Compatibility Contract](docs/COMPATIBILITY.md)
- [Operations](docs/OPERATIONS.md)
- [Security and Production Hardening](docs/SECURITY.md)
- [Verification](docs/VERIFICATION.md)
- [Benchmarks](docs/BENCHMARKS.md)
- [Changelog](CHANGELOG.md)
