# Benchmarking and Validation

RawNode HTTP includes a dependency-free native benchmark harness so the core can be measured without installing third-party load generators.

```bash
npm run bench:native -- --scenario hello --duration 5000 --concurrency 100
npm run bench:native -- --scenario params --duration 5000 --concurrency 100
npm run bench:native -- --scenario middleware --duration 5000 --concurrency 100
npm run bench:native -- --scenario many-routes --routes 100000 --duration 5000
```

Supported scenarios are `hello`, `params`, `json`, `async`, `middleware`, and `many-routes`. Add `--json` for machine-readable results.

## What to measure

Record at least requests per second, p50/p95/p99 latency, maximum latency, CPU per request, allocations per request, resident memory, garbage-collection pauses, event-loop delay, startup time, route compilation time, and memory per 10,000 routes. Run each scenario repeatedly on an otherwise idle machine and report the median together with hardware, operating system, Node.js version, connection count, pipelining, TLS mode, and profile.

## Comparison discipline

Compare equivalent behavior. Disable logging and tracing on every framework for raw routing tests; enable equivalent validation, serialization, security, and observability features for production-stack tests. Warm the JIT and connection pool before recording. Avoid presenting results from shared CI runners as universal performance claims.

The comparison harness under `bench/compare.js` is also dependency-free. It uses the built-in load generator in `bench/load.js` and compares RawNode with native `node:http` by default. Additional framework adapters may be maintained outside this package, but the published benchmark path requires no third-party modules.

## Release gates

A release should pass:

```bash
npm run check
npm run check:types:tsc  # when TypeScript is available
npm test
npm pack --dry-run
```

The suite verifies public compatibility, route ordering, continuation correctness, random reference matching, malformed socket input, body and decompression limits, multipart cleanup, path traversal and symlink policy, conditional files and ranges, compression negotiation, security middleware, metrics, adapters, deadlines, overload, upgrades, and graceful shutdown.
