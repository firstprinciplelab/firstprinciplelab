# 04-streaming

Exercises accepted input types, stream-first reads, bounded convenience reads, native ranges, large uploads, deadlines, cancellation, and backpressure.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Exercises accepted input types, stream-first reads, bounded convenience reads, native ranges, large uploads, deadlines, cancellation, and backpressure.

### Level

Advanced

### Runtime

standalone Node.js; test

### Prerequisites

Readable/Writable streams and finite byte limits. The examples create temporary files and local HTTP endpoints only where required.

### Directory structure

```text
04-streaming/
├── README.md
├── example-05-input-types.mjs
├── example-06-stream-first-reading.mjs
├── example-07-bounded-convenience-reads.mjs
├── example-15-range-reads.mjs
├── example-30-large-file-upload.mjs
├── example-36-deadlines-cancellation.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 5. Input Types | [`example-05-input-types.mjs`](./example-05-input-types.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 6. Stream-First Reading | [`example-06-stream-first-reading.mjs`](./example-06-stream-first-reading.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 7. Bounded `getText()` and `getBuffer()` | [`example-07-bounded-convenience-reads.mjs`](./example-07-bounded-convenience-reads.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 15. Range Reads | [`example-15-range-reads.mjs`](./example-15-range-reads.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 30. Large File Upload | [`example-30-large-file-upload.mjs`](./example-30-large-file-upload.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 36. Deadlines and Cancellation | [`example-36-deadlines-cancellation.mjs`](./example-36-deadlines-cancellation.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/04-streaming/example-05-input-types.mjs
```

```bash
node examples/fs/04-streaming/example-06-stream-first-reading.mjs
```

```bash
node examples/fs/04-streaming/example-07-bounded-convenience-reads.mjs
```

```bash
node examples/fs/04-streaming/example-15-range-reads.mjs
```

```bash
node examples/fs/04-streaming/example-30-large-file-upload.mjs
```

```bash
node examples/fs/04-streaming/example-36-deadlines-cancellation.mjs
```

Run the directory test:

```bash
node --test examples/fs/04-streaming/index.test.mjs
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

Prefer streams for large content, preserve pipeline backpressure, propagate `AbortSignal`, and cap every convenience read.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
