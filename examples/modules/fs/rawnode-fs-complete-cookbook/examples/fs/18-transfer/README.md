# 18-transfer

Compares driver-native same-mount copies with streamed cross-driver copies and explicit non-atomic move outcomes.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Compares driver-native same-mount copies with streamed cross-driver copies and explicit non-atomic move outcomes.

### Level

Enterprise

### Runtime

standalone Node.js; test

### Prerequisites

At least two mounted drivers for cross-driver transfer and a finite integrity-verification policy.

### Directory structure

```text
18-transfer/
├── README.md
├── example-31-same-driver-copy.mjs
├── example-32-cross-driver-copy.mjs
├── example-33-partial-move.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 31. Same-Driver Copy | [`example-31-same-driver-copy.mjs`](./example-31-same-driver-copy.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 32. Cross-Driver Copy | [`example-32-cross-driver-copy.mjs`](./example-32-cross-driver-copy.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 33. Move and Partial Failure | [`example-33-partial-move.mjs`](./example-33-partial-move.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/18-transfer/example-31-same-driver-copy.mjs
```

```bash
node examples/fs/18-transfer/example-32-cross-driver-copy.mjs
```

```bash
node examples/fs/18-transfer/example-33-partial-move.mjs
```

Run the directory test:

```bash
node --test examples/fs/18-transfer/index.test.mjs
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

Cross-provider copy/move is not atomic. Verify the destination before deleting the source.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
