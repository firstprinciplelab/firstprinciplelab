# RawNode FS Complete Example Suite

This directory contains the 61 progressive RNFS examples and the two complete application wrappers required by the cookbook. Every executable is ESM, zero-dependency, bounded, cancellation-aware where I/O is involved, and tested with Node’s built-in test runner.

## Run everything

```bash
npm run examples
npm run apps:test
```

## Accuracy

- All 61 numbered examples are **Source-verified**, **Test-verified**, and **Executed in this response**.
- Remote cloud construction/signing is executed offline; real S3, S3-compatible, GCS, Azure, and external WebDAV operations are **External-provider validation required**.
- Multipart testing and the key-rotation workflow are clearly identified application extensions built from current public RNFS APIs.

## Directory index

| Directory | Examples | Level | Purpose |
|---|---:|---|---|
| [`00-api-surface`](./00-api-surface/) | 1 | Basic | Verifies the installed RNFS package surface, public subpaths, compatibility aliases, constructors, error exports, and the versioned zero-dependency contract. |
| [`01-local-quick-start`](./01-local-quick-start/) | 1 | Basic | Provides the first runnable local-storage workflow: initialize, write, stream-read, stat, list, remove, and close. |
| [`02-memory`](./02-memory/) | 1 | Basic | Demonstrates bounded in-memory storage, capacity rejection, and the test-oriented role of the memory driver. |
| [`03-uri-and-mounts`](./03-uri-and-mounts/) | 3 | Intermediate | Explains URI parsing, mount resolution, cursor pagination, strict validation, traversal defenses, and capability discovery. |
| [`04-streaming`](./04-streaming/) | 6 | Advanced | Exercises accepted input types, stream-first reads, bounded convenience reads, native ranges, large uploads, deadlines, cancellation, and backpressure. |
| [`05-storage-manager`](./05-storage-manager/) | 2 | Intermediate | Compares the direct RNFS engine with RawNode’s Storage manager and verifies canonical framework provider integration. |
| [`06-named-disks`](./06-named-disks/) | 3 | Intermediate | Uses default and named disks for fluent file/directory operations while preserving mount roots and visibility boundaries. |
| [`07-tenancy`](./07-tenancy/) | 1 | Advanced | Demonstrates tenant-prefixed and hashed tenant storage without conflating tenant identifiers with object paths. |
| [`08-public-links`](./08-public-links/) | 1 | Production | Creates, inspects, and removes public storage links, including safe copy fallback behavior on hosts that reject symlinks. |
| [`09-http-upload`](./09-http-upload/) | 1 | Production | Implements a bounded streamed HTTP image upload with validation, operation context, metadata, and deterministic cleanup. |
| [`10-http-download`](./10-http-download/) | 1 | Production | Implements authenticated private streaming downloads with ranges, abort propagation, and deterministic response/server cleanup. |
| [`11-metadata`](./11-metadata/) | 2 | Advanced | Creates, revises, retrieves, paginates, and searches bounded RNFS metadata records. |
| [`12-rawmongo`](./12-rawmongo/) | 1 | Enterprise | Uses the current RawMongo metadata adapter and required indexes through a deterministic in-process test client. |
| [`13-policies`](./13-policies/) | 2 | Enterprise | Connects RNFS policy checks to application authentication and access decisions without inventing core abilities. |
| [`14-integrity`](./14-integrity/) | 2 | Production | Demonstrates native conditional writes, cryptographic verification, and the distinction between ETags and content hashes. |
| [`15-encryption`](./15-encryption/) | 2 | Enterprise | Uses the current AES-256-GCM envelope, bounded decrypted reads, key resolution, backward reads, and application-managed key rotation. |
| [`16-presigned`](./16-presigned/) | 2 | Production | Generates verified presigned download and upload requests through drivers that declare presigning capabilities. |
| [`17-multipart`](./17-multipart/) | 1 | Enterprise | Exercises the current multipart engine methods through a public-API application driver extension with bounded part concurrency. |
| [`18-transfer`](./18-transfer/) | 3 | Enterprise | Compares driver-native same-mount copies with streamed cross-driver copies and explicit non-atomic move outcomes. |
| [`19-reconciliation`](./19-reconciliation/) | 2 | Enterprise | Records, inspects, and resolves partial commits while preserving delivery-state semantics. |
| [`20-cloud-drivers`](./20-cloud-drivers/) | 8 | Enterprise | Constructs and validates Local, S3, S3-compatible, GCS, Azure, WebDAV, HTTP/CDN, and network-policy configurations using current drivers. |
| [`21-observability`](./21-observability/) | 7 | Enterprise | Demonstrates immutable operation context, bounded admission, audit, event envelopes, metrics, health, readiness, and execution snapshots. |
| [`22-console`](./22-console/) | 2 | Production | Runs the standalone RNFS CLI and the framework command aliases, including destructive dry-run behavior and finite boot policy. |
| [`23-faker-fixtures`](./23-faker-fixtures/) | 2 | Advanced | Streams deterministic RawNode Faker records and e-commerce assets into RNFS without making Faker a dependency of RNFS Core. |
| [`24-testing`](./24-testing/) | 4 | Production | Shows memory tests, temporary local tests, driver conformance, current testing-helper limitations, and graceful shutdown. |
| [`enterprise-storage-vault`](./enterprise-storage-vault/) | application | Enterprise | Boots the complete encrypted multi-tenant vault and links to its policies, multipart workflow, RawMongo metadata, archival, diagnostics, and tests. |
| [`public-media-library`](./public-media-library/) | application | Production | Boots the complete public product-media application and links to its controllers, middleware, views, assets, routes, tests, and storage service. |

## Shared helpers

`_shared/` contains only cookbook infrastructure: bounded stream collectors, temporary-directory lifecycle, a minimal framework container, fake RawMongo, loopback HTTP helpers, key resolvers, and the multipart application driver used by tests. These are not silently presented as RNFS Core APIs.
