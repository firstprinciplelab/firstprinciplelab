# Benchmarks

## Purpose

`benchmarks/container-bench.mjs` measures resolver operations in isolation. It is intended to catch large regressions in the IoC hot path. It is not an HTTP, database, Redis, or end-to-end framework benchmark.

## Scenarios

- Warm singleton resolution
- Transient factory resolution
- Three-dependency class construction
- Alias to singleton resolution
- Request-scope cache hit

The script reports median operations per second across multiple warmed rounds.

## Run

```bash
node benchmarks/container-bench.mjs \
  --baseline /path/to/original/ServiceContainer.js \
  --loops 300000 \
  --warmup 50000 \
  --rounds 7 \
  --json
```

## Interpreting results

JavaScript microbenchmarks are sensitive to CPU scheduling, thermal state, Node version, JIT tiering, scenario order, and neighboring processes. Treat a single percentage as directional—not a product claim.

The release preserves a dedicated metrics-off synchronous fast path and optimized 0–4 dependency construction. Strict and production profiles intentionally perform additional checks and may trade some raw resolver throughput for stronger guarantees.

The current local report is stored in `reports/container-benchmark.json`. It records exact Node/platform settings and all per-round samples so variance is visible.

## Recommended release gate

Use repeated CI runs on controlled hardware and compare distributions rather than one sample. Suggested gates:

- No severe regression in V1 warmed singleton resolution
- No unbounded allocation growth
- Stable p95/p99 under concurrent async singleton creation
- Bounded memory through repeated scope creation/disposal
- No active handles after shutdown
- Event-loop delay unaffected when metrics and hooks are disabled

HTTP performance should be validated separately using RawNode's existing HTTP benchmark harness.

## Recorded release-candidate run

Environment:

```text
Node: v22.16.0
Platform: linux-x64
Loops: 500,000
Warmup: 100,000
Rounds: 9
```

Median results from the recorded local run:

| Scenario | Original V1 | Upgraded V1 | V1 delta | Upgraded strict | Strict delta |
|---|---:|---:|---:|---:|---:|
| Warm singleton | 3,843,277 | 4,300,304 | +11.89% | 3,720,307 | -3.20% |
| Transient factory | 3,187,560 | 4,121,500 | +29.30% | 2,842,128 | -10.84% |
| Three-dependency class | 1,092,257 | 1,058,413 | -3.10% | 1,027,854 | -5.90% |
| Alias singleton | 3,239,931 | 3,173,137 | -2.06% | 3,566,452 | +10.08% |
| Request-scope hit | 3,065,667 | 2,939,517 | -4.11% | 3,041,912 | -0.77% |

The result supports the compatibility strategy: V1 retains a fast warmed path and is materially faster in the singleton/factory scenarios on this run, while strict mode pays bounded overhead for canonical aliases, async-safety rules, finalized identity, and scope correctness. The small negative deltas should be monitored on controlled RawNode CI hardware rather than treated as universal values.
