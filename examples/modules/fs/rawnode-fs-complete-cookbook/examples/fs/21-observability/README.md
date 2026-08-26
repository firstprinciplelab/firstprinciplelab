# 21-observability

Demonstrates immutable operation context, bounded admission, audit, event envelopes, metrics, health, readiness, and execution snapshots.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Demonstrates immutable operation context, bounded admission, audit, event envelopes, metrics, health, readiness, and execution snapshots.

### Level

Enterprise

### Runtime

standalone Node.js; test

### Prerequisites

Audit directory permissions where file audit is enabled and a bounded metrics/history configuration.

### Directory structure

```text
21-observability/
├── README.md
├── example-35-operation-context.mjs
├── example-37-admission-control.mjs
├── example-49-audit.mjs
├── example-50-events.mjs
├── example-51-metrics.mjs
├── example-52-health-readiness.mjs
├── example-53-execution-snapshot.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 35. Operation Context | [`example-35-operation-context.mjs`](./example-35-operation-context.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 37. Admission Control | [`example-37-admission-control.mjs`](./example-37-admission-control.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 49. Audit | [`example-49-audit.mjs`](./example-49-audit.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 50. Events | [`example-50-events.mjs`](./example-50-events.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 51. Metrics | [`example-51-metrics.mjs`](./example-51-metrics.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 52. Health and Readiness | [`example-52-health-readiness.mjs`](./example-52-health-readiness.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 53. Execution Snapshot | [`example-53-execution-snapshot.mjs`](./example-53-execution-snapshot.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/21-observability/example-35-operation-context.mjs
```

```bash
node examples/fs/21-observability/example-37-admission-control.mjs
```

```bash
node examples/fs/21-observability/example-49-audit.mjs
```

```bash
node examples/fs/21-observability/example-50-events.mjs
```

```bash
node examples/fs/21-observability/example-51-metrics.mjs
```

```bash
node examples/fs/21-observability/example-52-health-readiness.mjs
```

```bash
node examples/fs/21-observability/example-53-execution-snapshot.mjs
```

Run the directory test:

```bash
node --test examples/fs/21-observability/index.test.mjs
```

### Expected result

Each command exits with status `0` and prints a JSON object whose top-level `ok` property is `true`. Exact captured outputs from this execution are stored under [`_generated/outputs`](../../../_generated/outputs); dynamic IDs, ports, timestamps, paths, hashes, and temporary directories are intentionally not fixed.

The test reports one passing subtest for the directory and zero failures.

### Execution path

```text
application/import
    → Storage manager or direct RNFS engine
    → named or tenant-scoped disk
    → RNFS URI
    → operation context and bounded admission
    → policy and capability checks
    → driver
    → metadata / integrity / encryption as configured
    → audit / events / metrics
    → deterministic cleanup
```

### Failure behavior

Failures remain typed RNFS errors with `code`, status, retryability, delivery state, commit information, operation ID, and bounded details where available. Cancellation and deadlines propagate through `AbortSignal`. Ambiguous or partially committed mutations are surfaced rather than retried blindly. Each executable uses `try/finally` and closes RNFS, streams, servers, metadata clients, timers, and temporary directories.

### Cleanup

No manual cleanup is required for the executed test path. Temporary roots and loopback servers are removed/closed by `finally` blocks. Destructive CLI examples default to dry-run unless `--apply` is explicit.

### Production notes

Protect diagnostics endpoints, bound cardinality/history, redact principals and secrets, and keep probes side-effect free.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
