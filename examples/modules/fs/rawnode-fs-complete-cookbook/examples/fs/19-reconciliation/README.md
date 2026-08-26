# 19-reconciliation

Records, inspects, and resolves partial commits while preserving delivery-state semantics.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Records, inspects, and resolves partial commits while preserving delivery-state semantics.

### Level

Enterprise

### Runtime

standalone Node.js; test

### Prerequisites

A bounded reconciliation registry; durable production reconciliation requires a durable adapter.

### Directory structure

```text
19-reconciliation/
├── README.md
├── example-34-reconciliation-workflow.mjs
├── example-38-delivery-errors.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 34. Reconciliation | [`example-34-reconciliation-workflow.mjs`](./example-34-reconciliation-workflow.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 38. Delivery and Error Semantics | [`example-38-delivery-errors.mjs`](./example-38-delivery-errors.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/19-reconciliation/example-34-reconciliation-workflow.mjs
```

```bash
node examples/fs/19-reconciliation/example-38-delivery-errors.mjs
```

Run the directory test:

```bash
node --test examples/fs/19-reconciliation/index.test.mjs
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

Use durable records and alert on unresolved partial commits; never retry ambiguous writes blindly.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
