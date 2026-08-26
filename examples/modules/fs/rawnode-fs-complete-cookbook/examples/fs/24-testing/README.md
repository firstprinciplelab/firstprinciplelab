# 24-testing

Shows memory tests, temporary local tests, driver conformance, current testing-helper limitations, and graceful shutdown.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Shows memory tests, temporary local tests, driver conformance, current testing-helper limitations, and graceful shutdown.

### Level

Production

### Runtime

test; standalone Node.js

### Prerequisites

Node’s built-in `node:test`, temporary directory access, and no external test packages.

### Directory structure

```text
24-testing/
├── README.md
├── example-58-memory-tests.mjs
├── example-59-temporary-local-tests.mjs
├── example-60-driver-conformance.mjs
├── example-61-graceful-shutdown.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 58. Tests with Memory Storage | [`example-58-memory-tests.mjs`](./example-58-memory-tests.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 59. Tests with Temporary Local Storage | [`example-59-temporary-local-tests.mjs`](./example-59-temporary-local-tests.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 60. Driver Conformance Testing | [`example-60-driver-conformance.mjs`](./example-60-driver-conformance.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 61. Graceful Shutdown | [`example-61-graceful-shutdown.mjs`](./example-61-graceful-shutdown.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/24-testing/example-58-memory-tests.mjs
```

```bash
node examples/fs/24-testing/example-59-temporary-local-tests.mjs
```

```bash
node examples/fs/24-testing/example-60-driver-conformance.mjs
```

```bash
node examples/fs/24-testing/example-61-graceful-shutdown.mjs
```

Run the directory test:

```bash
node --test examples/fs/24-testing/index.test.mjs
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

Run memory, local, fault-injection, conformance, and active-handle checks in CI; keep cloud suites separately gated.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
