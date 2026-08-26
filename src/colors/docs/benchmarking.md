# Benchmarking and validation

The built-in benchmark compares a raw ANSI baseline, compatibility-level and
truecolor style application, compiled styles, chain resolution, formatting,
structured rendering, color parsing, and ASCII/Unicode layout. Every case is
warmed before measurement and reported with median, p95, minimum, maximum,
operations per second, and a retained sink so engines cannot eliminate work. Results are machine-specific and should be
stored per release rather than presented as universal claims.

```bash
node bin/index.js benchmark --iterations=250000 --rounds=5 --warmup=10000 --json
```

For deeper Node diagnostics use built-in tooling:

```bash
node --cpu-prof benchmarks/run.js
node --heap-prof benchmarks/run.js
node --trace-gc benchmarks/run.js
```

Release validation must include syntax checks, unresolved-import checks, public
entry-point imports, compatibility comparison, behavioral probes, lifecycle
leak tests, security tests, Unicode fixtures, and backpressure simulations.
