# 13-policies

Connects RNFS policy checks to application authentication and access decisions without inventing core abilities.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Framework example**
- **Integration example**

### Purpose

Connects RNFS policy checks to application authentication and access decisions without inventing core abilities.

### Level

Enterprise

### Runtime

RawNode framework; Integration example; test

### Prerequisites

RNFS policy rules plus application-authenticated users/roles. Ability names shown are application policy names.

### Directory structure

```text
13-policies/
├── README.md
├── example-22-permissions-policy.mjs
├── example-23-auth-access-integration.mjs
└── index.test.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 22. Permissions and Policy Engine | [`example-22-permissions-policy.mjs`](./example-22-permissions-policy.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |
| 23. Authentication and Access Integration | [`example-23-auth-access-integration.mjs`](./example-23-auth-access-integration.mjs) | Source-verified; Test-verified; Executed in this response; Framework example |

### Run commands

```bash
node examples/fs/13-policies/example-22-permissions-policy.mjs
```

```bash
node examples/fs/13-policies/example-23-auth-access-integration.mjs
```

Run the directory test:

```bash
node --test examples/fs/13-policies/index.test.mjs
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

Use default deny for sensitive mounts and pass authenticated context to every read, write, and metadata operation.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Source-verified, test-verified, and executed successfully in this package build.
