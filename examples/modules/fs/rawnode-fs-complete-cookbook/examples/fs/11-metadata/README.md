# 11-metadata

Creates, revises, retrieves, paginates, and searches bounded RNFS metadata records.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Creates, revises, retrieves, paginates, and searches bounded RNFS metadata records.

### Level

Advanced

### Runtime

standalone Node.js; test

### Prerequisites

The built-in bounded memory metadata adapter.

### Directory structure

```text
11-metadata/
├── README.md
├── example-19-metadata-records.mjs
├── example-20-metadata-search.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 19. Metadata | [`example-19-metadata-records.mjs`](./example-19-metadata-records.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 20. Metadata Search | [`example-20-metadata-search.mjs`](./example-20-metadata-search.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/11-metadata/example-19-metadata-records.mjs
```

```bash
node examples/fs/11-metadata/example-20-metadata-search.mjs
```

Run the directory test:

```bash
node --test examples/fs/11-metadata/index.test.mjs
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

Use bounded pages/cursors and optimistic revision checks for concurrent updates.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
