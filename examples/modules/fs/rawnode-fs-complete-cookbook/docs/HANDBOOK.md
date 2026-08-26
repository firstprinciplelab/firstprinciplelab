# RawNode FS Complete Handbook

**Runtime audited:** RawNode FS / RNFS `3.0.1`  
**Node requirement:** `>=20.19.0`  
**Module system:** ESM  
**Runtime dependencies:** none  
**Example status:** 61 source-verified, test-verified, and executed examples; two executed complete applications  
**External status:** real S3, S3-compatible, GCS, Azure, and external WebDAV accounts still require deployment-specific validation

This handbook uses the current source in `vendor/rawnode-fs` as its runtime authority. It does not copy Laravel, Flysystem, cloud SDK, or generic filesystem APIs into RNFS.

## 1. Source Audit and Canonical RNFS Runtime Map

### Canonical files

| Responsibility | Canonical runtime file |
|---|---|
| Direct storage engine | `vendor/rawnode-fs/src/fs/RNFS.js` |
| Public module entry | `vendor/rawnode-fs/src/fs/index.js` |
| Framework provider, manager, disks, tenant manager | `vendor/rawnode-fs/src/fs/RNFSServiceProvider.js` |
| Configuration | `vendor/rawnode-fs/config/filesystem.js` |
| URI contract | `vendor/rawnode-fs/src/fs/uri.js` |
| Errors | `vendor/rawnode-fs/src/fs/errors.js` |
| Drivers | `vendor/rawnode-fs/src/fs/drivers/*` |
| Operation execution | `vendor/rawnode-fs/src/fs/operation/*` |
| Metadata | `vendor/rawnode-fs/src/fs/metadata/*` |
| Policy, encryption, network policy | `vendor/rawnode-fs/src/fs/security/*` |
| Audit and metrics | `vendor/rawnode-fs/src/fs/observability/*` |
| Reconciliation | `vendor/rawnode-fs/src/fs/consistency/*` |
| Standalone CLI | `vendor/rawnode-fs/bin/rnfs.js` |
| Type declarations | `vendor/rawnode-fs/types/*` |

### Compatibility files

`src/foundation/providers/RNFSServiceProvider.js` and `src/foundation/providers/FileSystemServiceProvider.js` are compatibility entrypoints. They re-export the canonical module provider from `#fs`; they do not own a second implementation. This prevents the standalone module and framework integration from drifting.

`HttpReadonlyDriver.js` is the one physical implementation. The package exposes both historical import spellings, `HttpReadOnlyDriver.js` and `HttpReadonlyDriver.js`, through package-export aliases. There are no case-only duplicate files, so the package is portable to case-insensitive macOS and Windows filesystems.

### Runtime flow

```text
application / standalone script / console
    → direct RNFS engine or Storage manager
    → named/tenant disk and URI construction
    → operation context + deadline + admission reservation
    → URI, mount, policy, and capability validation
    → driver
    → metadata, encryption, integrity, audit, events, metrics
    → typed result or typed RNFS error
    → deterministic teardown
```

### Canonical decisions

- There is one engine instance per provider.
- There is one Storage manager per provider.
- Framework aliases resolve those same instances.
- Streams are lifecycle-tracked until completion, not merely until a driver returns a stream.
- Cross-driver moves are copy/verify/delete workflows and are not atomic.
- Metadata failure after object mutation is a partial commit, not a normal failure.
- Retry safety depends on delivery state and idempotency, not only an error’s `retryable` flag.

## 2. Public Imports, Exports, Bindings, and Compatibility Aliases

### Package imports

```js
import createRNFS, {
  RNFS,
  RNFSServiceProvider,
  FileSystemServiceProvider,
  Storage,
  Files,
  FileSystem,
  LocalDriver,
  MemoryDriver,
  S3Driver,
  S3CompatibleDriver,
  GCSDriver,
  AzureBlobDriver,
  WebDAVDriver,
  HttpReadOnlyDriver,
  PolicyEngine,
  Metrics,
  AuditLogger,
  MemoryMetadata,
  RawMongoMetadata,
} from 'rawnode-fs';
```

Verified subpaths:

```text
rawnode-fs
rawnode-fs/provider
rawnode-fs/drivers
rawnode-fs/contracts
rawnode-fs/operation
rawnode-fs/metadata
rawnode-fs/security
rawnode-fs/observability
rawnode-fs/consistency
rawnode-fs/http
rawnode-fs/testing
rawnode-fs/config
rawnode-fs/drivers/HttpReadOnlyDriver.js
rawnode-fs/drivers/HttpReadonlyDriver.js
rawnode-fs/package.json
```

### Framework bindings

| Binding or helper | Canonical target |
|---|---|
| `fs`, `rnfs`, `RNFS`, `filesystem`, `FileSystem` | one `RNFS` engine |
| `storage`, `storage.manager`, `Storage`, `files`, `Files` | one `RawNodeStorageManager` |
| `fs.config` | resolved RNFS configuration |
| `fs.health` | health check wrapper |
| `fs.metrics` | snapshot and Prometheus wrapper |
| `fs.capabilities` | capability snapshot wrapper |
| `app.fs()` | engine |
| `app.storage()` | Storage manager |
| `app.disk(name)` | named disk |

The `Storage` and `Files` facades resolve `storage`; the `FileSystem` facade resolves `fs`.

### Direct engine API map

| Category | Current methods |
|---|---|
| Lifecycle | `mount`, `init`, `close` |
| Objects | `read`, `write`, `append`, `copy`, `move`, `remove`, `mkdir`, `exists`, `stat`, `list` |
| Delivery | `presign`, `getBuffer`, `getText` |
| Metadata | `setMetadata`, `getMetadata`, `search` |
| Authorization | `setPermissions`, `getPermissions`, `checkAccess` |
| Multipart | `createMultipart`, `uploadPart`, `completeMultipart`, `abortMultipart` |
| Integrity | `verify` |
| Operations | `capabilities`, `executionSnapshot`, `reconciliationStatus`, `health` |
| Metrics | `snapshotMetrics`, `prometheusMetrics` |

The complete method-to-example map is in [`API_TO_EXAMPLE_INDEX.md`](./API_TO_EXAMPLE_INDEX.md).

## 3. RNFS Engine vs. Storage Manager vs. Disk vs. Tenant Storage

### Direct engine

Use the engine when the caller already has a complete RNFS URI, needs multipart or permission APIs, needs operation inspection, or is implementing infrastructure. Every direct operation uses:

```js
await fs.write(uri, input, options, context);
```

`options` controls the operation; `context` carries request identity, correlation, tenant, cancellation, deadline, and idempotency information.

### Storage manager

The manager adds framework-friendly aliases and disk selection:

```js
const storage = app.storage();
await storage.put('local://local/docs/a.txt', 'hello');
const publicDisk = storage.disk('public');
```

It delegates to the same engine and does not bypass policy, metadata, admission, or observability.

### Named disk

A disk prefixes object paths with its configured mount URI:

```js
const disk = app.disk('private');
await disk.put('users/u1/report.pdf', reportStream, options, context);
```

A disk path is an object path, not an operating-system path.

### Tenant storage

Tenant storage adds a configured tenant prefix before the disk object path:

```js
const tenant = app.storage().forTenant('acme-west', { strategy: 'hashed' });
await tenant.disk('private').put('documents/contract.pdf', stream, options, context);
```

`legacy` preserves the historical sanitized path. `hashed` prevents distinct tenant identifiers from collapsing to the same segment. The authenticated tenant context must be authoritative; never trust an arbitrary request-body tenant ID.

## 4. Environment and Dotenv Layering

RawNode Dotenv loads, from lowest to highest precedence:

```text
.env
    → .env.d/*
    → .env.<environment>
    → .env.local
    → .env.<environment>.local
    → .env.secrets.local
    → process environment
```

The supplied `FAKER_*` keys belong only to RawNode Faker. The `FS_*` and `FILESYSTEM_DISK` keys belong to RNFS/application integration. Cloud credentials and `FS_ENCRYPTION_KEY` belong in `.env.secrets.local`, protected process environment, or a secret-provider binding.

The public-link relationship is:

```text
FS_LINK_STORAGE_SOURCE  real RNFS public-disk directory
FS_LINK_STORAGE_TARGET  browser-serving filesystem target
FS_LINK_STORAGE_URL     HTTP URL prefix
```

A relative symlink stores the path relative to the target parent. Copy fallback is a one-time publication copy, not live synchronization. The full guide is [`ENVIRONMENT.md`](./ENVIRONMENT.md).

## 5. 60-Second Quick Start

**Labels:** Source-verified; Test-verified; Executed in this response; Standalone example.

Create `quick-start.mjs`:

```js
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRNFS } from './vendor/rawnode-fs/src/fs/index.js';

const root = await mkdtemp(path.join(os.tmpdir(), 'rnfs-quick-'));
const fs = createRNFS({
  audit: { enabled: false },
  mounts: { local: { driver: 'local', root, followSymlinks: false } },
});

try {
  await fs.init();
  const written = await fs.write(
    'local://local/docs/hello.txt',
    'hello RawNode FS',
    { contentType: 'text/plain' },
  );
  const text = await fs.getText('local://local/docs/hello.txt', { maxBytes: 1024 });
  console.log({ text, sha256: written.hashes.sha256 });
} finally {
  await fs.close();
  await rm(root, { recursive: true, force: true });
}
```

Run:

```bash
node quick-start.mjs
```

Expected result: `text` is `hello RawNode FS`, `sha256` is 64 hexadecimal characters, the process exits with status `0`, and the temporary directory is removed. The complete tested version is [Example 2](../examples/fs/01-local-quick-start/).

## 6. Standalone Local and Memory Examples

- [Example 2](../examples/fs/01-local-quick-start/) covers local write/read/stat/list/remove with cleanup.
- [Example 3](../examples/fs/02-memory/) covers a finite memory budget and capacity rejection.
- [Example 41](../examples/fs/20-cloud-drivers/example-41-local-production.mjs) covers local fsync, atomic replacement behavior, symlink confinement, and bounded listing.
- [Example 58](../examples/fs/24-testing/example-58-memory-tests.mjs) uses memory storage as a unit-test substrate.
- [Example 59](../examples/fs/24-testing/example-59-temporary-local-tests.mjs) uses `mkdtemp()` for real local behavior.

Local storage is durable only to the degree configured by the driver and host filesystem. The memory driver is never presented as durable.

## 7. URI, Mount, and Capability Examples

The URI contract is:

```text
<scheme>://<mount>/<object-path>
```

Examples:

```text
local://local/docs/readme.txt
memory://memory/cache/session.json
local://public/products/image.jpg
s3://archive/reports/2026.pdf
```

The scheme selects a driver family; the mount selects a configured instance; the object path is driver input. RNFS rejects encoded and double-encoded traversal, null bytes, control characters, excessive path bytes/depth/segment length, unknown mounts, and strict scheme/mount mismatches.

[Example 4](../examples/fs/03-uri-and-mounts/example-04-uri-resolution.mjs) executes valid and invalid cases. [Example 16](../examples/fs/03-uri-and-mounts/example-16-capability-inspection.mjs) inspects versioned capability descriptors instead of guessing what a provider supports.

Current capability names include `read`, `range.read`, `write`, `append`, `remove`, `mkdir`, `stat`, `exists`, `list`, `presign`, `copy`, `move`, multipart sub-capabilities, conditional read/write, native metadata/ACL, checksum, server-side copy, atomic replace, and atomic move.

## 8. Streaming, Backpressure, and Bounded Read Examples

RNFS accepts strings, buffers, typed arrays, async iterables, and readable streams. Strings and buffers are already materialized; iterables and streams remain streaming. The write path tracks transferred bytes, propagates aborts, and relies on stream backpressure rather than unbounded accumulation.

- [Example 5](../examples/fs/04-streaming/example-05-input-types.mjs): input forms.
- [Example 6](../examples/fs/04-streaming/example-06-stream-first-reading.mjs): stream consumption with `pipeline()` and `for await`.
- [Example 7](../examples/fs/04-streaming/example-07-bounded-convenience-reads.mjs): `getText()` and `getBuffer()` with mandatory finite limits.
- [Example 15](../examples/fs/04-streaming/example-15-range-reads.mjs): native byte ranges.
- [Example 30](../examples/fs/04-streaming/example-30-large-file-upload.mjs): generated large stream, bounded memory, and hash verification.
- [Example 36](../examples/fs/04-streaming/example-36-deadlines-cancellation.mjs): queued, active-stream, and HTTP cancellation.

Do not call convenience reads for unknown or large objects. Do not collect upload bodies before validation/admission. When an HTTP client disconnects, abort and destroy the RNFS stream.

## 9. Framework Provider, Facade, and Application Helper Examples

[Example 9](../examples/fs/05-storage-manager/example-09-provider-integration.mjs) boots the canonical provider in a minimal RawNode-compatible application and proves:

```js
app.fs() === app.resolve('fs');
app.storage() === app.resolve('storage');
app.disk('public') === app.storage().disk('public');
```

It also verifies the compatibility aliases and facade resolution. The provider’s lifecycle is `register → init → boot → teardown`. Finite console commands may register services but must not auto-start transports, workers, watchers, or health timers.

## 10. Named Disk and Tenant Examples

[Example 10](../examples/fs/06-named-disks/example-10-named-disks.mjs) uses local/private/public disks. [Example 11](../examples/fs/06-named-disks/example-11-default-disk.mjs) verifies the `FS_DEFAULT_DISK` / `FILESYSTEM_DISK` selection. [Example 12](../examples/fs/07-tenancy/example-12-tenant-storage.mjs) demonstrates legacy and hashed tenant prefixes.

Visibility is mount policy, not an automatic HTTP route. Private objects must flow through an authorized controller or a carefully scoped presigned URL.

## 11. Core File Operation Examples

[Example 13](../examples/fs/06-named-disks/example-13-file-directory-operations.mjs) executes `mkdir`, `write/put`, `read/get`, `append`, `stat`, `exists`, `copy`, `move`, `remove/delete`, and directory cleanup.

Result shapes are driver-defined but normalized RNFS writes add cryptographic hashes and the metadata record. Reads return streams. Lists return bounded pages. Errors are `RNFSError` subclasses or normalized RNFS errors with safe details.

Object storage is not POSIX storage. A provider may emulate directories as prefixes; append and atomic rename may be unsupported. Check capabilities before relying on such behavior.

## 12. Listing, Range, Conditional, and Integrity Examples

- [Example 14](../examples/fs/03-uri-and-mounts/example-14-cursor-listing.mjs) uses finite `limit` and opaque cursor pages.
- [Example 15](../examples/fs/04-streaming/example-15-range-reads.mjs) verifies byte ranges and invalid-range failure.
- [Example 17](../examples/fs/14-integrity/example-17-conditional-writes.mjs) uses create-only and revision/ETag preconditions supported by the driver.
- [Example 18](../examples/fs/14-integrity/example-18-integrity-verification.mjs) computes and verifies SHA-256.

An ETag is opaque provider metadata. Multipart S3 ETags, encrypted-object ETags, and custom gateway ETags are not guaranteed content hashes. Use RNFS SHA-256 metadata or a separately supplied expected SHA-256 for integrity.

## 13. Metadata and RawMongo Examples

The metadata contract supports bounded `upsert`, `getByURI`, `removeByURI`, batch operations, `search`, `searchPage`, `count`, `ensureIndexes`, health, and close. Records have a maximum encoded size and a monotonically checked revision where requested.

- [Example 19](../examples/fs/11-metadata/example-19-metadata-records.mjs): object metadata, custom fields, revisions, and permissions.
- [Example 20](../examples/fs/11-metadata/example-20-metadata-search.mjs): filters, limits, cursors, and bounded scans.
- [Example 21](../examples/fs/12-rawmongo/example-21-rawmongo-metadata.mjs): RawMongo adapter, collection/index contract, and lifecycle.

Production RawMongo deployment requires the included migration/index definitions. Never issue an unbounded metadata query or expose arbitrary filters directly to untrusted callers.

## 14. Policy, Auth, Access, and Permission Examples

RNFS’s `PolicyEngine` evaluates roles and rules against action, resource, authenticated context, attributes, and current metadata. `setPermissions` and `getPermissions` persist object ACL metadata; `checkAccess` evaluates without performing the storage operation.

[Example 22](../examples/fs/13-policies/example-22-permissions-policy.mjs) covers allow/deny, ACLs, ownership, and default effects. [Example 23](../examples/fs/13-policies/example-23-auth-access-integration.mjs) maps a verified application identity/role set into `authContext`.

Application ability names such as `media.upload` or `vault.write` are application policy names. They are not silently claimed as built-in RNFS methods. Sensitive mounts should use default deny, and every metadata read remains policy-authorized.

## 15. Public Storage Link Examples

[Example 24](../examples/fs/08-public-links/example-24-public-storage-link.mjs) creates, inspects, and removes the configured `storage` link using the current link utility. It verifies relative symlinks and a guarded copy fallback.

```text
public/storage                 source
public/assets/images           target
/assets/images                 browser URL prefix
```

Copy fallback is not synchronization. Safe unlink removes only the managed link/target policy permits; it never recursively deletes the source merely because a configuration name matches.

## 16. HTTP Upload and Download Examples

[Example 25](../examples/fs/09-http-upload/) is a complete loopback public-image upload: bounded content length, MIME allowlist, filename/path validation, streamed request body, request correlation, metadata, public URL, and cleanup.

[Example 26](../examples/fs/10-http-download/) is a private download route: authenticate, authorize, stat, range negotiation, stream to the response, abort on disconnect, and close the server/RNFS instance.

Production additions belong at the application boundary: CSRF/token verification, malware/content scanning, per-user quotas, request rate limits, and browser response headers. RNFS Core should not absorb unrelated HTTP policy.

## 17. Presigned and Multipart Examples

[Example 27](../examples/fs/16-presigned/example-27-presigned-download.mjs) generates a short-lived GET URL through a driver declaring `presign`. [Example 28](../examples/fs/16-presigned/example-28-presigned-upload.mjs) covers direct upload constraints and server-side completion verification. Real provider calls remain external validation.

[Example 29](../examples/fs/17-multipart/example-29-multipart-upload.mjs) exercises the exact engine signatures:

```js
const session = await fs.createMultipart(uri, options, context);
const part = await fs.uploadPart(uri, {
  uploadId: session.uploadId,
  partNumber: 1,
  stream,
  contentLength,
}, options, context);
await fs.completeMultipart(uri, { uploadId: session.uploadId, parts: [part] }, options, context);
await fs.abortMultipart(uri, { uploadId: session.uploadId }, options, context);
```

The included multipart driver is an **Application extension**, not RNFS Core. Production multipart requires durable sessions, stale-upload cleanup, bounded concurrency, and provider conformance.

## 18. Transfer, Partial Failure, and Reconciliation Examples

[Example 31](../examples/fs/18-transfer/example-31-same-driver-copy.mjs) verifies driver-native same-mount copy. [Example 32](../examples/fs/18-transfer/example-32-cross-driver-copy.mjs) performs read-stream → write-stream transfer and destination integrity verification.

[Example 33](../examples/fs/18-transfer/example-33-partial-move.mjs) injects a destination-committed/source-delete-failed move. The result/error does not claim atomicity. [Example 34](../examples/fs/19-reconciliation/example-34-reconciliation-workflow.mjs) inspects and resolves the reconciliation record.

A safe cross-provider move is:

```text
copy destination
    → verify destination
    → record state
    → delete source
    → if deletion or metadata/audit finalization fails, reconcile
```

Never blindly retry a write or move when delivery may have reached the provider.

## 19. Encryption and Key Management Examples

[Example 39](../examples/fs/15-encryption/example-39-encryption.mjs) writes and reads an AES-256-GCM whole-object envelope through a 32-byte key resolver. Metadata records the key ID and encryption format. Ciphertext is not treated as plaintext content, and convenience reads remain bounded.

[Example 40](../examples/fs/15-encryption/example-40-key-rotation.mjs) is an **Application extension** that reads with old/new keys, writes new objects under the primary key, and re-encrypts selected objects. It does not pretend that RNFS Core exposes a magical rotation method.

Whole-object encrypted append is rejected because appending a second ciphertext envelope would corrupt the object format. Range semantics for encrypted content depend on the format and are not assumed to be arbitrary plaintext ranges.

## 20. Cloud and Remote Driver Examples

| Driver | Example | Executed scope | External requirement |
|---|---:|---|---|
| Local | 41 | full local behavior | host filesystem policy |
| Native S3 | 42 | config, signing, request construction, offline validation | real bucket/credentials/network |
| S3-compatible families | 43 | provider normalization/endpoints/signing | provider account |
| GCS | 44 | key parsing/signing/config | service account/bucket |
| Azure Blob | 45 | shared-key construction/config | account/container |
| WebDAV | 46 | loopback protocol behavior | external server conformance |
| HTTP/HTTPS/CDN read-only | 47 | loopback read/stat/range/read-only failure | external origin policy |
| Network policy | 48 | HTTP/private/DNS/host/redirect controls | deployment allowlist |

S3-compatible aliases include Spaces, R2, Wasabi, Backblaze B2, Linode, Vultr, Scaleway, MinIO, Ceph/RADOSGW, Garage, SeaweedFS, Oracle/OCI, and Google S3-compatible endpoints. Aliases normalize to current first-party driver factories; they do not load external SDKs.

Production remote storage should disable plain HTTP, default-deny private/reserved addresses, pin authorized DNS results, use zero redirects unless deliberately allowed, cap response/error bodies, redact signed query strings/headers, and use bounded retries only for operations proven safe.

## 21. Events, Audit, Metrics, Health, and Diagnostics

### Event names

| Family | Current events |
|---|---|
| Provider lifecycle | `fs:provider:init`, `fs:disabled`, `fs:booting`, `fs:ready`, `fs:failed`, `fs:closing`, `fs:closed`, `fs:close:failed`, `fs:health`, `fs:error` |
| Operations | `fs:operation:start`, `fs:operation:success`, `fs:operation:error` |
| Objects | `fs:object:written`, `fs:object:removed` |
| Multipart | `fs:multipart:completed`, `fs:multipart:aborted` |
| Consistency | `fs:reconciliation:required` |

Event payloads are versioned and bounded. They include operation/correlation identity and safe object/mount fields; secrets are not intentionally emitted.

- [Example 35](../examples/fs/21-observability/example-35-operation-context.mjs): parent/root/correlation/request/tenant/principal/idempotency fields.
- [Example 37](../examples/fs/21-observability/example-37-admission-control.mjs): finite concurrency, queue count, byte reservations, and rejection.
- [Example 49](../examples/fs/21-observability/example-49-audit.mjs): bounded, redacted, tamper-evident audit chain and verification.
- [Example 50](../examples/fs/21-observability/example-50-events.mjs): current event names and payloads.
- [Example 51](../examples/fs/21-observability/example-51-metrics.mjs): counters, gauges, histograms, Prometheus output, bounded series.
- [Example 52](../examples/fs/21-observability/example-52-health-readiness.mjs): liveness/readiness/probe behavior without leaked test objects.
- [Example 53](../examples/fs/21-observability/example-53-execution-snapshot.mjs): active/queued/recent operations.

Diagnostics endpoints are privileged. Current operation snapshots omit the subject/URI by default but retain fields including `principalId`; protect or redact that endpoint in applications.

## 22. Console Command Examples

### Standalone CLI

[Example 54](../examples/fs/22-console/example-54-standalone-cli.mjs) executes:

```text
rnfs list [uri-or-path] [--limit=100] [--cursor=TOKEN]
rnfs stat <uri-or-path>
rnfs cat <uri-or-path>
rnfs put <local-file> <uri-or-path> [--content-type=TYPE]
rnfs copy <source> <destination>
rnfs move <source> <destination> --apply
rnfs remove <uri-or-path> --apply
rnfs verify <uri-or-path> [--sha256=HEX]
rnfs capabilities [mount]
rnfs doctor
```

Move/remove are dry-run without `--apply`. Signals abort the operation; RNFS closes in `finally`.

### Framework commands

[Example 55](../examples/fs/22-console/example-55-framework-storage-commands.mjs) verifies the current source catalog:

```text
storage:doctor {link}   fs:doctor, rnfs:doctor
storage:link {link}     fs:link, rnfs:link, storage:publish
storage:links {link}    fs:links, rnfs:links, storage:link-status
storage:unlink {link}   fs:unlink, rnfs:unlink
```

Finite storage commands must not start HTTP, WebSocket, TCP, UDP, Unified, workers, watchers, subscribers, or background health heartbeats.

## 23. Faker and RNFS Fixture Examples

[Example 56](../examples/fs/23-faker-fixtures/example-56-faker-export-rnfs.mjs) produces deterministic records lazily, encodes JSONL, and streams them into RNFS. [Example 57](../examples/fs/23-faker-fixtures/example-57-faker-ecommerce-assets.mjs) creates deterministic products plus synthetic asset files and metadata.

Faker owns generation, uniqueness, and generation-stream budgets. RNFS owns storage, admission, integrity, metadata, and lifecycle. The integration is optional and RNFS remains zero-dependency.

## 24. Testing and Failure-Injection Examples

- [Example 58](../examples/fs/24-testing/example-58-memory-tests.mjs): memory storage, errors, metadata, and the current `collectStream` helper limitation.
- [Example 59](../examples/fs/24-testing/example-59-temporary-local-tests.mjs): local POSIX behavior and cleanup.
- [Example 60](../examples/fs/24-testing/example-60-driver-conformance.mjs): custom-driver capability contract and conformance suite.
- [Example 61](../examples/fs/24-testing/example-61-graceful-shutdown.mjs): streams, audit, drivers, metadata, provider, and idempotent close.

### Current source gap: testing helper

The current `collectStream` helper in `rawnode-fs/testing` calls `readStreamBuffer(stream, { maxBytes, signal })`, while the current utility signature is `readStreamBuffer(stream, maxBytes, options)`. The example explicitly asserts the failure and uses `fs.getBuffer(uri, { maxBytes })` as the verified workaround. RNFS Core was not modified merely to make the example convenient.

### Failure injection matrix

| Failure | Example/test | Required behavior |
|---|---|---|
| capacity exhausted | 3, 37 | bounded rejection, no unbounded queue |
| traversal/null/control chars | 4 | security error before driver access |
| convenience-read over limit | 7 | `RNFS_TOO_LARGE` |
| conditional conflict | 17 | `RNFS_PRECONDITION_FAILED` |
| integrity mismatch | 18 | `RNFS_INTEGRITY_FAILED` |
| default deny | 22, 23 | `RNFS_FORBIDDEN` |
| client abort/deadline | 36 | typed abort/deadline with cleanup |
| source deletion after copy fails | 33, 34 | partial commit + reconciliation |
| remote/private network rejected | 48 | security rejection before unsafe request |
| read-only mutation | 47 | `RNFS_READONLY` |
| audit/metadata post-commit failure | vendor tests | committed/partial state surfaced |

## 25. Complete Public Media Library

The complete application is [`applications/public-media-library`](../applications/public-media-library/). Its tree includes the requested controllers, middleware, upload request, storage service, service provider, filesystem config, routes, views, CSS, browser JavaScript, environment file, and three integration tests.

It demonstrates:

```text
public disk
    → safe storage link
    → streamed image upload
    → MIME and size validation
    → metadata + SHA-256
    → deterministic Faker products/assets
    → browser URL generation
    → bounded listing/pagination
    → deletion
    → Auth/Access context
    → audit/metrics
    → graceful shutdown
```

Run:

```bash
node --test applications/public-media-library/tests/*.test.js
node examples/fs/public-media-library/run.mjs
```

The executed package uses temporary local storage and a minimal application container. Production deployment should attach the real RawNode HTTP/router/Auth/Access services while keeping `MediaStorageService` as the application boundary.

## 26. Complete Enterprise Storage Vault

The complete application is [`applications/enterprise-storage-vault`](../applications/enterprise-storage-vault/). It includes tenant-resolution/auth/access middleware, upload validation, upload/download/archive controllers, a storage service, key resolver, provider, event subscriber, doctor command, migration, routes, environment/configuration, and three integration tests.

Executed test profile:

```text
hashed tenant paths
    + multipart-capable memory private mount
    + memory archive mount
    + fake RawMongo metadata client
    + AES-256-GCM keys
    + default-deny policy
```

Production profile is configured for S3 or S3-compatible private storage, RawMongo metadata, secret-layer credentials, private visibility, encryption, strict network policy, audit, metrics, and bounded execution.

Run:

```bash
node --test applications/enterprise-storage-vault/tests/*.test.js
node examples/fs/enterprise-storage-vault/run.mjs
```

The archive method returns `atomic: false`; it verifies the destination before optional source removal. Policy context is passed to data and metadata reads.

## 27. Production Configuration and Deployment

### Required deployment decisions

1. Choose the compatibility profile (`production` for production).
2. Define a default disk and explicit private/public/archive mounts.
3. Set hard operation, byte, path, list, metadata, audit, and network limits.
4. Use default deny for sensitive storage.
5. Bind `fs.keyResolver` before RNFS boot when encryption is enabled.
6. Put credentials in the secret layer.
7. Use durable RawMongo metadata and indexes.
8. Choose durable reconciliation/outbox behavior for cross-system mutations.
9. Protect health/metrics/execution endpoints.
10. Run live provider conformance and disaster-recovery exercises.

### Suggested production baseline

```js
export default {
  enabled: true,
  default: 'private',
  compatibility: { profile: 'production' },
  failFast: true,
  strictConfig: true,
  execution: {
    maxConcurrent: 64,
    maxQueued: 2048,
    maxInFlightBytes: '512mb',
    maxQueuedBytes: '2gb',
    defaultTimeoutMs: 30_000,
    closeTimeoutMs: 10_000,
  },
  policies: { defaultEffect: 'deny', roles: {}, rules: [] },
  metadata: {
    driver: 'rawmongo',
    database: 'rawnode',
    collection: 'rnfs_objects',
    maxSearchLimit: 100,
    maxScan: 100_000,
  },
  encryption: { enabled: true, formatVersion: 1 },
  audit: { enabled: true, overflow: 'reject', failurePolicy: 'error', fsync: true },
  network: {
    allowHttp: false,
    allowPrivateNetworks: false,
    allowedHosts: ['storage.example.com'],
    maxRedirects: 0,
  },
  tenancy: { enabled: true, prefix: 'tenants', pathStrategy: 'hashed' },
  mounts: {
    private: {
      driver: 's3',
      bucket: process.env.AWS_BUCKET,
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken: process.env.AWS_SESSION_TOKEN,
      },
      visibility: 'private',
      required: true,
    },
  },
};
```

### Graceful shutdown

Stop accepting new application traffic, abort/drain in-flight requests according to policy, close HTTP transports, then close RNFS so streams, executor, drivers, metadata, audit, and timers terminate. Do not pass an already-aborted process signal into teardown if that would cancel cleanup itself.

### Cluster/process managers

RNFS is process-local unless a component is backed by shared storage. PM2/cluster workers may share cloud/local storage but do not automatically share memory metadata, memory reconciliation, or memory quotas. Use durable shared adapters where cross-worker consistency matters.

## 28. API-to-Example Index

The complete index is [`API_TO_EXAMPLE_INDEX.md`](./API_TO_EXAMPLE_INDEX.md). It maps every current public engine method, every manager method, every named-disk method, tenant storage, package subpaths, aliases, drivers, and cross-cutting contract to executed examples.

Coverage is enforced by `tests/api-index.test.mjs`; adding a public method without an example mapping fails validation.

## 29. Validation Status and External Requirements

### Executed successfully

- 61 progressive examples, grouped into 25 test suites.
- Two complete application wrappers.
- Six complete application integration tests.
- 43 upstream RNFS behavioral tests.
- Source syntax/import/export/zero-dependency/portable-path checks.
- Package subpath imports and compatibility aliases.
- Environment secret scan and documentation structure checks.
- Benchmark harness and manifest generation.

### External-provider validation required

- Native S3 against the selected region/bucket/IAM policy.
- Each S3-compatible provider used in production.
- GCS service account, bucket policy, generation preconditions, and network.
- Azure account/container/Shared Key behavior.
- External WebDAV implementation quirks, locks, ranges, and XML limits.
- Production RawMongo topology, indexes, durability, failover, and backups.
- Production Auth/Access identity sources.
- Production key-management service and rotation runbook.

### Known source limitations reported, not hidden

1. `rawnode-fs/testing` `collectStream` currently passes its bound incorrectly; Example 58 documents the verified workaround.
2. Execution snapshots can include `principalId`; applications must protect/redact diagnostics.
3. A nested cross-driver partial failure can retain an outer operation delivery value such as `executing` even though the typed error and reconciliation record correctly report a partial commit. Retry decisions must prioritize the typed partial-commit contract and reconciliation data.
4. The broader framework package previously contained an invalid-looking `#fs/*` wildcard target. The stable `#fs` root and package subpaths are the preferred imports until that framework map is corrected.
5. Real cloud examples are not mislabeled as live-tested.

The generated report is [`VALIDATION.md`](./VALIDATION.md).

## 30. Final Usage Checklist

- [ ] Use Node.js `>=20.19.0` and ESM.
- [ ] Import from verified root/subpaths only.
- [ ] Register the canonical module provider once.
- [ ] Choose engine, manager, disk, or tenant layer intentionally.
- [ ] Use RNFS URIs, not operating-system paths, at the engine boundary.
- [ ] Configure strict mounts and byte/path/list/query limits.
- [ ] Stream large content and preserve backpressure.
- [ ] Propagate `AbortSignal` and deadlines.
- [ ] Bound every `getText`, `getBuffer`, list, and metadata search.
- [ ] Check capabilities before range, append, presign, multipart, native copy, or atomic assumptions.
- [ ] Treat ETags as opaque.
- [ ] Use conditional writes/idempotency where mutations may be retried.
- [ ] Use default-deny policy for private data.
- [ ] Derive tenant identity from authenticated context.
- [ ] Keep cloud credentials and encryption keys in a secret layer.
- [ ] Use a key resolver and key IDs for encrypted objects.
- [ ] Never append to whole-object encrypted envelopes.
- [ ] Verify cross-provider copies before deleting sources.
- [ ] Reconcile every partial commit and ambiguous outcome.
- [ ] Keep audit, metric cardinality, execution history, and event payloads bounded.
- [ ] Protect diagnostics endpoints.
- [ ] Ensure health probes are side-effect free or clean up probe objects.
- [ ] Run memory, local, failure-injection, conformance, and active-handle tests.
- [ ] Run live provider validation separately with least-privilege test resources.
- [ ] Close RNFS, drivers, streams, metadata clients, audit writers, timers, and servers deterministically.
- [ ] Verify the distribution manifest and checksums before installation.
