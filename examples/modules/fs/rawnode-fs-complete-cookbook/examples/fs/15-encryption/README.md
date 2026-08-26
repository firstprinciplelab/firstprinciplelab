# 15-encryption

Uses the current AES-256-GCM envelope, bounded decrypted reads, key resolution, backward reads, and application-managed key rotation.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**

### Purpose

Uses the current AES-256-GCM envelope, bounded decrypted reads, key resolution, backward reads, and application-managed key rotation.

### Level

Enterprise

### Runtime

standalone Node.js; test

### Prerequisites

A 32-byte key returned by `fs.keyResolver`; production key material must come from a secret layer or external secret provider.

### Directory structure

```text
15-encryption/
├── .env.example
├── README.md
├── example-39-encryption.mjs
├── example-40-key-rotation.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 39. Encryption | [`example-39-encryption.mjs`](./example-39-encryption.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 40. Key Rotation | [`example-40-key-rotation.mjs`](./example-40-key-rotation.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; Application extension |

### Run commands

```bash
node examples/fs/15-encryption/example-39-encryption.mjs
```

```bash
node examples/fs/15-encryption/example-40-key-rotation.mjs
```

Run the directory test:

```bash
node --test examples/fs/15-encryption/index.test.mjs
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

Use key IDs and a resolver, rotate through read-old/write-new policy, and never append to whole-object encrypted envelopes.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
