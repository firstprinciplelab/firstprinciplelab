# Benchmarking and validation

## Release gates

A publishable build must pass:

```bash
npm run check
npm test
npm run check:types
npm run ci:zero-deps
npm pack --dry-run
```

The gates validate syntax, relative imports, package exports, executable shebangs/modes, CommonJS and ESM contracts, type consumers, real subprocess behavior, and the zero-dependency promise.

## Built-in benchmark

```bash
rnt bench --samples 20 --warmup 5 --json
```

The built-in command reports median and p95 timing for assertion primitives, stable snapshot serialization, and glob matching. It records Node version, platform, architecture, warm-up count, and sample count.

## Load generator

```bash
rnt load --url http://127.0.0.1:3000/ --connections 50 --duration 10s
```

It reports request count, success/failure, throughput, and min/median/p95/p99/max latency.

## End-to-end metrics to track

- CLI cold start
- time to first test
- worker startup and file throughput
- tests per second
- queue wait and worker utilization
- peak RSS and heap growth
- event-loop delay
- watch change-to-result latency
- snapshot compare/write time
- coverage collection/merge overhead
- report generation throughput
- cancellation latency
- protocol harness throughput

## Comparison protocol

A fair comparison with other frameworks must align:

- Node version and hardware
- cold versus warm caches
- isolation model
- source-map and coverage settings
- test file/test count and assertion work
- snapshot/reporting features
- concurrency and worker limits
- warm-up and sample count

Publish medians, percentiles, variance, command lines, fixtures, and raw result files. Do not infer performance multipliers from a single local run.

## Correctness stress matrix

The validation suite should continuously cover:

- thousands of files and tests
- deeply nested suites
- simultaneous retries and failures
- worker crash and hard timeout
- large stdout/stderr and protocol messages
- snapshot updates across workers
- coverage nested ranges
- watch rename/delete storms
- cancellation during hooks and fixtures
- resource leaks and unhandled rejections
- reporter/plugin exceptions
- hostile snapshot values and path inputs
