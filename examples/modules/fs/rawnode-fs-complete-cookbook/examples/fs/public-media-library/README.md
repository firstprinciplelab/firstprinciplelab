# public-media-library

Boots the complete public product-media application and links to its controllers, middleware, views, assets, routes, tests, and storage service.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Framework example**

### Purpose

Boots the complete public product-media application and links to its controllers, middleware, views, assets, routes, tests, and storage service.

### Level

Production

### Runtime

RawNode framework; HTTP server; test

### Prerequisites

The complete application under `applications/public-media-library`; the wrapper uses a temporary root and no cloud account.

### Directory structure

```text
public-media-library/
├── .env.example
├── README.md
├── index.test.mjs
└── run.mjs
```

### Complete source

The complete application source is under [`applications/public-media-library`](../../../applications/public-media-library). This wrapper contains a runnable boot/shutdown program, a `node:test` smoke test, and its safe environment example. Every application file is also reproduced in `docs/FILE-PRESENTATION.md`.

### Run commands

Run the directory test:

```bash
node --test examples/fs/public-media-library/index.test.mjs
```

Run the wrapper:

```bash
node examples/fs/public-media-library/run.mjs
```

### Expected result

The wrapper prints `{ "ok": true, "application": "public-media-library" }` plus verified boot metadata, then closes every owned resource. The complete application test suite is run by `npm run apps:test`.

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

Use a production HTTP router, real Auth/Access bindings, virus/content scanning as an application concern, and a durable metadata/audit backend.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

The wrapper and the complete application integration tests were executed successfully. Production cloud, database, identity, and key-management infrastructure remain deployment-specific external requirements.
