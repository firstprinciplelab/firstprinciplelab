# 07-tenancy

Demonstrates tenant-prefixed and hashed tenant storage without conflating tenant identifiers with object paths.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Framework example**

### Purpose

Demonstrates tenant-prefixed and hashed tenant storage without conflating tenant identifiers with object paths.

### Level

Advanced

### Runtime

RawNode framework; test

### Prerequisites

Tenancy enabled, a stable tenant ID, and an explicit prefix or hashed path strategy.

### Directory structure

```text
07-tenancy/
├── README.md
├── example-12-tenant-storage.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 12. Tenant-Scoped Storage | [`example-12-tenant-storage.mjs`](./example-12-tenant-storage.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |

### Run commands

```bash
node examples/fs/07-tenancy/example-12-tenant-storage.mjs
```

Run the directory test:

```bash
node --test examples/fs/07-tenancy/index.test.mjs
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

Derive tenant scope from authenticated request context, not untrusted request body fields.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
