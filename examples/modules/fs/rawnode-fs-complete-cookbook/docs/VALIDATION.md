# RNFS Complete Cookbook Validation

Generated: 2026-07-31T06:25:36.662Z

Overall: **PASS**

## Environment

- Node: v22.16.0
- Platform: linux 6.12.13 (x64)

## Executed scope

- Progressive examples: 61
- Example directory/wrapper tests: 27
- Complete application tests: 6
- Cookbook contract tests: 7
- Upstream RNFS tests: 43
- Benchmark cases: 14

## Validation steps

| Step | Result | Duration ms |
|---|---|---:|
| source syntax | PASS | 3753.7 |
| relative imports | PASS | 707.0 |
| package exports | PASS | 204.0 |
| zero dependencies | PASS | 79.1 |
| portable paths | PASS | 146.4 |
| cookbook contract tests | PASS | 544.6 |
| 61-example suite | PASS | 5378.5 |
| complete application tests | PASS | 800.5 |
| upstream RNFS tests | PASS | 1614.7 |
| benchmark suite | PASS | 2548.6 |

## Benchmark summary

No direct Node filesystem comparison is reported because the benchmarked RNFS local writes also perform SHA-256, metadata, operation tracking, and configured fsync. A direct baseline would not be feature-equivalent.

Object size: 65536 bytes; concurrency: 1; CPU: INTEL(R) XEON(R) PLATINUM 8573C.

| Case | Iterations | p50 ms | p95 ms | p99 ms | ops/s | MiB/s |
|---|---:|---:|---:|---:|---:|---:|
| local write | 20 | 3.822 | 88.522 | 91.117 | 65.8 | 4.11 |
| local read | 30 | 0.883 | 1.664 | 2.405 | 1032.2 | 64.51 |
| memory write | 200 | 0.615 | 0.890 | 1.812 | 1473.7 | 92.11 |
| memory read | 500 | 0.114 | 0.299 | 0.432 | 7027.3 | 439.21 |
| stream copy | 50 | 0.235 | 0.411 | 1.052 | 3648.6 | 228.04 |
| range read | 500 | 0.091 | 0.280 | 0.496 | 7537.3 | 29.44 |
| hash verification | 50 | 0.406 | 0.582 | 11.792 | 1553.3 | 97.08 |
| encrypted write | 15 | 9.083 | 67.101 | 67.101 | 53.6 | 3.35 |
| encrypted read | 20 | 1.182 | 2.247 | 3.576 | 721.5 | 45.10 |
| metadata search | 200 | 0.259 | 0.487 | 1.303 | 3012.2 | 0.00 |
| listing | 100 | 0.946 | 1.499 | 1.628 | 945.6 | 0.00 |
| URI parsing | 20000 | 0.003 | 0.004 | 0.005 | 263831.9 | 0.00 |
| policy checks | 10000 | 0.002 | 0.003 | 0.003 | 409242.8 | 0.00 |
| operation-pipeline overhead | 1000 | 0.040 | 0.085 | 0.193 | 20658.3 | 0.00 |

Raw measurements, RSS, durability settings, and event-loop delay are in [`benchmarks/results/latest.json`](../benchmarks/results/latest.json). These figures characterize this artifact-generation environment; they are not universal performance claims.

## External-provider validation required

- Native S3 against the deployment bucket, region, IAM policy, proxy, and DNS environment.
- Each selected S3-compatible provider.
- GCS service account and bucket generation/precondition behavior.
- Azure Blob account/container Shared Key behavior.
- External WebDAV implementation-specific behavior.
- Production RawMongo topology, indexes, failover, backups, and durability.
- Production Auth/Access identity sources and key-management service.

## Known current source limitations

- rawnode-fs/testing collectStream currently forwards its maxBytes argument in the wrong position; Example 58 demonstrates the bounded fs.getBuffer workaround.
- executionSnapshot may contain principalId and must be protected or application-redacted.
- Nested cross-driver partial failures should be interpreted from RNFS_PARTIAL_COMMIT and reconciliation data even when an outer operation retains an earlier delivery label.
- Live cloud examples are not represented as executed provider conformance.

## Integrity

The final package manifest is generated after this report so its SHA-256 entries include the report and benchmark results.
