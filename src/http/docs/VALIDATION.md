# Release Validation

## Baseline

The enterprise branch was produced from the uploaded 24-file HTTP server bundle with SHA-256:

`4105db0c3d036c34b673af3e9148a59ed67422d32b9bb958605ee12dcc37621e`

The original entry points and callable/chainable API are captured in `tests/fixtures/v1-public-manifest.json` and exercised by the contract suite.

## Validated environment

- Node.js: 22.16.0
- Platform: Linux x64
- Runtime dependencies: 0
- Optional dependencies: 0
- Peer dependencies: 0

The package declares Node.js 20 or newer. Release verification should also run on every supported Node major in CI before a stable non-prerelease tag.

## Automated results

The following commands pass:

```bash
npm run check
npm run check:types:tsc
npm test
npm run doctor
npm pack --dry-run --ignore-scripts
```

Current suite result: **123 tests passed, 0 failed, 0 skipped, 0 todo**.

Coverage includes:

- additive v1 public-surface and compatibility-profile checks;
- instrumentation-free compatibility/ultra application path plus lightweight ultra server accounting, with automatic invalidation when enterprise features are enabled;
- randomized dual-trie/reference-matcher equivalence;
- synchronous, asynchronous, error, parameter, `next('route')`, `next('router')`, double-next, and late-rejection paths;
- named/grouped/resource routes, domain/version constraints, route manifests, freezing, URL generation, and deadlines;
- request context isolation, hooks, plugins, decorators, diagnostics, metrics, and redaction;
- JSON worker parsing, raw/text/form/NDJSON parsing, compressed bodies, byte/time limits, and duplicate consumption;
- streaming multipart fields/files, filename sanitization, limits, aborts, and partial-file cleanup;
- static/sendFile/download containment, dotfiles, symlinks, ETags, conditional requests, byte ranges, HEAD, cache policy, and precompressed assets;
- quality-weighted compression, thresholds, no-transform, identity rejection, SSE/range exclusions, and ETag weakening;
- trusted proxies, Host policy, CORS, secure headers, request limits, and bounded rate limiting;
- malformed HTTP parser input, 100-continue, overload, connection/request limits, handler deadlines, upgrades, health/readiness, graceful drain, and signal management;
- native Node, Fetch/serverless, and isolated HTTP/2 adapters, including readiness, route-freeze gates, request context, response hooks, metrics, and completion/error accounting;
- export-map, package-content, zero-dependency, CLI, declaration-target, and full TypeScript compiler checks.

## Benchmark validation

`bench/native.js` and `bench/compare.js` are dependency-free. Smoke runs for hello, parameter, middleware, and 10,000-route scenarios completed without transport or response errors in this container. Those container results are not presented as universal performance claims; publish benchmark numbers only from controlled, repeatable hardware using the protocol in `docs/BENCHMARKING.md`.

## Remaining release discipline

Before changing `2.0.0-enterprise.0` to a stable release, run the suite on Node.js 20, 22, and the selected production Node line; perform a sustained load/abort soak; audit the deployment-specific TLS/proxy/time-limit configuration; and review the package diff and generated tarball contents. These are release-process gates, not known failures in the implementation.
