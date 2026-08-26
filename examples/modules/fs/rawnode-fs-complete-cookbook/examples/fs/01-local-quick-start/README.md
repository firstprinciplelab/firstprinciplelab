# 01-local-quick-start

Provides the first runnable local-storage workflow: initialize, write, stream-read, stat, list, remove, and close.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Provides the first runnable local-storage workflow: initialize, write, stream-read, stat, list, remove, and close.

### Level

Basic

### Runtime

standalone Node.js; test

### Prerequisites

A writable operating-system temporary directory; the example creates and removes it automatically.

### Directory structure

```text
01-local-quick-start/
├── README.md
├── example-02-local-quick-start.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 2. 60-Second Local Quick Start | [`example-02-local-quick-start.mjs`](./example-02-local-quick-start.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/01-local-quick-start/example-02-local-quick-start.mjs
```

Run the directory test:

```bash
node --test examples/fs/01-local-quick-start/index.test.mjs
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

Use a dedicated mount root, enable durability intentionally, apply quotas, and avoid placing private objects beneath the web root.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
