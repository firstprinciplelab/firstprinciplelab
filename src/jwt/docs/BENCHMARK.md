# Benchmark Methodology

`benchmarks/run.js` is a zero-dependency microbenchmark for regression detection. It measures complete public operations rather than raw primitive crypto calls:

- HS256 signing
- HS256 verification
- RS256 verification
- compact `dir` + `A256GCM` JWE decryption

The runner reports operations per second, average operation time, sampled batch percentiles, process CPU time, event-loop utilization, and event-loop delay. It creates keys and warmup inputs before enabling event-loop monitoring.

Run:

```bash
node benchmarks/run.js --iterations 10000 --asymmetric-iterations 2000 --jwe-iterations 2000 --json
```

Results vary substantially by Node release, CPU, container scheduling, crypto provider, FIPS state, key representation, and enabled security profile. The benchmark is a local regression gate; it is not evidence for cross-project performance claims unless every target is measured under the same process model, payloads, keys, warmup, concurrency, and verification policy.

The generated `benchmarks/latest-results.json` records the exact Node/platform metadata and iteration counts for this artifact.
