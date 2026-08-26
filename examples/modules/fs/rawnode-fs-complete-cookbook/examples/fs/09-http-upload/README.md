# 09-http-upload

Implements a bounded streamed HTTP image upload with validation, operation context, metadata, and deterministic cleanup.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Implements a bounded streamed HTTP image upload with validation, operation context, metadata, and deterministic cleanup.

### Level

Production

### Runtime

HTTP server; standalone Node.js; test

### Prerequisites

A local loopback port, bounded request bodies, allowed MIME types, and an RNFS public disk.

### Directory structure

```text
09-http-upload/
├── .env.example
├── README.md
├── browser.mjs
├── example-25-public-image-upload.mjs
├── form.rnv
├── index.test.mjs
└── upload-server.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 25. Public Image Upload | [`example-25-public-image-upload.mjs`](./example-25-public-image-upload.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/09-http-upload/example-25-public-image-upload.mjs
```

Run the directory test:

```bash
node --test examples/fs/09-http-upload/index.test.mjs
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

Enforce request limits before storage admission, validate MIME independently of filenames, and use idempotency/conditional writes where applicable.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
