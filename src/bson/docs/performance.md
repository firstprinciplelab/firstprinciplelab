# Performance

RawNode BSON ships a zero-dependency benchmark harness. These figures were captured from the final release workspace and are **directional local microbenchmarks**, not universal deployment claims.

- Generated: `2026-07-16T19:20:00.329Z`
- Node: `v22.16.0`
- Platform: `linux-x64`
- Rounds: `5`
- Statistic: median operations per second after warmup
- Official npm BSON available in this workspace: `no`

| Scenario | Candidate | Median ops/s | BSON/message bytes |
|---|---|---:|---:|
| `serialize-small` | RawNode BSON 2 compat | 1,822,019 | 60 |
| `deserialize-small` | RawNode BSON 2 compat | 1,793,569 | 60 |
| `size-small` | RawNode BSON 2 compat | 5,964,071 | 60 |
| `serialize-medium` | RawNode BSON 2 compat | 202,586 | 1,181 |
| `deserialize-medium` | RawNode BSON 2 compat | 149,043 | 1,181 |
| `size-medium` | RawNode BSON 2 compat | 297,693 | 1,181 |
| `serialize-large` | RawNode BSON 2 compat | 3,143 | 57,372 |
| `deserialize-large` | RawNode BSON 2 compat | 2,717 | 57,372 |
| `size-large` | RawNode BSON 2 compat | 4,736 | 57,372 |
| `serialize-small` | RawNode BSON 2 production | 272,701 | 60 |
| `deserialize-small` | RawNode BSON 2 production | 599,436 | 60 |
| `size-small` | RawNode BSON 2 production | 805,837 | 60 |
| `serialize-medium` | RawNode BSON 2 production | 65,514 | 1,181 |
| `deserialize-medium` | RawNode BSON 2 production | 70,439 | 1,181 |
| `size-medium` | RawNode BSON 2 production | 103,452 | 1,181 |
| `serialize-large` | RawNode BSON 2 production | 1,279 | 57,372 |
| `deserialize-large` | RawNode BSON 2 production | 1,082 | 57,372 |
| `size-large` | RawNode BSON 2 production | 1,884 | 57,372 |
| `serialize-small` | RawNode BSON 1 frozen | 1,918,638 | 60 |
| `deserialize-small` | RawNode BSON 1 frozen | 1,927,872 | 60 |
| `size-small` | RawNode BSON 1 frozen | 6,697,616 | 60 |
| `serialize-medium` | RawNode BSON 1 frozen | 153,148 | 1,181 |
| `deserialize-medium` | RawNode BSON 1 frozen | 156,172 | 1,181 |
| `size-medium` | RawNode BSON 1 frozen | 307,727 | 1,181 |
| `serialize-large` | RawNode BSON 1 frozen | 3,091 | 57,372 |
| `deserialize-large` | RawNode BSON 1 frozen | 2,733 | 57,372 |
| `size-large` | RawNode BSON 1 frozen | 4,097 | 57,372 |
| `serialize-into-existing-buffer` | RawNode BSON 2 compat | 184,895 | 1,181 |
| `serialize-leased-medium` | RawNode BSON 2 compat | 167,553 | 1,181 |
| `view-get-medium` | RawNode BSON 2 compat | 796,151 | 1,181 |
| `opmsg-segmented-100-documents` | RawNode BSON 2 RawMongo | 1,124 | 17,374 |
| `opmsg-contiguous-100-documents` | RawNode BSON 2 RawMongo | 963 | 17,374 |

## Interpretation

- The v2 `compat` lane preserves v1 behavior while adding reentrancy protection and iterative fallback. In this run it stayed within approximately 7% of frozen v1 for small and medium decode, led frozen v1 for medium and large serialization, and led the large size-calculation fixture.
- `production` intentionally performs more work: iterative traversal, explicit budgets, accessor and `toBSON()` policy checks, duplicate-key checks, canonical-array validation, secure defaults, and observability.
- `serialize-into-existing-buffer` writes into caller-owned storage and avoids allocating an owned result buffer.
- `serialize-leased-medium` returns arena-backed bytes with explicit release semantics for wire writers.
- `view-get-medium` reads one selected field without materializing the complete JavaScript document.
- No comparison with official npm BSON is claimed here because that package was not installed in the isolated release workspace. The harness adds it automatically when `require('bson')` resolves.

## RawMongo copy elimination

The bundled 100-document OP_MSG fixture produced `103` socket segments and `17,374` total message bytes. The segmented path avoided an additional aggregate message copy of approximately `17,374` bytes for that message. In this local run, segmented construction measured 16.8% above the forced-contiguous variant, but the primary invariant is reduced copying and peak allocation rather than a universal throughput claim.

## Run the benchmark

```bash
node benchmarks/run.js --iterations=100000 --rounds=5
node benchmarks/run.js --iterations=100000 --rounds=5 --json
```

The expensive 100-document OP_MSG scenarios cap warmup at 20 operations; ordinary codec scenarios use the standard warmup policy recorded in the JSON report.

For publication-quality comparisons, pin Node.js, CPU governor, competitor versions, MongoDB server version, dataset, warmup, process affinity, and garbage-collection settings. Report p50/p95/p99 end-to-end query latency, CPU time, allocations, retained heap, copied bytes, socket queue depth, and event-loop delay—not only codec operations per second.
