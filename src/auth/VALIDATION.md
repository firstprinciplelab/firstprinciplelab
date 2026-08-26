# Validation Report

## Delivered contract

The RawNode Identity Platform overlay was validated as a zero-dependency, ESM-native, compatibility-preserving replacement for the existing auth module.

## Automated evidence

| Gate | Result |
|---|---:|
| Behavioral tests | 28 passed, 0 failed |
| JavaScript syntax | 113 files checked |
| Package export targets | 7 verified |
| Frozen legacy exports | 53 preserved |
| Legacy class contracts | 6 preserved |
| Legacy login/logout probe | Passed |
| Zero external dependencies | Passed |
| Strict declaration consumer | Passed |
| Packed and installed package consumer | Passed |
| Package manifest integrity | Passed |
| Installer dry run | Passed |
| Atomic installation | Passed |
| Installed overlay integrity | Passed |
| Deep installed tests/checks | Passed |
| Hash-guarded rollback | Passed |
| Exact original-byte restoration | Passed |
| Unrelated-file preservation | Passed |

## Behavioral coverage

The test suite covers request/guard isolation, concurrent resolution deduplication, atomic increments and one-time consumption, rate-limit races, remember-token replacement rotation and replay-family revocation, refresh-token reuse detection, credential conflict/size/query policies, equalized password verification, account eligibility, tenant throttle isolation, immutable principals/results, fluent builders, middleware, key rotation, tenant/root lifecycle ownership, bounded metrics, redaction, and public compatibility.

## Benchmark

Environment: Node 22.16.0, linux/x64. Warmup: 10,000 operations. Cooperative yield interval: 128 operations.

| Scenario | Iterations | Throughput | Mean cost | Event-loop delay p99 |
|---|---:|---:|---:|---:|
| `principal+result` | 100,000 | 365,314 | 2.737 µs | 1.345 ms |
| `execution-context+snapshot` | 100,000 | 499,098 | 2.004 µs | 1.288 ms |
| `credential-broker` | 100,000 | 299,331 | 3.341 µs | 1.372 ms |
| `atomic-increment` | 100,000 | 1,264,017 | 0.791 µs | 1.145 ms |
| `password-pipeline` | 25,000 | 18,374 | 54.425 µs | 14.983 ms |

These are local synthetic microbenchmarks of Identity Platform orchestration, not comparisons with other frameworks. The password-pipeline case uses a deterministic fake password hasher so it measures pipeline/account/context overhead rather than scrypt, PBKDF2, or Argon2id cost. Real authentication throughput is intentionally governed by the configured password KDF, database/cache latency, and security policy.

## Reproduction

```bash
npm test
npm run check
npm run bench -- --iterations 100000 --warmup 10000
```

Delivery-level validation is performed with the top-level `install.mjs`, `verify.mjs --deep`, and `rollback.mjs` tools.
