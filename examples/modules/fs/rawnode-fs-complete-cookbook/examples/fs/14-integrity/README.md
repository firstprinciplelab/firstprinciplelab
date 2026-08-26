# 14-integrity

Demonstrates native conditional writes, cryptographic verification, and the distinction between ETags and content hashes.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Demonstrates native conditional writes, cryptographic verification, and the distinction between ETags and content hashes.

### Level

Production

### Runtime

standalone Node.js; test

### Prerequisites

A driver declaring conditional-write and checksum capabilities.

### Directory structure

```text
14-integrity/
├── README.md
├── example-17-conditional-writes.mjs
├── example-18-integrity-verification.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 17. Conditional Writes | [`example-17-conditional-writes.mjs`](./example-17-conditional-writes.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 18. Integrity and Verification | [`example-18-integrity-verification.mjs`](./example-18-integrity-verification.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/14-integrity/example-17-conditional-writes.mjs
```

```bash
node examples/fs/14-integrity/example-18-integrity-verification.mjs
```

Run the directory test:

```bash
node --test examples/fs/14-integrity/index.test.mjs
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

Verify SHA-256 independently; an ETag is provider-defined and must not be assumed to be MD5 or SHA-256.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
