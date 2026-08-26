# 12-rawmongo

Uses the current RawMongo metadata adapter and required indexes through a deterministic in-process test client.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**
- **Integration example**

### Purpose

Uses the current RawMongo metadata adapter and required indexes through a deterministic in-process test client.

### Level

Enterprise

### Runtime

Integration example; test

### Prerequisites

A RawMongo-compatible client and the RNFS metadata indexes. The executed example uses the included deterministic fake client.

### Directory structure

```text
12-rawmongo/
├── .env.example
├── README.md
├── create-rnfs-metadata-collection.mjs
├── example-21-rawmongo-metadata.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 21. RawMongo Metadata | [`example-21-rawmongo-metadata.mjs`](./example-21-rawmongo-metadata.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/12-rawmongo/example-21-rawmongo-metadata.mjs
```

Run the directory test:

```bash
node --test examples/fs/12-rawmongo/index.test.mjs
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

Create the documented indexes, bound every query, and close owned clients during teardown.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
