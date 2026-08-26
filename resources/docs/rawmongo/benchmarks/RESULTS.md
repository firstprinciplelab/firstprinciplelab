# RawMongo cookbook benchmark results

Generated: 2026-08-05T02:25:35.863Z

> Local, zero-dependency microbenchmarks. No cross-framework performance claim is made.

| Scenario | Iterations | ops/s | p50 ms | p95 ms | p99 ms | topology |
|---|---:|---:|---:|---:|---:|---|
| 01-bson-serialize-small | 200 | 91232.05 | 0.0116 | 0.0143 | 0.0341 | offline |
| 02-bson-deserialize-small | 200 | 131402.76 | 0.0068 | 0.0081 | 0.0422 | offline |
| 03-bson-ejson-roundtrip | 200 | 77261.87 | 0.0117 | 0.0138 | 0.0294 | offline |
| 04-bson-size-calculation | 200 | 282302.06 | 0.0028 | 0.0043 | 0.0067 | offline |
| 05-wire-opmsg-encode | 200 | 104831.75 | 0.0073 | 0.0183 | 0.0343 | offline |
| 06-wire-opmsg-decode | 200 | 74364.70 | 0.0072 | 0.0128 | 0.0442 | offline |
| 07-bson-segmented-opmsg | 200 | 37556.08 | 0.0222 | 0.0447 | 0.0774 | offline |
| 08-memory-insert-one | 200 | 33221.72 | 0.0240 | 0.0384 | 0.0576 | offline |
| 09-memory-find-one | 200 | 9797.25 | 0.0917 | 0.1490 | 0.2852 | offline |
| 10-memory-update-one | 200 | 221917.21 | 0.0043 | 0.0047 | 0.0052 | offline |
| 11-query-ast-compile | 200 | 37901.92 | 0.0193 | 0.0472 | 0.0787 | offline |
| 12-query-builder-compile | 200 | 39400.65 | 0.0234 | 0.0295 | 0.0633 | offline |
| 13-model-hydration | 200 | 878665.13 | 0.0010 | 0.0012 | 0.0014 | offline |
| 14-model-validation-and-make | 200 | 682302.77 | 0.0010 | 0.0014 | 0.0054 | offline |
| 15-repository-query | 200 | 55436.66 | 0.0147 | 0.0184 | 0.0767 | offline |
| 16-tenant-context | 200 | 411048.15 | 0.0023 | 0.0026 | 0.0029 | offline |
| 17-unit-of-work-plan | 200 | 184267.43 | 0.0052 | 0.0058 | 0.0063 | offline |
| 18-field-protection | 200 | 15038.07 | 0.0604 | 0.1075 | 0.1470 | offline |
| 19-audit-seal-verify | 200 | 34296.38 | 0.0256 | 0.0345 | 0.0760 | offline |
| 20-metrics-record | 200 | 166652.78 | 0.0059 | 0.0063 | 0.0071 | offline |
| 21-trace-and-flight | 200 | 69640.31 | 0.0124 | 0.0203 | 0.0583 | offline |
| 22-schema-and-plan-analysis | 200 | 26332.16 | 0.0326 | 0.0526 | 0.1246 | offline |
