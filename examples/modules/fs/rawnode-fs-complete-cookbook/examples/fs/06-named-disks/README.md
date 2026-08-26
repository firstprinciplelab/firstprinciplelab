# 06-named-disks

Uses default and named disks for fluent file/directory operations while preserving mount roots and visibility boundaries.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Framework example**

### Purpose

Uses default and named disks for fluent file/directory operations while preserving mount roots and visibility boundaries.

### Level

Intermediate

### Runtime

RawNode framework; test

### Prerequisites

Configured `local`, `private`, and `public` mounts with distinct roots and visibility.

### Directory structure

```text
06-named-disks/
├── README.md
├── example-10-named-disks.mjs
├── example-11-default-disk.mjs
├── example-13-file-directory-operations.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 10. Named Disks | [`example-10-named-disks.mjs`](./example-10-named-disks.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |
| 11. Default Disk | [`example-11-default-disk.mjs`](./example-11-default-disk.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |
| 13. File and Directory Operations | [`example-13-file-directory-operations.mjs`](./example-13-file-directory-operations.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |

### Run commands

```bash
node examples/fs/06-named-disks/example-10-named-disks.mjs
```

```bash
node examples/fs/06-named-disks/example-11-default-disk.mjs
```

```bash
node examples/fs/06-named-disks/example-13-file-directory-operations.mjs
```

Run the directory test:

```bash
node --test examples/fs/06-named-disks/index.test.mjs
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

Separate private/public roots and never infer public visibility from a filename.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
