# Benchmarking and Validation

Run the extended suite:

```bash
node benchmarks/run.js --loops=25000
```

The report separates cold compilation from warm valid, warm invalid, nested, and async-adapter execution. Direct synchronous throughput is measured without Promise wrapping. Bounded-batch p50/p95/p99 latency estimates, approximate heap deltas, and a separate cooperative-stream event-loop responsiveness probe are included.

Benchmark rules:

- warm up before measurement;
- report Node version, platform, loop count, and scenario;
- separate compile time from execute time;
- use the current RawNode validator as the first regression baseline;
- do not publish cross-framework claims without reproducible source, configuration, payload, concurrency, and hardware details;
- measure p50/p95/p99, allocations, event-loop delay, and active handles for release qualification.

The package-level `validator bench` command is a lightweight smoke benchmark. `benchmarks/run.js` is the broader engineering benchmark.
