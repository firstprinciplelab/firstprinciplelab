# 22-console

Runs the standalone RNFS CLI and the framework command aliases, including destructive dry-run behavior and finite boot policy.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Framework example**

### Purpose

Runs the standalone RNFS CLI and the framework command aliases, including destructive dry-run behavior and finite boot policy.

### Level

Production

### Runtime

console; RawNode framework; test

### Prerequisites

Node.js, the included `bin/rnfs.js`, and the RawNode console-compatible mini application for framework commands.

### Directory structure

```text
22-console/
├── .env.example
├── README.md
├── example-54-standalone-cli.mjs
├── example-55-framework-storage-commands.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 54. Standalone `rnfs` CLI | [`example-54-standalone-cli.mjs`](./example-54-standalone-cli.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |
| 55. Framework Storage Commands | [`example-55-framework-storage-commands.mjs`](./example-55-framework-storage-commands.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |

### Run commands

```bash
node examples/fs/22-console/example-54-standalone-cli.mjs
```

```bash
node examples/fs/22-console/example-55-framework-storage-commands.mjs
```

Run the directory test:

```bash
node --test examples/fs/22-console/index.test.mjs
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

Finite commands must not start transports, workers, watchers, or heartbeats; destructive commands require explicit apply/confirmation.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
