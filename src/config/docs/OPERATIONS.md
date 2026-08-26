# Operations Guide

## Startup

1. Load deployment environment and secret-provider bindings.
2. Register schemas, migrations, plugins, and trusted tenant resolver.
3. Boot or load a verified compiled snapshot.
4. Fail readiness when the production policy is not satisfied.
5. Persist the first approved snapshot as last known good.

## Health

`config.health()` reports lifecycle state, version/hash, policy status, source freshness, plugins, secrets, diagnostics, metrics, audit, and history. `config.metricsText()` emits Prometheus-style text without requiring a metrics package.

## Reloads

Reloads are single-flight and fail closed. A rejected candidate leaves the active snapshot untouched. Watchers are reconciled against the current source set and use generation tokens to prevent stale publication.

## Multi-node rollouts

1. Create and sign one patch envelope.
2. Dry-run on every target node.
3. Collect acceptance/rejection responses.
4. Commit under all-nodes, quorum, canary-first, or application-defined policy.
5. Verify converged version/hash.
6. Roll back through the same signed and audited path when required.

Use RawNode Redis atomic nonce claims for distributed replay protection. In-memory nonce storage is only suitable for a single process.

## Retention and memory

History, audit, diagnostics, path caches, namespace views, worker queues, secret caches, and metrics histories have item and/or byte ceilings. Size these from real snapshots and load tests rather than relying only on entry counts.

## Shutdown

Call `await config.close()` during application teardown. Close is idempotent and owns watchers, timers, validation workers, plugins, subscriptions, and secret providers.

## Release checks

```bash
npm run check
npm test
npm run check:types
npm run doctor
node tools/check-package-consumer.js
node tools/build-manifest.js
```
