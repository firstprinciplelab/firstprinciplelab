# 23-faker-fixtures

Streams deterministic RawNode Faker records and e-commerce assets into RNFS without making Faker a dependency of RNFS Core.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**
- **Integration example**

### Purpose

Streams deterministic RawNode Faker records and e-commerce assets into RNFS without making Faker a dependency of RNFS Core.

### Level

Advanced

### Runtime

Integration example; standalone Node.js; test

### Prerequisites

RawNode Faker configured independently from RNFS. Deterministic seeds are development/test inputs, not storage credentials.

### Directory structure

```text
23-faker-fixtures/
├── .env.example
├── README.md
├── example-56-faker-export-rnfs.mjs
├── example-57-faker-ecommerce-assets.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 56. Faker Fixture Export to RNFS | [`example-56-faker-export-rnfs.mjs`](./example-56-faker-export-rnfs.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 57. Faker E-Commerce Asset Fixtures | [`example-57-faker-ecommerce-assets.mjs`](./example-57-faker-ecommerce-assets.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/23-faker-fixtures/example-56-faker-export-rnfs.mjs
```

```bash
node examples/fs/23-faker-fixtures/example-57-faker-ecommerce-assets.mjs
```

Run the directory test:

```bash
node --test examples/fs/23-faker-fixtures/index.test.mjs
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

Keep Faker optional and outside RNFS Core. Never use synthetic fixtures as production identities or secrets.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
