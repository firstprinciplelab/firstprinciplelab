# RawNode Colors 1.1.0 Validation Report

**Verdict: PASS**

The compatibility-preserving enterprise release candidate passes every required
local gate on the machine recorded below. Benchmark results are directional and
must only be compared on the same machine, Node version, power profile, and
workload.

## Release gates

| Gate | Result |
|---|---:|
| JavaScript syntax | 273/273 passed |
| Relative imports | 0 unresolved |
| Executable package entry points | 13/13 imported |
| Automated tests | 68/68 passed |
| Strict NodeNext declarations | PASS |
| Clean tarball consumer | PASS |
| Runtime dependencies | 0 |
| Captured v1 compatibility entries | 110 preserved |
| Current callable-root keys | 183 |
| Doctor health | healthy |
| Direct process exits under package source | 0 |
| Literal per-component process signal listeners | 0 |

## Package artifact

- File: `rawnode-colors-1.1.0.tgz`
- Published files: 291
- Packed size: 269,735 bytes
- Unpacked size: 1,154,848 bytes
- SHA-256: `d8cb3904106a8839544ce024088a6dc067cace085b593182308bf21db0ded2bf`
- npm SHA-1: `d9f07badfc5799f6f8d54ab4f871f66fea584ec2`
- npm integrity: `sha512-wxiv4cySQGSDqYYfgEznbCDzmGoybBzLBBIovS59NL2c29T48qW36m96DLXrDj0bd8s49lpTTRg7y5VhkEMmdQ==`
- Export-map entries: 14

## Managed runtime evidence

- Instance-scoped configuration, themes, plugins, hooks, metrics, security, and data sources.
- Interned style chains and reusable compiled styles.
- Structured text rendered to ANSI, plain text, HTML, and tokens.
- Bounded output queue, backpressure waits, frame coalescing, render budgets, cursor ownership, and exact-once disposal.
- Spinner final-output serialization and captured background component failures.
- Abort-aware and size-bounded data-source I/O.
- Safe and strict terminal-control and hyperlink policy.
- RawNode service-provider, logger formatter, command objects, and teardown integration.

## Directional benchmark highlights

Benchmark configuration: 50,000 iterations, 5 rounds, 10,000 warm-up iterations per case.

| Case | Median | Operations/second |
|---|---:|---:|
| Raw string loop baseline | 0.784 ms | 63,815,395 |
| Compiled ANSI-16 style | 4.835 ms | 10,341,056 |
| Compiled truecolor style | 4.716 ms | 10,603,181 |
| Hex color parsing | 2.514 ms | 19,891,488 |
| ASCII visible width | 7.045 ms | 7,096,827 |
| Unicode visible width | 530.953 ms | 94,170 |

## Compatibility boundary

The uploaded dump extracted into 181 baseline files, including 175 JavaScript
files. Its embedded `report.json` records 519 conversion operations. The release candidate therefore claims full coverage of the
uploaded dump, not independent proof that 519 unique original source files were embedded.

The historical v1 surface is retained behind compatibility adapters. Doctor
continues to inventory direct terminal writes, timers, and screen clears inside
that historical implementation. New production code should use the managed
runtime and components, where output, signals, timers, backpressure, and cleanup
are centrally governed.

## Evidence index

- `summary.json` — machine-readable consolidated result
- `doctor.json` — syntax/import/entry-point/health/risk report
- `tests.tap` — full Node test output
- `typecheck.txt` — strict declaration check
- `benchmark.json` — complete machine-specific benchmark samples
- `npm-pack.json` — npm package manifest and integrity metadata
- `package-contents.txt` — exact tarball contents
- `consumer-smoke.txt` — clean installation checks
- `installed-package.json` — packed package smoke result
- `tarball.sha256` — independent digest

## Environment

- Node: v22.16.0
- V8: 12.4.254.21-node.26
- Platform: linux x64
- Logical CPUs: 56
- CPU: unknown
