# 16-presigned

Generates verified presigned download and upload requests through drivers that declare presigning capabilities.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Generates verified presigned download and upload requests through drivers that declare presigning capabilities.

### Level

Production

### Runtime

standalone Node.js; external cloud provider; test

### Prerequisites

A driver declaring presign capabilities. Real provider execution additionally needs credentials and network access.

### Directory structure

```text
16-presigned/
├── .env.example
├── README.md
├── example-27-presigned-download.mjs
├── example-28-presigned-upload.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 27. Presigned Downloads | [`example-27-presigned-download.mjs`](./example-27-presigned-download.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 28. Presigned Uploads | [`example-28-presigned-upload.mjs`](./example-28-presigned-upload.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |

### Run commands

```bash
node examples/fs/16-presigned/example-27-presigned-download.mjs
```

```bash
node examples/fs/16-presigned/example-28-presigned-upload.mjs
```

Run the directory test:

```bash
node --test examples/fs/16-presigned/index.test.mjs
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

Use short expirations, least-privilege methods/headers, explicit content limits, and server-side completion verification.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
