# 20-cloud-drivers

Constructs and validates Local, S3, S3-compatible, GCS, Azure, WebDAV, HTTP/CDN, and network-policy configurations using current drivers.

## Accuracy labels

- **Source-verified**
- **Test-verified**
- **Executed in this response**
- **Standalone example**
- **External-provider validation required**

### Purpose

Constructs and validates Local, S3, S3-compatible, GCS, Azure, WebDAV, HTTP/CDN, and network-policy configurations using current drivers.

### Level

Enterprise

### Runtime

standalone Node.js; external cloud provider; test

### Prerequisites

Provider-specific bucket/container/endpoint settings. Real remote calls require secret-layer credentials and explicit host policy.

### Directory structure

```text
20-cloud-drivers/
├── .env.example
├── README.md
├── example-41-local-production.mjs
├── example-42-s3-driver.mjs
├── example-43-s3-compatible-providers.mjs
├── example-44-gcs-driver.mjs
├── example-45-azure-blob.mjs
├── example-46-webdav.mjs
├── example-47-http-cdn-readonly.mjs
├── example-48-network-policy.mjs
├── index.test.mjs
└── live-s3-workflow.mjs
```

### Complete source

Every source file is complete in this directory. The package also reproduces each file verbatim in [`docs/FILE-PRESENTATION.md`](../../../docs/FILE-PRESENTATION.md) using the required Anchor / Action / Payload format.

| Example | Source | Accuracy |
|---:|---|---|
| 41. Local Driver Production Behavior | [`example-41-local-production.mjs`](./example-41-local-production.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 42. S3 Driver | [`example-42-s3-driver.mjs`](./example-42-s3-driver.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 43. S3-Compatible Providers | [`example-43-s3-compatible-providers.mjs`](./example-43-s3-compatible-providers.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 44. GCS | [`example-44-gcs-driver.mjs`](./example-44-gcs-driver.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 45. Azure Blob | [`example-45-azure-blob.mjs`](./example-45-azure-blob.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 46. WebDAV | [`example-46-webdav.mjs`](./example-46-webdav.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example; External-provider validation required |
| 47. HTTP/CDN Read-Only Driver | [`example-47-http-cdn-readonly.mjs`](./example-47-http-cdn-readonly.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |
| 48. Network Policy | [`example-48-network-policy.mjs`](./example-48-network-policy.mjs) | Source-verified; Test-verified; Executed in this response; Standalone example |

### Run commands

```bash
node examples/fs/20-cloud-drivers/example-41-local-production.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-42-s3-driver.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-43-s3-compatible-providers.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-44-gcs-driver.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-45-azure-blob.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-46-webdav.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-47-http-cdn-readonly.mjs
```

```bash
node examples/fs/20-cloud-drivers/example-48-network-policy.mjs
```

Run the directory test:

```bash
node --test examples/fs/20-cloud-drivers/index.test.mjs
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

Keep credentials in a higher-precedence secret layer, disable plain HTTP, restrict hosts, validate DNS results, and run live provider conformance before production.

### Test

[`index.test.mjs`](./index.test.mjs) uses Node’s built-in `node:test`. No third-party test runner is required.

### Validation status

Offline construction, signing, parsing, WebDAV/HTTP loopback behavior, network policy, and cleanup were executed successfully. Real S3, S3-compatible, GCS, Azure, and external WebDAV accounts remain **External-provider validation required**.
