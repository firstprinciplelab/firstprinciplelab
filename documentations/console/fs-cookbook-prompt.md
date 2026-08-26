

You are the Lead Architect, Principal Maintainer, and Documentation Author for **RawNode FS**, also known as **RNFS**.

Using the **latest uploaded source code as the sole source of truth**, create the definitive RawNode FS usage guide, examples suite, cookbook, integration handbook, and production deployment guide—from the smallest standalone local-file example to a complete enterprise, multi-tenant, multi-provider storage platform.

The primary authoritative files are:

* `rawnode-src-fs-full-code(11).txt`
* `filesystem(7).js`
* `RNFSServiceProvider(8).js`
* `FileSystemServiceProvider(1).js`
* `rawnode-src-foundation-full-code(50).txt`
* the current framework `package.json`
* the current Console source and command catalog
* all current RNFS tests, contracts, capability matrices, type declarations, migrations, examples, and documentation
* `rawnode-src-faker-full-code.txt` only where Faker integration is demonstrated
* the current RawMongo, Events, Auth, Access, Cache, Config, Dotenv, Logger, Validator, MIME, HTTP, View, and Test modules where their real APIs are needed

Do not rely on older uploads, generic Node.js filesystem advice, remembered APIs, Laravel/Flysystem APIs, or cloud SDK conventions.

Every import, method, constructor, option, event, error code, return shape, binding, driver alias, capability, configuration key, environment variable, and console command must be verified against the latest source.

# Primary Objective

Produce complete usage examples for all major RNFS layers:

```text
RNFS Engine
    Direct URI-based storage operations
    Full operation context
    Capabilities
    Integrity
    Multipart
    Permissions
    Metadata
    Reconciliation

RawNode Storage Manager
    Default disk
    Named disks
    Fluent aliases
    Tenant-scoped storage
    Framework application helpers

RNFS Drivers
    Local
    Memory
    S3
    S3-compatible providers
    GCS
    Azure Blob
    WebDAV
    HTTP/CDN read-only storage
    Every other driver verified in the latest source

Framework Integration
    Service provider
    Facades
    Console commands
    HTTP delivery
    Auth and Access
    Events
    Metrics
    Health
    Audit
    Configuration

Production Operations
    Streaming
    Backpressure
    Deadlines
    Cancellation
    Admission control
    Partial failures
    Reconciliation
    Encryption
    Key resolution
    Multi-tenancy
    Cloud credentials
    Graceful shutdown

Optional Integrations
    Faker fixture generation
    RawMongo metadata
    RawNode Cache
    RawNode Events
    Public storage links
```

The final result must work as both:

1. a progressive learning guide for developers new to RNFS; and
2. a production operations handbook for architects deploying RNFS at enterprise scale.

Do not merely enumerate APIs. Create complete, runnable examples demonstrating how the APIs work together.

# Environment Context

Use this existing development environment module as an authoritative input:

```dotenv
# =============================================================================
# Faker and filesystem integration
# =============================================================================
# Shared defaults. Higher-precedence environment/local/secret layers may
# override these values according to the RawNode dotenv source plan.

# -----------------------------------------------------------------------------
# Faker / Seed Data
# -----------------------------------------------------------------------------

FAKER_LOCALE=en
FAKER_FALLBACK_LOCALE=en
FAKER_SEED=mama-africa-dev-fixtures
FAKER_MODE=deterministic
FAKER_ALLOW_SENSITIVE=false
FAKER_SYNTHETIC_MARKERS=true

FAKER_CACHE_MAX_ITEMS=1000
FAKER_CACHE_MAX_BYTES=16777216
FAKER_CACHE_TTL_MS=0
FAKER_MEMO_PREFIX=rawnode:faker:memo:

FAKER_UNIQUE_DRIVER=memory
FAKER_UNIQUE_PREFIX=rawnode:faker:unique:
FAKER_UNIQUE_TTL_MS=86400000
FAKER_UNIQUE_MAX_RETRIES=100
FAKER_UNIQUE_MAX_ITEMS=1000000

FAKER_METRICS=true
FAKER_METRICS_PREFIX=rawnode_faker
FAKER_SLOW_MS=25
FAKER_EVENT_HISTORY=100

FAKER_STREAM_HIGH_WATER_MARK=16
FAKER_STREAM_BUDGET_MS=4
FAKER_STREAM_MAX_PER_SLICE=1000

FS_LINK_STORAGE_ENABLED=true
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
FS_LINK_STRATEGY=symlink
FS_LINK_RELATIVE=true
FS_LINK_COPY_ON_UNSUPPORTED=true
FS_LINK_CREATE_SOURCE=true
```

Explain exactly:

* which values belong to Faker;
* which values belong to RNFS;
* how RawNode Dotenv precedence affects them;
* why secret cloud credentials must be placed in a higher-precedence secret layer;
* how `FS_LINK_STORAGE_SOURCE`, `FS_LINK_STORAGE_TARGET`, and `FS_LINK_STORAGE_URL` relate;
* what relative symlink mode does;
* when copy fallback is used;
* why copy fallback is not live synchronization;
* how to diagnose, create, inspect, and remove the link safely;
* how Faker can generate deterministic storage fixtures without becoming a dependency of RNFS.

Do not merge the Faker runtime into RNFS Core.

# Non-Negotiable Constraints

All examples must:

* use modern ESM;
* use primitive Node.js and current RawNode modules only;
* introduce no npm dependencies;
* preserve RNFS’s zero-dependency contract;
* use asynchronous filesystem APIs;
* use streams for large content;
* preserve backpressure;
* propagate `AbortSignal`;
* use bounded memory;
* close resources deterministically;
* use current public imports and framework aliases;
* distinguish development from production settings;
* avoid exposing secrets;
* avoid unbounded object listing;
* avoid unbounded metadata queries;
* avoid buffering large files unnecessarily;
* avoid treating object storage as POSIX storage;
* avoid claiming cross-provider moves are atomic;
* avoid assuming ETags are content hashes;
* avoid retrying ambiguous writes blindly;
* avoid presenting unexecuted cloud examples as verified;
* avoid inventing methods that do not exist;
* avoid modifying RNFS Core merely to make an example convenient.

Do not add:

* AWS SDK;
* Google Cloud SDK;
* Azure SDK;
* Axios;
* WebDAV packages;
* XML packages;
* MIME packages;
* retry packages;
* upload packages;
* glob packages;
* testing packages;
* third-party stream utilities.

# Source Canonicalization

The uploaded files may contain:

* canonical implementations;
* compatibility re-exports;
* previous provider copies;
* earlier enterprise overlays;
* legacy examples;
* old contracts;
* copied configuration files;
* transitional APIs.

Before writing examples, determine the canonical runtime through:

1. package exports;
2. package imports;
3. `src/fs/index.js`;
4. the current `RNFSServiceProvider`;
5. the Foundation compatibility providers;
6. framework bindings;
7. application helpers;
8. current tests;
9. current compatibility manifest;
10. current capability matrix;
11. current Console command catalog.

Classify every important source as:

| Classification       | Meaning                                        |
| -------------------- | ---------------------------------------------- |
| Preferred public API | Use in normal application examples             |
| Framework API        | Use when RNFS is resolved through RawNode      |
| Standalone API       | Use outside the full framework                 |
| Compatibility alias  | Supported but not the canonical implementation |
| Testing API          | Use only in tests and examples                 |
| Internal API         | Do not recommend to application developers     |
| Legacy API           | Document only for migration                    |
| Inactive copy        | Do not use                                     |

The guide must clearly establish that Foundation compatibility providers delegate to the canonical RNFS provider rather than representing separate storage engines.

# Required API Map

Before the first example, produce a verified API matrix:

| Symbol or surface | Canonical import | Runtime | Purpose | Stability |
| ----------------- | ---------------- | ------- | ------- | --------- |

Include at least:

* `RNFS`
* `createRNFS`
* `RNFSServiceProvider`
* `FileSystemServiceProvider`
* `RawNodeStorageManager`
* `RawNodeStorageDisk`
* `RawNodeTenantStorageManager`
* `Storage`
* `Files`
* `FileSystem`
* `LocalDriver`
* `MemoryDriver`
* every current cloud and remote driver
* `BaseDriver`
* `StorageCapability`
* `OperationContext`
* `OperationDeadline`
* `OperationExecutor`
* `AdmissionController`
* `DeliveryState`
* `PolicyEngine`
* `NetworkPolicy`
* `MemoryMetadata`
* `RawMongoMetadata`
* `ReconciliationRegistry`
* `Metrics`
* `AuditLogger`
* every current testing export
* every current package subpath

Identify the correct import forms for:

```js
import {
  createRNFS,
  RNFS,
} from '#fs';
```

framework aliases, published package imports, and package subpaths.

The example above is illustrative. Use it only if verified against the current package import map.

# RNFS Layers That Must Be Explained

## Direct RNFS engine

Use this layer when the developer needs:

* explicit storage URIs;
* complete operation options;
* multipart operations;
* permissions;
* capability inspection;
* operation snapshots;
* reconciliation state;
* low-level metrics.

Demonstrate every current public engine method, including:

```text
mount
init
close
read
write
append
copy
move
remove
mkdir
exists
stat
list
presign
setMetadata
getMetadata
search
setPermissions
getPermissions
checkAccess
createMultipart
uploadPart
completeMultipart
abortMultipart
verify
getBuffer
getText
capabilities
snapshotMetrics
prometheusMetrics
executionSnapshot
reconciliationStatus
health
```

Verify the exact signatures before writing examples.

## Storage manager

Use this layer for framework-friendly, Laravel-like storage access.

Demonstrate:

```js
const storage = app.storage();
const disk = storage.disk('public');
```

and every public manager method found in the current source.

## Named disk

Demonstrate concise operations such as:

```js
await app.disk('public').put('products/image.jpg', stream);
```

Explain how a disk turns object paths into RNFS URIs.

## Tenant storage

Demonstrate:

```js
const tenantStorage = app
  .storage()
  .forTenant(tenantId)
  .disk('private');
```

Explain the current tenant path strategy, compatibility behavior, hashed production strategy, and collision protection.

## Facades and aliases

Explain the difference between:

```text
app.fs()
app.storage()
app.disk(name)

Storage
Files
FileSystem

fs
rnfs
RNFS
filesystem
storage
storage.manager
```

Show which aliases resolve to the raw engine and which resolve to the Storage manager.

# URI Contract

Document the current URI format:

```text
<scheme>://<mount>/<object-path>
```

Use examples such as:

```text
local://local/docs/readme.txt
memory://memory/cache/session.json
local://public/products/image.jpg
s3://archive/reports/2026.pdf
```

Verify the actual scheme used by each mount.

Explain:

* scheme;
* mount name;
* object path;
* path normalization;
* encoded traversal protection;
* double-encoded traversal protection;
* null-byte rejection;
* control-character rejection;
* slash normalization;
* compatibility-profile behavior;
* strict scheme-to-mount validation.

Do not conflate a local operating-system path with an RNFS URI.

# Example Accuracy Labels

Label every example with one of:

* **Source-verified** — the API exists in the latest source.
* **Test-verified** — current automated tests cover the behavior.
* **Executed in this response** — actually run successfully.
* **Standalone example** — runs with RNFS alone.
* **Framework example** — requires the RawNode application container.
* **Integration example** — requires another RawNode module.
* **External-provider validation required** — requires real cloud credentials or infrastructure.
* **Compatibility example** — valid but not preferred.
* **Application extension** — built from public APIs but not part of RNFS Core.

Never label an example as tested unless it was actually executed or is covered by an identified current test.

# Required Format for Every Example

Each example must contain:

### Purpose

What the example demonstrates.

### Level

One of:

* Basic
* Intermediate
* Advanced
* Production
* Enterprise

### Runtime

One or more of:

* standalone Node.js;
* RawNode framework;
* HTTP server;
* console;
* test;
* external cloud provider.

### Prerequisites

Required:

* mounts;
* directories;
* environment variables;
* providers;
* credentials;
* migrations;
* links;
* application bindings.

### Directory structure

Show every file used.

### Complete source

Provide the complete content of every file.

### Run commands

Provide exact commands.

### Expected result

Show:

* return shape;
* created object;
* output stream;
* command output;
* URL;
* health state;
* metric;
* event;
* error.

### Execution path

Explain:

```text
application helper
    → Storage manager
    → disk
    → URI
    → RNFS operation pipeline
    → driver
    → metadata
    → audit/events/metrics
```

### Failure behavior

Explain errors, cancellation, deadlines, partial commits, retries, and cleanup.

### Cleanup

Close RNFS, streams, HTTP servers, metadata clients, timers, and temporary directories.

### Production notes

Explain what differs in production.

### Test

Provide a corresponding `node:test` test whenever practical.

# Progressive Example Ladder

Create the following examples in order.

## Example 1 — Public API and Package Exports

Verify all documented imports.

Show:

* root import;
* operation subpath;
* metadata subpath;
* security subpath;
* observability subpath;
* consistency subpath;
* HTTP subpath;
* testing subpath;
* config subpath.

Assert that every documented symbol exists.

## Example 2 — 60-Second Local Quick Start

Create the smallest complete standalone example:

```js
import {
  createRNFS,
} from '#fs';
```

Configure one temporary local mount.

Demonstrate:

* `init()`;
* write a string;
* read as a stream;
* collect the small stream safely;
* stat;
* list;
* remove;
* close.

Use a temporary directory and clean it afterward.

## Example 3 — Memory Driver

Create a no-disk example using the memory driver.

Demonstrate:

* byte capacity;
* write;
* read;
* exists;
* list;
* remove;
* capacity error;
* cleanup.

Use this example as the basis for later unit tests.

## Example 4 — URI Parsing and Mount Resolution

Demonstrate valid and invalid URIs.

Include tests for:

* valid local URI;
* valid memory URI;
* nested path;
* traversal;
* encoded traversal;
* double-encoded traversal;
* null byte;
* control character;
* unknown mount;
* scheme mismatch under strict profile.

## Example 5 — Input Types

Demonstrate writing:

* string;
* `Buffer`;
* `Uint8Array`;
* Node `Readable`;
* `AsyncIterable`;
* another RNFS read stream.

Explain which forms are buffered and which remain streaming.

## Example 6 — Stream-First Reading

Show:

```js
const stream = await fs.read(uri);
await pipeline(stream, destination);
```

Demonstrate:

* backpressure;
* slow destination;
* cancellation;
* source failure;
* destination failure;
* cleanup.

## Example 7 — Bounded `getText()` and `getBuffer()`

Demonstrate safe small-object convenience reads.

Always provide explicit byte limits where the API supports or requires them.

Show the error returned when the object exceeds the configured maximum.

Explain why these methods should not be used for unbounded large files.

## Example 8 — Raw Engine vs. Storage Manager

Create equivalent examples using:

```js
await app.fs().write(
  'local://local/docs/a.txt',
  'hello',
);
```

and:

```js
await app
  .disk('local')
  .put('docs/a.txt', 'hello');
```

Explain when each layer is preferable.

## Example 9 — Framework Provider Integration

Show:

* provider registration;
* configuration resolution;
* engine aliases;
* manager aliases;
* application helpers;
* provider boot;
* health;
* teardown.

Prove that all engine aliases resolve to one engine and all manager aliases resolve to one Storage manager.

## Example 10 — Named Disks

Configure:

* `local`;
* `public`;
* `private`;
* `memory`.

Demonstrate reading and writing through each disk.

Explain visibility and storage roots.

## Example 11 — Default Disk

Demonstrate:

```js
await app.disk().put('notes/a.txt', 'hello');
```

Show how `FS_DEFAULT_DISK` and `FILESYSTEM_DISK` affect selection.

## Example 12 — Tenant-Scoped Storage

Create two tenant stores.

Demonstrate:

* isolated paths;
* the same logical object path in two tenants;
* hashed namespace behavior;
* no collision for identifiers that normalize similarly;
* tenant context in metadata;
* policy enforcement;
* cross-tenant access denial.

## Example 13 — File and Directory Operations

Demonstrate:

* `mkdir`;
* `write`;
* `append`;
* `exists`;
* `stat`;
* `list`;
* `copy`;
* `move`;
* `remove`.

Clearly explain which operations differ on object stores.

## Example 14 — Cursor-Based Listing

Create enough objects to require pagination.

Demonstrate:

* `limit`;
* cursor;
* `nextCursor`;
* `truncated`;
* delimiter or prefix behavior where supported;
* stable iteration;
* aborting midway.

Do not load every object into memory.

## Example 15 — Range Reads

Use a driver that supports native range reads.

Demonstrate:

* byte start/end;
* open-ended ranges where supported;
* invalid range;
* response metadata;
* streaming the range;
* capability check before execution.

## Example 16 — Capabilities

Show:

```js
const capabilities = fs.capabilities('local');
```

Explain:

* driver;
* read-only state;
* native capability;
* emulated capability where represented;
* atomicity;
* range support;
* conditional support;
* multipart support.

Build a driver comparison table from actual runtime descriptors.

## Example 17 — Conditional Writes

Where supported, demonstrate:

* `ifMatch`;
* `ifNoneMatch`;
* create-only behavior;
* stale ETag conflict;
* conditional delete;
* unsupported-driver behavior.

Do not emulate an atomic precondition with unsafe check-then-write code.

## Example 18 — Integrity and Verification

Write an object with hashing enabled.

Demonstrate:

* SHA-256 result;
* metadata hash;
* `verify()`;
* expected checksum;
* corrupted-object failure;
* verification after copy.

Explain why ETag must not automatically be treated as SHA-256 or MD5.

## Example 19 — Metadata

Demonstrate:

* content type;
* visibility;
* tags;
* owner;
* custom metadata;
* `setMetadata`;
* `getMetadata`;
* metadata revision where supported;
* metadata size limits;
* blocked prototype keys.

## Example 20 — Metadata Search

Use:

* memory metadata for the simple example;
* RawMongo metadata for the production example.

Demonstrate:

* bounded filter;
* tenant scope;
* tag filter;
* owner filter;
* content-type filter;
* cursor pagination;
* projection where supported;
* result limit.

## Example 21 — RawMongo Metadata

Provide complete configuration and migrations.

Show:

* RawMongo connection;
* metadata adapter creation;
* collection;
* indexes;
* upsert;
* search;
* metadata revision;
* deletion;
* shutdown.

Use the real RawMongo APIs found in the latest source.

Do not use Mongoose syntax.

## Example 22 — Permissions and Policy Engine

Demonstrate:

* `setPermissions`;
* `getPermissions`;
* `checkAccess`;
* owner-only delete;
* public read;
* authenticated write;
* administrator override;
* deny precedence;
* tenant restriction.

Use current policy and Access APIs.

## Example 23 — Authentication and Access Integration

Integrate RawNode Auth and Access.

Define and enforce abilities such as:

```text
fs.read
fs.write
fs.append
fs.delete
fs.list
fs.copy
fs.move
fs.presign
fs.metadata.read
fs.metadata.write
fs.acl.manage
fs.multipart
fs.verify
```

Use only abilities and integration hooks supported by the current implementation or clearly label the ability names as application policy names.

## Example 24 — Public Storage Link

Use the provided environment values:

```text
public/storage
    → public/assets/images
    → /assets/images
```

Show:

* expected directories;
* relative symlink target;
* resulting browser URL;
* link creation;
* link inspection;
* broken-link diagnosis;
* conflict diagnosis;
* copy fallback;
* unlink without deleting source uploads.

Use exact current Console commands and aliases.

## Example 25 — Public Image Upload

Build a complete RawNode HTTP upload flow.

Requirements:

* authenticate;
* authorize;
* validate MIME;
* validate extension;
* enforce size;
* stream the request body;
* write to the `public` disk;
* persist metadata;
* return `/assets/images/...`;
* never buffer an unlimited upload;
* cancel on client disconnect;
* clean partial files;
* return structured errors.

Provide:

* route;
* middleware;
* controller;
* `.rnv` form;
* browser module;
* test;
* `curl` request.

## Example 26 — Private Download

Build a protected download route.

Demonstrate:

* authorization;
* `Content-Type`;
* `Content-Length` where known;
* `Content-Disposition`;
* ETag;
* conditional GET;
* range request;
* abort on disconnect;
* streaming with backpressure;
* 404;
* unauthorized response.

## Example 27 — Presigned Downloads

Use a driver that supports presigning.

Demonstrate:

* GET URL;
* expiration;
* content-disposition override where supported;
* policy checks;
* redacted logging;
* expiry validation.

Never print secrets or signed URLs in metrics.

## Example 28 — Presigned Uploads

Demonstrate direct browser upload where supported.

Include:

* server-side authorization;
* constrained destination path;
* content-type restriction;
* size restriction where supported;
* expiration;
* post-upload verification;
* metadata reconciliation.

Do not let the browser select an arbitrary tenant path.

## Example 29 — Multipart Upload

Provide a complete multipart example using the current low-level methods:

```text
createMultipart
uploadPart
completeMultipart
abortMultipart
```

Show:

* upload ID;
* part numbers;
* part streams;
* bounded parallelism;
* part ETags or checksums;
* completion;
* abort;
* retry;
* stale session cleanup;
* cancellation.

If a higher-level upload-session API exists, show that as the preferred API and the direct methods as the low-level equivalent.

## Example 30 — Large File Upload

Stream a large synthetic file without holding it in memory.

Use:

* generated `Readable` or `AsyncIterable`;
* operation timeout;
* `AbortController`;
* progress;
* hashing;
* cleanup;
* memory measurement.

## Example 31 — Same-Driver Copy

Demonstrate a driver-native copy when supported.

Show the capability and result shape.

## Example 32 — Cross-Driver Copy

Copy from local storage to an object store through streaming.

Demonstrate:

* source stat;
* source version or ETag pinning;
* streaming;
* progress;
* destination verification;
* metadata mapping;
* cancellation;
* failure result.

## Example 33 — Move and Partial Failure

Demonstrate:

* atomic local move;
* non-atomic object-store move;
* cross-driver move;
* copy success followed by source-delete failure;
* `partiallyCommitted` state;
* reconciliation entry.

Do not report a partial move as an unconditional success.

## Example 34 — Reconciliation

Create a controlled partial-failure scenario.

Demonstrate:

* reconciliation record;
* inspection;
* pending count;
* repair attempt;
* successful resolution;
* unresolved failure;
* metrics;
* events.

## Example 35 — Operation Context

Create an operation context containing:

* operation ID;
* request ID;
* correlation ID;
* actor;
* tenant;
* deadline;
* signal;
* idempotency key;
* metadata.

Show how nested copy/move operations preserve correlation.

## Example 36 — Deadlines and Cancellation

Demonstrate:

* operation timeout;
* externally aborted operation;
* cancellation before admission;
* cancellation during streaming;
* cancellation during remote request;
* cleanup;
* delivery state.

## Example 37 — Admission Control

Configure low queue and concurrency limits.

Demonstrate:

* active operation limit;
* queued operation limit;
* in-flight byte limit;
* queue byte limit;
* queue wait metrics;
* rejected operation;
* recovery after completion.

## Example 38 — Delivery and Error Semantics

Create a table mapping current RNFS errors:

| Error | Code | HTTP status | Retryable | Delivery state | Recommended action |
| ----- | ---- | ----------: | --------: | -------------- | ------------------ |

Cover:

* invalid URI;
* traversal;
* not found;
* read-only;
* unsupported capability;
* authorization;
* timeout;
* cancellation;
* queue capacity;
* integrity failure;
* precondition failure;
* network failure;
* partial failure;
* outcome unknown.

## Example 39 — Encryption

Configure encryption using the current key-resolver contract.

Demonstrate:

* encrypted write;
* encrypted read;
* metadata envelope;
* wrong key;
* missing key;
* authentication failure;
* key ID;
* plaintext verification;
* cleanup.

Never place production keys in committed configuration.

## Example 40 — Key Rotation

Where supported, demonstrate:

* primary key;
* historical key;
* reading old ciphertext;
* writing with the new key;
* re-encryption;
* failed revoked-key read;
* diagnostics with secrets redacted.

## Example 41 — Local Driver Production Behavior

Demonstrate:

* atomic temporary-file write;
* fsync configuration;
* replacement;
* permissions;
* symlink policy;
* traversal protection;
* crash cleanup;
* Windows considerations.

Use the actual guarantees implemented by `LocalDriver`.

## Example 42 — S3 Driver

Provide complete configuration using secret references.

Demonstrate:

* write;
* read;
* list;
* stat;
* presign;
* conditional write;
* multipart;
* copy;
* remove;
* close.

Label the example **External-provider validation required** unless actually executed.

## Example 43 — S3-Compatible Providers

Provide verified configuration recipes for every current provider preset, including those found in the source such as:

* DigitalOcean Spaces;
* Cloudflare R2;
* Wasabi;
* Backblaze B2;
* Linode;
* Vultr;
* Scaleway;
* MinIO;
* Ceph;
* other current aliases.

For each provider document:

* driver name;
* required environment variables;
* endpoint behavior;
* region;
* path style;
* HTTPS requirements;
* private-network exceptions;
* presign behavior;
* provider-specific limitations.

Do not duplicate an AWS-specific assumption across all providers.

## Example 44 — GCS

Use the current native RNFS GCS driver.

Demonstrate correct private-key newline handling, authentication, generation or precondition behavior where supported, listing, upload, download, metadata, and cleanup.

## Example 45 — Azure Blob

Use the current Azure driver.

Demonstrate:

* account;
* container;
* account key;
* block upload;
* multipart/block completion;
* list;
* read;
* remove;
* presign/SAS where implemented.

## Example 46 — WebDAV

Demonstrate:

* authenticated read;
* write;
* list;
* stat;
* remove;
* cancellation;
* timeout;
* server capability limitations.

## Example 47 — HTTP/CDN Read-Only Driver

Demonstrate:

* allowed host configuration;
* HTTPS enforcement;
* private-network policy;
* range reads;
* cache headers;
* redirects;
* read-only errors;
* SSRF protection.

## Example 48 — Network Policy

Create security tests covering:

* disallowed HTTP;
* private IP;
* loopback;
* allowed development MinIO host;
* redirect to private IP;
* hostname allowlist;
* invalid TLS;
* unsafe credentials in URL.

## Example 49 — Audit

Demonstrate:

* operation audit records;
* actor;
* tenant;
* operation ID;
* object identity;
* success;
* failure;
* redaction;
* queue behavior;
* graceful flush.

Do not log object contents or credentials.

## Example 50 — Events

List every current RNFS event.

For each event document:

* exact name;
* timing;
* payload;
* pre-commit or post-commit;
* delivery guarantee;
* redaction;
* listener cleanup.

Provide a complete RawNode Events subscriber example.

## Example 51 — Metrics

Show:

* snapshot;
* Prometheus output;
* operation count;
* active operations;
* duration;
* queue time;
* transferred bytes;
* partial failures;
* reconciliation pending;
* audit failures.

Do not label metrics with full URIs or user IDs.

## Example 52 — Health and Readiness

Demonstrate:

* ready local mount;
* disabled mount;
* read-only mount;
* incomplete cloud mount;
* degraded mount;
* probe timeout;
* health with probing disabled;
* redacted diagnostics.

Explain why health probes should not leave test objects.

## Example 53 — Execution Snapshot

Use the current execution-inspection API.

Show:

* active operations;
* queue;
* history;
* current limits;
* redacted context;
* bounded history.

## Example 54 — Standalone `rnfs` CLI

Document every command implemented by the current standalone CLI.

At minimum, verify and demonstrate:

```text
rnfs list
rnfs stat
rnfs cat
rnfs put
rnfs copy
rnfs move
rnfs remove
rnfs verify
rnfs capabilities
rnfs doctor
```

Include:

* `--root`;
* `--disk`;
* `--config`;
* `--timeout`;
* `--json`;
* `--compact`;
* `--apply`;
* `--verbose`.

Show destructive-command dry-run behavior.

## Example 55 — Framework Storage Commands

Document the exact current commands and aliases for:

```text
storage:doctor
storage:link
storage:links
storage:unlink
```

Include current `fs:*` and `rnfs:*` aliases.

For every command show:

* exact signature;
* arguments;
* options;
* human output;
* JSON output;
* failure output;
* boot profile;
* cleanup;
* active-handle verification.

Finite storage commands must not start HTTP, WebSocket, TCP, UDP, Unified, health heartbeats, workers, or watchers.

## Example 56 — Faker Fixture Export to RNFS

Use the provided Faker configuration.

Generate deterministic fixture data and write it through RNFS.

Demonstrate:

* Faker seed;
* deterministic records;
* lazy Faker stream;
* RNFS write stream;
* JSONL export;
* CSV export;
* metadata;
* checksum;
* cleanup;
* repeatability test.

Do not create an intermediate full in-memory array.

## Example 57 — Faker E-Commerce Asset Fixtures

Build an application-level fixture generator that creates:

* product JSONL;
* product CSV;
* safe deterministic placeholder SVG files;
* metadata;
* public asset paths.

The SVG generation may be application code using primitive Node.js.

Clearly label it as an **Application extension**, not a built-in Faker image API unless the source actually contains such an API.

Write files through:

```js
app
  .disk('public')
  .put(...);
```

Verify resulting browser URLs under `/assets/images`.

## Example 58 — Tests with Memory Storage

Use `node:test` and current RNFS testing exports.

Demonstrate:

* isolated memory disk;
* fake metadata;
* deterministic operation IDs;
* assertion helpers;
* cleanup;
* no external provider.

## Example 59 — Tests with Temporary Local Storage

Use `mkdtemp()`.

Test:

* write;
* read;
* stat;
* list;
* copy;
* move;
* remove;
* traversal;
* cancellation;
* cleanup.

## Example 60 — Driver Conformance Testing

Show how the current driver-conformance suite works.

Explain how application authors can test a custom driver without publishing it.

## Example 61 — Graceful Shutdown

Demonstrate closing:

* RNFS;
* driver clients;
* RawMongo metadata;
* audit writer;
* health timer;
* active operations;
* queued operations;
* open streams.

Call close twice and prove idempotency.

# Complete Application A — Public Media Library

Create a complete runnable RawNode application for public product media.

It must include:

```text
app/
├── Http/
│   ├── Controllers/
│   │   ├── MediaPageController.js
│   │   ├── MediaUploadController.js
│   │   └── MediaDownloadController.js
│   ├── Middleware/
│   │   ├── AuthenticateMediaUser.js
│   │   └── AuthorizeMediaUpload.js
│   └── Requests/
│       └── UploadMediaRequest.js
├── Services/
│   └── MediaStorageService.js
└── Providers/
    └── MediaServiceProvider.js

config/
└── filesystem.js

resources/
├── views/
│   ├── layouts/
│   │   └── media.rnv
│   └── media/
│       └── index.rnv
└── assets/
    ├── css/
    │   └── media.css
    └── js/
        └── media.js

routes/
└── web.js

tests/
├── media-upload.test.js
├── media-download.test.js
└── storage-link.test.js
```

The application must demonstrate:

* public disk;
* storage link;
* streamed upload;
* MIME validation;
* size validation;
* metadata;
* deterministic Faker product fixtures;
* image URLs;
* listing;
* pagination;
* deletion;
* Auth and Access;
* audit;
* metrics;
* tests;
* graceful shutdown.

# Complete Application B — Enterprise Multi-Tenant Storage Vault

Create a production-oriented application demonstrating:

* tenant-scoped private storage;
* local development disk;
* memory test disk;
* S3 or S3-compatible production disk;
* RawMongo metadata;
* encrypted objects;
* key resolver;
* conditional writes;
* multipart uploads;
* presigned downloads;
* streaming private downloads;
* cross-driver archival;
* integrity verification;
* policies;
* Auth;
* Access;
* quotas where supported;
* events;
* audit;
* metrics;
* health;
* operation context;
* deadlines;
* cancellation;
* partial-failure reconciliation;
* console diagnostics;
* graceful shutdown.

Provide the complete directory tree and every required file.

# Example Suite Deliverable

Organize the examples as:

```text
examples/fs/
├── README.md
├── 00-api-surface/
├── 01-local-quick-start/
├── 02-memory/
├── 03-uri-and-mounts/
├── 04-streaming/
├── 05-storage-manager/
├── 06-named-disks/
├── 07-tenancy/
├── 08-public-links/
├── 09-http-upload/
├── 10-http-download/
├── 11-metadata/
├── 12-rawmongo/
├── 13-policies/
├── 14-integrity/
├── 15-encryption/
├── 16-presigned/
├── 17-multipart/
├── 18-transfer/
├── 19-reconciliation/
├── 20-cloud-drivers/
├── 21-observability/
├── 22-console/
├── 23-faker-fixtures/
├── 24-testing/
├── public-media-library/
└── enterprise-storage-vault/
```

Every example directory must contain:

```text
README.md
source files
tests
.env.example where required
run commands
expected output
cleanup instructions
validation status
```

# Configuration Guide

Create complete configurations for:

## Development

* local default disk;
* public disk;
* memory testing disk;
* public storage link;
* Faker deterministic fixtures;
* health heartbeat disabled unless explicitly testing it;
* development-compatible policy defaults.

## Testing

* memory default disk;
* temporary local disk;
* audit disabled or memory-backed;
* health background work disabled;
* deterministic operation IDs;
* no cloud credentials;
* no server startup.

## Production

* production compatibility profile;
* strict URI/mount matching;
* default-deny policy;
* hashed tenant paths;
* RawMongo metadata;
* network private-address denial;
* cloud credentials from secret resolution;
* encryption key resolver;
* metrics;
* audit;
* bounded execution;
* health probe configuration;
* reconciliation;
* explicit link strategy;
* no hardcoded secrets.

Provide:

```text
.env.example
.env.dev.example
.env.test.example
.env.production.example
```

Do not repeat secrets in shared environment modules.

# Security Examples

Provide explicit tests and examples for:

* traversal;
* encoded traversal;
* double-encoded traversal;
* null bytes;
* Unicode separators;
* mount mismatch;
* symlink escape;
* mount-root deletion;
* unauthorized delete;
* cross-tenant access;
* metadata prototype pollution;
* oversized metadata;
* SSRF;
* private-network redirects;
* unsafe HTTP endpoints;
* insecure TLS;
* credential redaction;
* signed URL redaction;
* invalid encryption envelope;
* integrity mismatch;
* multipart ownership;
* stale conditional write.

# Failure-Injection Examples

Demonstrate exact final state when:

1. object write fails before commitment;
2. object write succeeds but metadata persistence fails;
3. metadata succeeds but audit fails;
4. copy succeeds but integrity verification fails;
5. move copy succeeds but source deletion fails;
6. delete succeeds but metadata deletion fails;
7. multipart completion succeeds but local session persistence fails;
8. operation times out during streaming;
9. caller aborts during transfer;
10. shutdown begins with queued operations.

Show:

* returned error;
* delivery state;
* committed flag;
* reconciliation entry;
* event;
* metric;
* cleanup.

# Testing Requirements

Use only:

* `node:test`;
* `node:assert`;
* current RawNode Test utilities;
* current RNFS testing exports;
* first-party fake HTTP servers;
* temporary directories;
* memory drivers.

Do not install cloud emulators or test dependencies.

Every significant example must test:

* success;
* invalid input;
* cancellation;
* cleanup;
* no leaked active handles.

Cloud examples should have:

* configuration tests;
* request-signing tests;
* fake-server tests;
* optional environment-gated live tests.

Default tests must not require cloud accounts.

# Benchmark Examples

Provide reproducible scripts for:

* local write;
* local read;
* memory write;
* memory read;
* stream copy;
* range read;
* hash verification;
* encrypted write;
* encrypted read;
* metadata search;
* listing;
* URI parsing;
* policy checks;
* operation-pipeline overhead.

Record:

* Node version;
* operating system;
* hardware;
* object size;
* concurrency;
* durability settings;
* p50;
* p95;
* p99;
* throughput;
* memory;
* event-loop delay.

Compare local RNFS to direct Node filesystem operations only when durability, fsync, hashing, and metadata behavior are equivalent.

# Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical RNFS Runtime Map**
2. **Public Imports, Exports, Bindings, and Compatibility Aliases**
3. **RNFS Engine vs. Storage Manager vs. Disk vs. Tenant Storage**
4. **Environment and Dotenv Layering**
5. **60-Second Quick Start**
6. **Standalone Local and Memory Examples**
7. **URI, Mount, and Capability Examples**
8. **Streaming, Backpressure, and Bounded Read Examples**
9. **Framework Provider, Facade, and Application Helper Examples**
10. **Named Disk and Tenant Examples**
11. **Core File Operation Examples**
12. **Listing, Range, Conditional, and Integrity Examples**
13. **Metadata and RawMongo Examples**
14. **Policy, Auth, Access, and Permission Examples**
15. **Public Storage Link Examples**
16. **HTTP Upload and Download Examples**
17. **Presigned and Multipart Examples**
18. **Transfer, Partial Failure, and Reconciliation Examples**
19. **Encryption and Key Management Examples**
20. **Cloud and Remote Driver Examples**
21. **Events, Audit, Metrics, Health, and Diagnostics**
22. **Console Command Examples**
23. **Faker and RNFS Fixture Examples**
24. **Testing and Failure-Injection Examples**
25. **Complete Public Media Library**
26. **Complete Enterprise Storage Vault**
27. **Production Configuration and Deployment**
28. **API-to-Example Index**
29. **Validation Status and External Requirements**
30. **Final Usage Checklist**

Do not bury the quick start.

After the canonical API map, present the first runnable example immediately.

# Mandatory File Presentation Format

For each new example file, use exactly:

**File**: `examples/fs/01-local-quick-start/index.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete source file
```

For modifications to existing framework files, use exactly:

**File**: `config/filesystem.js`

**Anchor**: Locate this exact line or block:

```js
// exact existing source from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete replacement or insertion
```

Never use line numbers.

Never use approximate anchors.

Never anchor against an older uploaded version.

Do not modify RNFS Core solely to support an example.

When an example exposes a missing public API, report the gap explicitly instead of inventing a method.

# Code Completeness Rules

Do not use:

```js
// ...
// omitted for brevity
// existing implementation
// configure as needed
// add your logic
// TODO
```

Every example must have:

* complete imports;
* complete configuration;
* complete error handling;
* complete cleanup;
* real assertions;
* real run commands;
* expected output;
* no unresolved symbol;
* no fake public method.

# Optional Downloadable Package

When practical, produce:

```text
rawnode-fs-complete-cookbook/
├── examples/
├── applications/
├── tests/
├── fixtures/
├── env/
├── docs/
├── tools/
├── MANIFEST.json
└── README.md
```

Include:

* source checks;
* import checks;
* tests;
* manifest checksums;
* no external dependencies;
* no installer that modifies RNFS Core unless explicitly necessary.

# Final Acceptance Criteria

The work is complete only when:

1. The latest RNFS source was audited first.
2. Canonical and compatibility providers are distinguished.
3. The direct engine is documented.
4. The Storage manager is documented.
5. Named disks are documented.
6. Tenant storage is documented.
7. Every current public engine method has an example.
8. Every current Storage-manager method has an example.
9. Every current named-disk method has an example.
10. Every public package subpath resolves.
11. Every framework alias is explained.
12. A 60-second standalone quick start works.
13. Local storage is demonstrated.
14. Memory storage is demonstrated.
15. URI behavior is demonstrated.
16. Invalid URI behavior is demonstrated.
17. String input is demonstrated.
18. Buffer input is demonstrated.
19. Stream input is demonstrated.
20. Async-iterable input is demonstrated.
21. Stream backpressure is demonstrated.
22. Cancellation is demonstrated.
23. Deadlines are demonstrated.
24. Admission control is demonstrated.
25. Bounded `getText()` and `getBuffer()` are demonstrated.
26. Named disks are demonstrated.
27. Default-disk selection is demonstrated.
28. Tenant isolation is demonstrated.
29. Tenant namespace collision protection is tested.
30. File operations are demonstrated.
31. Cursor-based listing is demonstrated.
32. Range reads are demonstrated.
33. Driver capabilities are demonstrated.
34. Conditional writes are demonstrated where supported.
35. Integrity verification is demonstrated.
36. ETags are not misrepresented as hashes.
37. Metadata is demonstrated.
38. RawMongo metadata is demonstrated.
39. Metadata search is bounded.
40. Permissions and policies are demonstrated.
41. Auth and Access are enforced server-side.
42. Public storage linking is demonstrated.
43. Link diagnosis is demonstrated.
44. Copy fallback limitations are explained.
45. Public upload is fully streamed.
46. Private download is fully streamed.
47. HTTP range delivery is demonstrated.
48. Presigned downloads are demonstrated.
49. Presigned uploads are demonstrated where supported.
50. Multipart upload is demonstrated.
51. Large-file handling is stream-first.
52. Same-driver copy is demonstrated.
53. Cross-driver copy is demonstrated.
54. Partial move is demonstrated.
55. Reconciliation is demonstrated.
56. Operation context is demonstrated.
57. Delivery states are demonstrated.
58. Encryption is demonstrated.
59. Key rotation is demonstrated where supported.
60. Local-driver durability is accurately described.
61. Every supported cloud-driver family has a verified configuration example.
62. WebDAV is demonstrated.
63. HTTP/CDN read-only storage is demonstrated.
64. Network policy and SSRF protection are demonstrated.
65. Events are documented.
66. Audit is demonstrated.
67. Metrics are demonstrated.
68. Health and readiness are demonstrated.
69. Execution inspection is demonstrated.
70. Standalone CLI commands are documented.
71. Framework storage commands are documented.
72. Finite commands do not start transports or background workers.
73. Faker generates deterministic fixture data.
74. Faker output is streamed into RNFS.
75. Faker remains an optional integration.
76. The public media application is complete.
77. The enterprise storage application is complete.
78. Production environment layering is documented.
79. Secrets are never committed or printed.
80. All tests use current APIs.
81. Cloud tests are environment-gated.
82. Cleanup is deterministic.
83. Shutdown is idempotent.
84. No stream, timer, socket, descriptor, metadata client, or listener leak remains.
85. Machine-readable command output remains valid JSON.
86. No external dependency is introduced.
87. No invented API appears.
88. No placeholder code remains.
89. No current RNFS functionality is broken.
90. The examples explain both the “how” and the “why.”

The final result should function as the authoritative **RawNode FS Handbook and Cookbook**: approachable for a developer storing their first file, complete enough for an application team building uploads and public assets, and rigorous enough for an enterprise architect deploying encrypted, multi-tenant, multi-provider storage with observable and recoverable failure semantics.
