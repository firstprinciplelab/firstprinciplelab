# RawNode Helper Fabric Operations

## Recommended production configuration

```env
HELPERS_ENABLED=true
HELPERS_PROFILE=production
HELPERS_REQUIRED=true
HELPERS_FAIL_FAST=true
HELPERS_COMPILE_ON_BOOT=true
HELPERS_DISCOVERY=true
HELPERS_DISCOVERY_FAIL_ON_ERROR=true
HELPERS_MANIFEST_ENABLED=true
HELPERS_MANIFEST_MAX_BYTES=16777216
HELPERS_MANIFEST_VERIFY_ON_BOOT=true
HELPERS_MANIFEST_COMPARE_CURRENT=true
HELPERS_MANIFEST_REQUIRED=false
HELPERS_METRICS_ENABLED=true
HELPERS_FLIGHT_RECORDER_ENABLED=true
HELPERS_GLOBALS_ENABLED=false
```

Build and commit the production manifest during deployment:

```bash
node raw helper:manifest build --write
node raw helper:manifest verify --compare --required
```

Promote `HELPERS_MANIFEST_REQUIRED=true` only after the same manifest has reached every node.

## Readiness

The provider registers:

```text
helpers
helpers.liveness
```

Readiness requires a compiled ready registry. Liveness fails only after runtime failure or closure. Provider boot rolls back View/global bridges if compilation, discovery, diagnostics, or manifest verification fails.

## Metrics

Prometheus text is available through:

```js
runtime.metrics.toPrometheus();
```

Series are bounded by `HELPERS_METRICS_MAX_SERIES`; history is bounded by `HELPERS_METRICS_HISTORY`.

## Incident diagnostics

```bash
node raw helper:doctor --capabilities
node raw helper:list --json
node raw helper:show route
node raw helper:graph
node raw helper:manifest diff
node raw helper:bench --iterations=1000000
```

## Release gates

```bash
npm run check
npm test
npm run check:types
npm run check:consumer
npm run bench -- --iterations 500000 --json
npm run manifest
npm pack --ignore-scripts
```

The v1.0.0 release gate currently covers:

- 89 JavaScript modules and relative imports
- 14 package export entries, including package metadata
- 108 built-in definitions and 6 admitted aliases
- 45 passing tests with no skipped or failed tests
- packed-package consumer installation
- transactional overlay dry-run, installation, and exact rollback
- source, type, zero-dependency, manifest, context, browser, View, and security contracts

## Rollback

The installer stores exact pre-install bytes and descriptors in its backup directory. Rollback restores replaced files and removes newly created files. Always retain the generated rollback manifest until the deployment is validated.

## Performance interpretation

Use benchmark numbers as environment-specific regression baselines, not universal product claims. Compare the same Node version, CPU allocation, container limits, warmup, iteration count, and instrumentation settings. Pure functions should remain the default import path for hot loops; compiled contextual/service helpers intentionally perform policy and context work.
