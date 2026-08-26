# 03-uri-and-mounts

Explains URI parsing, mount resolution, cursor pagination, strict validation, traversal defenses, and capability discovery.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Explains URI parsing, mount resolution, cursor pagination, strict validation, traversal defenses, and capability discovery.

### Level

Intermediate

### Runtime

standalone Node.js; test

### Prerequisites

Configured local and memory mounts. All object paths must use `<scheme>://<mount>/<object-path>`.

### Directory structure

```text
03-uri-and-mounts/
├── README.md
├── example-04-uri-resolution.mjs
├── example-14-cursor-listing.mjs
├── example-16-capability-inspection.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 4. URI Parsing and Mount Resolution | [`example-04-uri-resolution.mjs`](./example-04-uri-resolution.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 14. Cursor-Based Listing | [`example-14-cursor-listing.mjs`](./example-14-cursor-listing.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 16. Capabilities | [`example-16-capability-inspection.mjs`](./example-16-capability-inspection.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/03-uri-and-mounts/example-04-uri-resolution.mjs
```

```bash
node examples/fs/03-uri-and-mounts/example-14-cursor-listing.mjs
```

```bash
node examples/fs/03-uri-and-mounts/example-16-capability-inspection.mjs
```

Run the directory test:

```bash
node --test examples/fs/03-uri-and-mounts/index.test.mjs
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

Use strict scheme-to-mount validation in production and reject encoded traversal, control characters, and unknown mounts.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
