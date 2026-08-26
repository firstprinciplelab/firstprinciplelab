

You are the Lead Architect and Principal Maintainer of **RawNode FS**, also known as **RNFS**.

Using the **latest uploaded source code as the sole source of truth**, perform a complete architecture, correctness, security, performance, developer-experience, and operational audit of RawNode FS, then design and implement the next production-grade and enterprise-grade generation of the module.

The target source is:

* `rawnode-src-fs-full-code(7).txt`
* `filesystem(4).js`
* the latest `RNFSServiceProvider`
* the latest Foundation source containing filesystem integration
* the current framework `package.json`
* all existing RNFS tests, configuration, facades, console commands, documentation, and package exports



The goal is not to replace a working module, rename everything, or add superficial fluent methods. The goal is to preserve every current capability while evolving RNFS into a sophisticated, highly fluent, zero-dependency storage platform suitable for:

* local filesystems
* cloud object storage
* private application storage
* public assets
* direct browser uploads
* large streaming objects
* encrypted content
* multi-tenant systems
* cross-provider transfers
* distributed applications
* compliance-sensitive workloads
* disaster recovery
* enterprise observability
* production operations

Do not merely produce a wishlist. Audit the real implementation, identify concrete gaps and risks, prioritize them, make explicit architecture decisions, and provide complete production-ready code for the selected upgrade.

# 1. Authoritative Source Requirement

Inspect the complete latest source before making recommendations.

At minimum, audit:

* `src/fs/RNFS.js`
* `src/fs/index.js`
* `src/fs/RNFSServiceProvider.js`
* the canonical Foundation `RNFSServiceProvider`
* `src/support/Facades/Storage.js`
* `config/filesystem.js`
* `src/fs/errors.js`
* `src/fs/uri.js`
* all path, stream, range, crypto, and XML utilities
* all drivers
* all metadata adapters
* encryption and policy systems
* metrics and audit logging
* the standalone CLI
* framework console integration
* configuration resolution
* package imports and exports
* every RNFS test
* all RawMongo integration points
* all RawNode Events, Cache, Auth, Access, Config, Logger, Validator, MIME, HTTP, and Console integration points that materially affect RNFS

Do not rely on remembered APIs, older uploads, generic cloud-storage patterns, or assumptions based on Laravel, Flysystem, AWS SDK, Google Cloud SDK, or Azure SDK.

Identify which files are:

* canonical
* compatibility adapters
* duplicated implementations
* legacy implementations
* stale copies
* provider-level facades
* standalone-package entrypoints
* framework integration entrypoints

Do not modify an inactive copy while leaving the actual runtime unchanged.

# 2. Existing Functionality That Must Be Preserved

The current module already exposes a substantial public surface. Preserve all current working behavior unless an existing behavior is demonstrably unsafe and a compatibility-preserving migration is provided.

At minimum, preserve:

```js
RNFS
createRNFS
RNFSServiceProvider
FileSystemServiceProvider
Storage
PolicyEngine
Metrics
AuditLogger
MemoryMetadata
RawMongoMetadata
```

Preserve all current errors, URI handling, and driver exports.

Preserve the existing direct operations:

```js
await fs.read(uri, options, context);
await fs.write(uri, input, options, context);
await fs.append(uri, input, options, context);
await fs.copy(source, destination, options, context);
await fs.move(source, destination, options, context);
await fs.remove(uri, options, context);
await fs.mkdir(uri, options, context);
await fs.exists(uri, options, context);
await fs.stat(uri, options, context);
await fs.list(uri, options, context);
await fs.presign(uri, options, context);
await fs.setMetadata(uri, metadata, options, context);
await fs.getMetadata(uri, options, context);
await fs.search(filter, options, context);
await fs.setPermissions(uri, acl, options, context);
await fs.getPermissions(uri, options, context);
await fs.checkAccess(uri, action, authContext, attributes);
await fs.createMultipart(uri, options, context);
await fs.uploadPart(uri, part, options, context);
await fs.completeMultipart(uri, data, options, context);
await fs.abortMultipart(uri, data, options, context);
```

Preserve current framework helpers and aliases such as:

```js
app.fs()
app.storage()
app.disk(name)

Storage
Files
FileSystem
RNFS
```

Preserve tenant-scoped access.

Preserve current configuration keys, environment variables, URI formats, mount names, public/private visibility behavior, storage-link behavior, and default driver behavior.

Preserve all currently supported driver families:

* local filesystem
* in-memory
* native S3
* generic S3-compatible
* DigitalOcean Spaces
* Cloudflare R2
* Wasabi
* Backblaze B2
* Linode Object Storage
* Vultr Object Storage
* Scaleway Object Storage
* MinIO
* Ceph/RADOS Gateway
* Garage
* SeaweedFS
* Oracle-compatible object storage
* Google Cloud Storage
* Google S3-compatible endpoints
* Azure Blob Storage
* WebDAV
* read-only HTTP, HTTPS, and CDN mounts

Do not reduce the module to the lowest common denominator.

# 3. Non-Negotiable Constraints

The upgraded module must remain:

* zero external dependencies
* ESM-native
* based on primitive Node.js modules and existing RawNode modules
* asynchronous and non-blocking
* stream-first
* backpressure-aware
* bounded under load
* cancellation-aware
* multi-tenant ready
* testable without live cloud accounts
* compatible with the current framework
* compatible with standalone RNFS use
* additive wherever possible

Do not add:

* Axios
* AWS SDK
* Azure SDK
* Google Cloud SDK
* WebDAV packages
* XML packages
* retry packages
* queue packages
* validation packages
* observability packages
* multipart packages
* glob packages
* filesystem abstraction packages

Use only Node core and existing RawNode primitives.

Do not use synchronous filesystem methods in request, transfer, upload, listing, metadata, audit, or driver hot paths.

Do not hide large buffers behind convenient APIs.

Do not label an operation atomic, transactional, resumable, immutable, or exactly-once unless the implementation actually provides that guarantee.

# 4. Primary Mission

Transform RNFS from a broad filesystem abstraction into a cohesive **storage execution platform** with five clearly separated layers:

```text
RawNode Storage API
    Direct methods
    Fluent file handles
    Disk and tenant facades
    Batch and transfer APIs

Storage Execution Engine
    Operation context
    Deadlines and cancellation
    Admission control
    Retry classification
    Backpressure
    Integrity
    Idempotency
    Observability

Driver and Capability Layer
    Local
    Memory
    S3 and S3-compatible
    GCS
    Azure
    WebDAV
    HTTP/CDN
    Composite drivers

Metadata and Consistency Layer
    RawMongo metadata
    Memory metadata
    Upload sessions
    Transfer checkpoints
    Operation journal
    Reconciliation
    Quotas and lifecycle data

Framework Integration
    Service provider
    Console commands
    Auth and Access
    Events
    Cache
    HTTP delivery
    Health
    Metrics
    Configuration
```

Keep the low-level RNFS API independently usable outside the full RawNode framework.

# 5. Required Source Audit

Before proposing code, produce a detailed audit covering:

## Public API

Document:

* every exported class
* every exported function
* every public method
* every driver
* every configuration key
* every environment variable
* every event
* every metric
* every error code
* every package import/export
* every framework binding and alias

## Runtime flow

Trace the full flow of:

```text
write
read
append
copy
move
remove
list
presign
multipart upload
encrypted write
encrypted read
metadata update
policy authorization
audit event
provider boot
provider shutdown
```

For each operation, identify:

* URI parsing
* mount resolution
* policy evaluation
* metadata lookup
* stream construction
* limits
* encryption
* hashing
* driver execution
* metadata persistence
* audit persistence
* event dispatch
* metric emission
* error normalization
* cleanup

## Canonical implementation

Determine whether the module-level provider and Foundation-level provider have drifted.

Select one canonical provider implementation and convert other entrypoints into compatibility re-exports or thin adapters where appropriate.

Do not maintain two independent providers with subtly different:

* bindings
* configuration rules
* health behavior
* lifecycle behavior
* storage-manager behavior
* tenant behavior
* background timers

## Current defects and risks

Identify concrete problems in categories such as:

* correctness
* partial failure
* metadata drift
* orphaned objects
* stale metadata
* cross-driver consistency
* retry safety
* unbounded work
* race conditions
* path safety
* symlink safety
* credential handling
* encryption lifecycle
* listing stability
* multipart cleanup
* lifecycle leaks
* audit durability
* metric cardinality
* error ambiguity
* type gaps
* test gaps
* documentation gaps

Distinguish confirmed defects from speculative risks.

# 6. Compatibility Baseline

Before refactoring, create a machine-readable compatibility manifest containing:

* root exports
* subpath exports
* class names
* public prototype methods
* method signatures
* default configuration
* driver aliases
* error codes
* event names
* metric names
* URI behavior
* representative return shapes
* current compatibility quirks

Create behavioral probes for all important current contracts.

The upgrade must run those probes before and after modification.

Where behavior must change for security or correctness, provide:

* a compatibility profile
* a deprecation path
* a migration guide
* an explicit warning
* tests for both old and new behavior

Do not silently change return types.

# 7. Driver Capability Contract

The current `BaseDriver` exposes many methods, but a method existing on the prototype is not enough to prove that a driver genuinely supports the operation.

Create a formal capability model.

Possible capabilities include:

```text
read
range-read
write
conditional-write
append
delete
recursive-delete
mkdir
stat
exists
list
cursor-list
copy
server-side-copy
move
atomic-move
presign-read
presign-write
presign-post
multipart
multipart-checksum
versioning
object-lock
retention
metadata
acl
public-url
watch
native-hash
native-etag
conditional-read
```

Every driver must expose a frozen capability descriptor containing:

* supported operation
* native or emulated
* consistency semantics
* atomicity semantics
* size limits
* range behavior
* checksum behavior
* cursor behavior
* conditional-operation support
* required configuration
* read-only status

Unsupported operations must fail with a stable RNFS error.

Do not pretend that:

* object-store folders are real directories
* S3 rename is atomic
* WebDAV append is universally supported
* ETag always means MD5
* cross-provider move is atomic
* an HTTP mount can write
* cloud listing has stable numeric offsets

Create one reusable driver-conformance test suite and run it against every driver.

# 8. Canonical Operation Context

Create an immutable operation context propagated through every layer.

It should support concepts such as:

```js
{
  operationId,
  requestId,
  correlationId,
  actorId,
  tenantId,
  workspaceId,
  mount,
  deadline,
  signal,
  idempotencyKey,
  retryAttempt,
  source,
  trace,
  metadata,
}
```

The exact shape must follow RawNode conventions.

Requirements:

* generated once per top-level operation
* propagated into nested operations
* linked `AbortSignal`
* deadline enforcement
* safe redaction
* no secret values
* no mutation by drivers
* child-operation support
* trace correlation
* audit correlation
* event correlation

Nested operations such as a cross-driver move must not accidentally create unrelated operation identities.

# 9. Operation Execution Pipeline

Replace scattered cross-cutting behavior with a compiled, low-overhead execution pipeline.

The pipeline should support:

```text
normalize request
resolve mount
validate capability
admission control
authorize
apply quota policy
resolve metadata
enforce preconditions
prepare stream
apply byte limit
hash
encrypt or decrypt
execute driver
verify result
commit metadata
write audit record
dispatch domain event
record metrics
cleanup
```

The pipeline must:

* avoid expensive dynamic work in hot loops
* be extensible
* be deterministic
* have bounded middleware depth
* support synchronous and asynchronous hooks
* isolate optional observability failures
* fail closed on authorization and integrity failures
* never swallow driver errors

Do not turn every byte chunk into an EventEmitter event.

# 10. Reliability, Retry, and Delivery Semantics

Create a stable operation-state and error model.

Differentiate states such as:

```text
notAdmitted
queued
reading
streaming
written
committed
partiallyCommitted
possiblyCommitted
rolledBack
failed
outcomeUnknown
```

Classify errors as:

* configuration
* authentication
* authorization
* validation
* capacity
* timeout
* cancellation
* network
* throttling
* integrity
* conflict
* precondition
* partial failure
* unsupported operation
* outcome unknown

Implement retries only where safe.

Requirements:

* bounded attempts
* exponential backoff
* jitter
* deadline awareness
* `Retry-After` support
* provider-specific retry classification
* no retry after non-rewindable stream commitment unless resumable semantics exist
* no unsafe automatic retry of ambiguous writes
* attempt metrics
* retry events
* clear final delivery state

For write operations, document when replay requires an idempotency key.

# 11. Deadlines, Cancellation, and Admission Control

Every operation that may block must support:

* `AbortSignal`
* absolute or relative deadline
* connect timeout
* headers timeout
* idle stream timeout
* total operation timeout
* close timeout

Add bounded admission control for:

* concurrent operations
* concurrent operations per mount
* concurrent operations per tenant
* pending operations
* pending bytes
* multipart parts
* transfer jobs
* metadata operations

Support configurable overflow behavior:

* reject
* wait
* cancel oldest only where safe

Expose queue depth and wait duration through metrics.

# 12. Streaming and Backpressure

RNFS must remain stream-first.

Support inputs such as:

* `Readable`
* `AsyncIterable`
* `Buffer`
* `Uint8Array`
* string
* Blob where supported by the runtime

Large objects must never be fully buffered by default.

Requirements:

* preserve Node stream backpressure
* bound transform buffers
* abort the complete pipeline on failure
* clean temporary files
* close HTTP responses
* drain or destroy rejected responses
* stop upstream reads when downstream fails
* propagate stream errors exactly once
* support progress without emitting one event per chunk
* expose configurable progress intervals
* measure bytes read and written
* handle slow consumers safely

Provide helpers for:

```js
await Storage.put(uri, stream);
const stream = await Storage.read(uri);
await pipeline(await Storage.read(uri), destination);
```

Convenience methods such as `getText()` or `getBuffer()` must require explicit maximum byte limits.

# 13. Atomicity and Consistency

Document and implement the strongest real guarantee for each operation and driver.

## Local writes

Preserve or strengthen:

```text
temporary file
stream and hash
optional fsync
atomic rename
directory fsync where supported
cleanup on failure
```

Audit:

* overwrite behavior
* Windows rename behavior
* existing-destination replacement
* permissions
* temporary-file collisions
* crash recovery
* same-filesystem requirement
* symlink races

## Cloud writes

Use provider preconditions where supported:

* `If-Match`
* `If-None-Match`
* generation match
* version match
* lease or conditional headers
* idempotency identifiers

## Metadata consistency

The object and metadata record are currently separate resources.

Define behavior for:

* object write succeeds but metadata fails
* metadata succeeds but object write fails
* delete succeeds but metadata removal fails
* copy succeeds but metadata copy fails
* move copies successfully but source deletion fails
* audit write fails after object commit
* event dispatch fails after commit

Introduce an operation journal, reconciliation record, outbox, compensating action, or another clearly justified mechanism.

Do not claim cross-resource ACID transactions unless they actually exist.

Expose reconciliation status instead of silently hiding drift.

# 14. Conditional Operations and Optimistic Concurrency

Support additive preconditions such as:

```js
await fs.write(uri, input, {
  ifNoneMatch: '*',
});

await fs.write(uri, input, {
  ifMatch: currentEtag,
});

await fs.remove(uri, {
  ifMatch: currentEtag,
});
```

Where supported, also expose:

* generation
* version ID
* last-modified preconditions
* metadata revision
* object existence preconditions

Normalize precondition failures to stable conflict or precondition error codes.

Do not emulate conditional writes with unsafe check-then-write logic unless the limitation is explicit.

# 15. Multipart and Resumable Uploads

Create a first-class upload-session abstraction.

Support:

* stable upload ID
* object URI
* tenant and actor ownership
* expected size
* content type
* checksum
* part size
* completed parts
* provider upload ID
* expiration
* cancellation
* status
* metadata
* idempotency
* resume token
* cleanup policy

Provide an additive API resembling:

```js
const upload = await Storage.multipart(uri, {
  size,
  contentType,
  checksum,
});

await upload.uploadPart(partNumber, stream, {
  checksum,
});

const state = await upload.inspect();
await upload.complete();
await upload.abort();
```

The exact API must fit the existing implementation.

Requirements:

* bounded parallelism
* part-order validation
* provider part-size rules
* per-part integrity
* complete-object integrity
* resumability after process restart
* stale-session cleanup
* abort on authorization loss
* no duplicate completion
* idempotent completion where possible
* persistent upload sessions for production
* in-memory adapter for tests

Background multipart cleanup must respect RawNode invocation lifecycle and must not auto-start during finite console commands.

# 16. Cross-Driver Transfer Engine

Promote copy and move into a formal transfer subsystem.

The transfer engine must choose the best path:

```text
same provider + native copy
same driver + native copy
cross-driver streaming copy
multipart streaming copy
checkpointed resumable transfer
```

Support:

* source stat
* destination preconditions
* byte progress
* checksums
* metadata mapping
* ACL mapping
* cancellation
* deadline
* bounded concurrency
* resume checkpoints
* source version pinning
* post-copy verification
* cleanup
* compensating deletion
* outcome reporting

For `move`, return an explicit result such as:

```js
{
  copied: true,
  verified: true,
  sourceDeleted: false,
  state: 'partiallyCommitted',
}
```

Do not report success when the copy succeeded but source deletion failed.

Do not describe cross-driver move as atomic.

# 17. Batch and Plan APIs

Add a bounded batch API without breaking direct methods.

Possible usage:

```js
const result = await Storage.batch([
  { operation: 'copy', from, to },
  { operation: 'remove', uri },
], {
  concurrency: 8,
  failFast: false,
  signal,
});
```

Support:

* bounded concurrency
* per-item result
* stable ordering
* abort
* progress
* fail-fast or collect-errors mode
* compensation hooks
* dry-run planning
* resource estimates

A plan API may expose:

* required capabilities
* expected server-side versus streamed operations
* estimated bytes
* atomicity limits
* rollback possibilities
* policy decisions

Do not call a compensated multi-operation plan an ACID transaction.

# 18. Metadata Platform

Strengthen the metadata contract.

Every metadata adapter should support a consistent interface for:

* upsert
* get by URI
* delete by URI
* cursor-based search
* count
* compare-and-swap revision
* batch retrieval
* batch mutation
* indexes
* health
* close

Metadata records should support:

* immutable object ID
* URI
* canonical mount
* canonical path
* tenant
* owner
* size
* content type
* visibility
* ETag
* provider version
* hashes
* encryption envelope
* ACL
* tags
* custom metadata
* status
* metadata revision
* created timestamp
* updated timestamp
* deleted timestamp
* reconciliation state

Requirements:

* bounded search
* cursor pagination
* projections
* indexed tenant and path lookups
* no unbounded `toArray()`
* no unbounded in-memory scan by default
* prototype-pollution protection
* custom-metadata byte limits
* tag limits
* revision conflicts
* soft-delete option
* schema migration support

Provide RawMongo migrations with appropriate indexes.

# 19. Encryption and Key Management

Preserve existing AES-256-GCM support while making the encryption format versioned and operationally manageable.

Design a versioned envelope containing:

* format version
* algorithm
* key ID
* IV or nonce
* authentication tag
* AAD strategy
* plaintext hash
* ciphertext hash where useful
* chunking mode
* chunk size
* creation timestamp

Support:

* async key resolver
* primary key
* historical keys
* key rotation
* re-encryption
* key revocation
* key-health diagnostics
* mount-specific keys
* tenant-specific keys
* no secrets in metadata
* no secrets in logs
* zeroization where practical

Evaluate authenticated chunked encryption for range-readable encrypted objects.

Do not change the current ciphertext format without:

* format detection
* backward decryption
* migration tooling
* compatibility tests

Document that whole-object GCM encryption cannot safely provide arbitrary plaintext range reads without a chunked format.

# 20. Integrity and Verification

Support end-to-end integrity verification.

Use available provider checksums appropriately:

* SHA-256
* CRC32C where required
* content MD5 only where the protocol requires it
* provider-native checksum headers
* multipart checksum behavior

Do not assume an ETag is a content hash.

Provide APIs such as:

```js
await Storage.verify(uri);
await Storage.verify(uri, {
  expectedSha256,
});
```

Support:

* verify while reading
* verify after transfer
* metadata versus object comparison
* corruption error
* optional scheduled verification
* bounded verification jobs
* repair workflows

# 21. Security Hardening

Perform a threat model and implement defenses for:

## Paths and URIs

* traversal
* encoded traversal
* double encoding
* null bytes
* backslashes
* alternate separators
* Unicode normalization
* control characters
* invalid schemes
* mount confusion
* scheme/mount mismatch
* absolute local paths
* device paths
* reserved Windows names
* excessively long paths
* excessively deep paths

## Local filesystem

* symlink traversal
* symlink swap races
* hard-link surprises
* TOCTOU
* unsafe temporary files
* unsafe file modes
* unsafe public links
* recursive delete safeguards
* deleting a mount root
* moving outside a mount
* link-target replacement

## Remote drivers

* SSRF
* DNS rebinding
* private-address access
* redirect abuse
* insecure TLS
* custom endpoint abuse
* Host-header confusion
* signed URL leakage
* credential leakage
* oversized headers
* oversized XML
* malformed XML
* XML entities
* decompression bombs
* endless response streams
* slowloris responses

## Metadata

* prototype pollution
* unsafe getters
* oversized values
* high-cardinality tags
* unauthorized ACL replacement
* tenant escape
* owner impersonation

Production must fail closed where security context is required.

# 22. Credentials and Cloud Authentication

Create a consistent asynchronous credential-provider contract.

Support concepts such as:

```js
{
  accessKeyId,
  secretAccessKey,
  sessionToken,
  expiresAt,
}
```

The contract should support:

* environment credentials
* configuration credentials
* injected secret resolver
* expiring credentials
* refresh
* refresh deduplication
* clock skew
* failure caching with bounded duration
* explicit close
* redacted inspection

Preserve existing direct credential configuration.

Do not expose credentials through:

* config snapshots
* health
* diagnostics
* metrics
* events
* errors
* presign return metadata

# 23. Authorization, Access, Tenancy, and Quotas

Integrate cleanly with RawNode Auth and Access.

Define abilities such as:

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
fs.mount.inspect
fs.mount.manage
```

Support:

* tenant
* workspace
* actor
* roles
* permissions
* object owner
* mount policy
* path policy
* content-type policy
* object-size policy
* operation policy
* time-based policy

Add quota support for:

* bytes per tenant
* object count per tenant
* object size
* concurrent uploads
* pending multipart bytes
* bandwidth budget
* operation rate

Quota enforcement must be race-aware.

Do not rely solely on a cached count when strict enforcement is required.

Tenant path derivation must be collision-resistant. Sanitizing two different tenant identifiers into the same directory must not merge their data.

# 24. Fluent Developer Experience

Preserve direct RNFS methods and add fluent APIs as optional layers.

Evaluate an API similar to:

```js
const privateDisk = Storage.disk('private');

await privateDisk.put('users/42/avatar.jpg', stream, {
  contentType: 'image/jpeg',
});

const file = Storage
  .disk('s3')
  .file('reports/2026/annual.pdf');

await file
  .forTenant('acme')
  .ownedBy(user.id)
  .tag('report')
  .contentType('application/pdf')
  .encrypt()
  .put(stream);

const stream = await file.read();

const url = await file.temporaryUrl({
  expiresIn: '15m',
});
```

Also consider:

```js
Storage.forTenant('acme').disk('private')
Storage.disk('s3').prefix('reports/2026')
Storage.from(source).to(destination)
Storage.batch(operations)
Storage.inspect(uri)
Storage.capabilities('s3')
```

These examples are illustrative.

Derive the final API from the actual module architecture.

Requirements:

* immutable or safely reusable builders
* no hidden execution
* no unbounded buffering
* no method-name ambiguity
* full `AbortSignal` support
* typed results
* helpful errors
* JSDoc autocomplete
* no breaking changes to current methods

# 25. Public and Private Asset Delivery

Strengthen public/private storage integration.

Support:

* public URL generation
* storage links
* relative links
* copy fallback
* idempotent link creation
* link inspection
* link repair
* safe unlink
* cross-platform behavior
* public/private visibility
* CDN base URLs
* cache-control metadata
* content disposition

Add optional RawNode HTTP integration for:

* streaming downloads
* conditional GET
* ETag
* Last-Modified
* range requests
* `If-Range`
* content disposition
* secure private downloads
* direct-to-cloud uploads
* presigned upload forms
* download cancellation

Do not buffer complete objects in HTTP controllers.

# 26. Composite Mounts

Evaluate—not blindly implement—advanced mount types:

* mirror
* fallback
* read-through cache
* replicated
* overlay
* sharded by key
* content-addressed
* immutable archive

For each proposed composite mount, define:

* read semantics
* write semantics
* consistency
* failure behavior
* repair behavior
* metadata ownership
* deletion behavior
* observability
* supported capabilities

Do not add a composite driver unless its guarantees are testable and understandable.

A mirror write that succeeds on one target and fails on another must return a partial-failure state and schedule or expose repair.

# 27. Cache and CDN Integration

Integrate with RawNode Cache where it produces real value.

Possible cache targets:

* metadata
* stat responses
* existence checks
* public URL generation
* provider capability discovery
* credential metadata
* small immutable objects

Requirements:

* explicit cache keys
* tenant isolation
* bounded size
* TTL
* invalidation
* negative-cache limits
* no caching of authorization decisions across unsafe contexts
* no caching of secrets
* no stale overwrite after mutation
* metrics

Support conditional reads before downloading full content.

# 28. Events, Audit, and Outbox

Define a stable RNFS event contract.

Potential events include:

```text
fs:operation:queued
fs:operation:start
fs:operation:progress
fs:operation:retry
fs:operation:success
fs:operation:error
fs:operation:cancelled
fs:object:written
fs:object:removed
fs:object:copied
fs:object:moved
fs:metadata:drift
fs:reconciliation:required
fs:multipart:created
fs:multipart:completed
fs:multipart:aborted
fs:quota:rejected
fs:integrity:failed
fs:mount:degraded
```

Events must:

* have versioned payloads
* include operation ID
* avoid secrets
* avoid full object contents
* avoid unbounded metadata
* have documented delivery guarantees
* distinguish pre-commit from post-commit events

For durable domain events, use an outbox or clearly state that an event is best effort.

Audit logging should support:

* bounded queue
* backpressure policy
* rotation
* retention
* redaction
* actor
* tenant
* operation
* outcome
* object identity
* optional tamper-evident chaining
* deterministic shutdown flush

Audit failure policy must be configurable for compliance-sensitive deployments.

# 29. Metrics, Health, and Diagnostics

Extend current metrics without introducing high-cardinality labels.

Track:

```text
rnfs_operations_total
rnfs_operation_duration_ms
rnfs_operation_queue_wait_ms
rnfs_bytes_read_total
rnfs_bytes_written_total
rnfs_active_operations
rnfs_pending_operations
rnfs_retries_total
rnfs_timeouts_total
rnfs_cancellations_total
rnfs_integrity_failures_total
rnfs_partial_failures_total
rnfs_metadata_drift_total
rnfs_reconciliation_pending
rnfs_multipart_active
rnfs_multipart_bytes_pending
rnfs_transfer_active
rnfs_quota_rejections_total
rnfs_driver_errors_total
rnfs_audit_queue_depth
```

Metrics must not label by:

* full URI
* object key
* user ID
* tenant ID by default
* credential identifier
* presigned URL

Health should distinguish:

```text
live
ready
degraded
unavailable
misconfigured
read-only
standby
```

Health probes must:

* use dedicated probe objects
* clean them up
* have deadlines
* avoid destructive behavior
* avoid leaking objects
* not auto-run during finite console commands unless explicitly requested

Diagnostics must redact all credentials and signed URLs.

# 30. Provider and Lifecycle Integration

The canonical provider must clearly separate:

```text
register
init
boot
background start
ready
teardown
```

Requirements:

* binding services must not perform I/O
* resolving the FS service must not unexpectedly start background work
* driver initialization must be idempotent
* close must be idempotent
* partial boot must roll back owned resources
* background health timers must be invocation-aware
* timers must be unref’d where appropriate
* finite console commands must not leave active handles
* shutdown must flush audit data and close metadata/driver resources
* provider aliases must resolve to one canonical instance
* duplicate provider registration must not create duplicate RNFS engines

Respect RawNode’s invocation lifecycle policy.

No `fs:*` diagnostic or maintenance command should start:

* HTTP
* WebSocket
* TCP
* UDP
* Unified Server
* filesystem watchers
* health heartbeat timers
* multipart cleanup workers
* transfer workers

unless that command explicitly owns such a long-running process.

# 31. Console and Operational Tooling

Upgrade the standalone and framework CLI into a coherent operational surface.

Consider commands such as:

```bash
node raw fs:doctor
node raw fs:config
node raw fs:mounts
node raw fs:capabilities
node raw fs:stat <uri>
node raw fs:list <uri>
node raw fs:copy <source> <destination>
node raw fs:move <source> <destination>
node raw fs:remove <uri>
node raw fs:verify <uri>
node raw fs:search
node raw fs:link
node raw fs:unlink
node raw fs:links
node raw fs:multipart:list
node raw fs:multipart:inspect <id>
node raw fs:multipart:abort <id>
node raw fs:transfer:resume <id>
node raw fs:reconcile
node raw fs:repair
node raw fs:keys:inspect
node raw fs:keys:rotate
node raw fs:benchmark
```

Destructive commands must support:

* confirmation
* `--force`
* environment restrictions
* dry-run
* operation summary
* audit
* machine-readable output

All commands must support appropriate combinations of:

```text
--json
--jsonl
--quiet
--verbose
--tenant
--mount
--timeout
--dry-run
--force
```

Machine output must contain no logger noise or unrelated lifecycle output.

# 32. Package Surface and Types

Create a stable package export map for surfaces such as:

```text
rawnode-fs
rawnode-fs/core
rawnode-fs/drivers
rawnode-fs/metadata
rawnode-fs/security
rawnode-fs/observability
rawnode-fs/integrations
rawnode-fs/testing
rawnode-fs/console
rawnode-fs/config
```

Preserve existing import aliases.

Provide complete declarations and JSDoc for:

* RNFS
* storage manager
* disk
* file handle
* operation context
* operation result
* driver contract
* capabilities
* metadata adapters
* policies
* encryption
* multipart sessions
* transfer engine
* health
* metrics
* errors
* configuration

Add strict NodeNext type-consumer tests.

Do not expose an API in declarations that does not exist at runtime.

# 33. Testing Requirements

Use `node:test`, existing RawNode Test utilities, and first-party fakes only.

Do not install cloud emulators or third-party test libraries.

## Compatibility tests

Verify every existing:

* export
* method
* driver alias
* return shape
* error code
* URI shape
* configuration key
* helper
* facade
* environment variable

## Driver conformance

Run one reusable suite against every driver for supported capabilities.

Use local first-party HTTP test servers to emulate:

* S3
* S3-compatible providers
* GCS
* Azure Blob
* WebDAV
* read-only HTTP

The fake servers should simulate:

* success
* throttling
* timeout
* disconnect
* partial body
* malformed XML
* invalid signature
* stale ETag
* conditional failure
* redirect
* slow stream
* oversized response
* dropped connection after write

Live provider tests may be environment-gated but must never be required for the default test suite.

## Streaming tests

Test:

* slow source
* slow destination
* source failure
* destination failure
* abort mid-stream
* byte limit
* hash verification
* encryption
* empty stream
* large stream
* non-rewindable stream
* backpressure
* cleanup

## Consistency tests

Test failures at every boundary:

1. object write fails
2. object succeeds and metadata fails
3. metadata succeeds and audit fails
4. copy succeeds and verification fails
5. move copy succeeds and delete fails
6. delete succeeds and metadata removal fails
7. multipart completes and session persistence fails
8. event dispatch fails after commit
9. process closes during transfer

Assert exact final state and reconciliation behavior.

## Security tests

Test:

* traversal
* double-encoded traversal
* null bytes
* Unicode separators
* Windows reserved paths
* symlink swap
* mount-root deletion
* SSRF
* DNS rebinding
* private IP redirect
* insecure TLS
* malicious XML
* XML entity declarations
* prototype pollution
* oversized metadata
* tenant path collision
* unauthorized presign
* signed URL redaction
* quota race

## Lifecycle tests

Test:

* repeated init
* repeated close
* partial init rollback
* finite console execution
* no active handles
* no leaked timers
* no leaked sockets
* no leaked file descriptors
* no duplicated event listeners
* no `MaxListenersExceededWarning`

# 34. Fuzz and Property Testing

Build first-party seeded fuzzers for:

* URI parsing
* path normalization
* range parsing
* XML parsing
* S3 canonical request generation
* signed query generation
* metadata normalization
* policy matching
* cross-driver transfer plans
* operation cancellation

Properties should include:

* normalized paths never escape the mount
* parse/serialize round trips
* equivalent URIs canonicalize identically
* invalid encodings fail closed
* generated signatures are deterministic
* cancellation always settles
* cleanup is idempotent
* no secret appears in serialized diagnostics

# 35. Performance Validation

Create reproducible benchmarks for:

* small-file write
* small-file read
* large streaming write
* large streaming read
* range read
* encrypted write
* encrypted read
* metadata lookup
* listing
* concurrent listing
* cross-driver copy
* multipart upload
* presign generation
* policy authorization
* URI parsing
* operation-pipeline overhead

Measure:

* throughput
* latency
* p50
* p95
* p99
* memory
* event-loop delay
* CPU
* open handles
* bytes buffered
* queue wait

Compare local RNFS operations with direct Node `fs/promises` and Node streams using equivalent durability guarantees.

Do not compare an fsync-enabled RNFS write with a non-fsync baseline without disclosing the difference.

Do not claim superiority without reproducible results.

# 36. Prioritization

Classify every proposed change as:

* P0 correctness or data-loss prevention
* P0 security
* P1 production reliability
* P1 compatibility/canonicalization
* P1 observability
* P2 developer experience
* P2 operational tooling
* P3 advanced capability
* intentionally rejected

For every item include:

* current behavior
* risk
* proposed change
* compatibility impact
* complexity
* expected benefit
* test strategy
* rollout phase

Do not treat every possible feature as mandatory.

Reject features whose complexity or semantics do not justify inclusion.

# 37. Phased Implementation

Organize the upgrade into independently releasable phases.

## Phase 0 — Baseline and canonicalization

* identify canonical files
* compatibility manifest
* source checks
* import checks
* provider consolidation
* driver capability inventory
* golden behavioral tests

## Phase 1 — Operation correctness

* operation context
* execution pipeline
* error taxonomy
* deadlines
* cancellation
* admission control
* capability enforcement

## Phase 2 — Consistency and reliability

* metadata revisions
* conditional operations
* operation journal
* reconciliation
* retry safety
* delivery states
* partial-failure reporting

## Phase 3 — Transfer and multipart

* upload sessions
* resumable multipart
* transfer engine
* checkpoints
* verification
* compensation

## Phase 4 — Security and governance

* path hardening
* SSRF protection
* credential providers
* encryption format
* key rotation
* tenancy
* Access integration
* quotas
* audit hardening

## Phase 5 — Developer and operator experience

* fluent file handles
* batch API
* HTTP integration
* CLI
* diagnostics
* types
* documentation

## Phase 6 — Optional advanced storage

* mirror
* fallback
* read-through
* replication
* immutable archive
* content-addressed storage

Do not deliver incomplete fragments from many phases at once.

Every completed phase must compile, pass tests, preserve compatibility, and leave no placeholders.

# 38. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Current Public and Behavioral Contract**
3. **Current Capability Matrix**
4. **Confirmed Defects, Risks, and Test Gaps**
5. **Prioritized Improvement Matrix**
6. **Architecture Decisions**
7. **Complete Proposed Directory Structure**
8. **Canonical Operation and Result Model**
9. **Driver and Capability Architecture**
10. **Streaming, Backpressure, and Admission Control**
11. **Atomicity, Consistency, and Reconciliation**
12. **Retry, Deadline, Cancellation, and Delivery Semantics**
13. **Multipart and Transfer Architecture**
14. **Metadata, Search, and RawMongo Design**
15. **Encryption, Integrity, and Key Management**
16. **Security Threat Model and Hardening**
17. **Authorization, Tenancy, and Quotas**
18. **Fluent Storage API and Developer Experience**
19. **Public Assets, Links, HTTP, and CDN Integration**
20. **Events, Audit, Metrics, Health, and Diagnostics**
21. **Provider, Lifecycle, and Console Integration**
22. **Package Exports, Types, and Documentation**
23. **Complete Implementation**
24. **Complete Tests and Fuzz Harnesses**
25. **Benchmarks and Validation**
26. **Migration and Backward Compatibility**
27. **Run and Verification Procedure**
28. **Final Acceptance Checklist**

Do not begin with code.

First demonstrate a correct understanding of the current module.

# 39. Mandatory Code-Change Protocol

For every modification to an existing file, use exactly:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact existing source copied from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete production-ready implementation
```

For every new file, use exactly:

**File**: `path/to/new/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready file
```

Never use line numbers.

Never use approximate placement instructions.

Every existing-file anchor must match the latest uploaded source exactly.

Do not use placeholders such as:

```js
// existing implementation
// omitted for brevity
// add logic here
// TODO
```

Every payload must be complete.

# 40. Overlay Deliverable

When practical, produce an additive upgrade overlay:

```text
rawnode-fs-enterprise-upgrade/
├── src/
├── config/
├── database/
├── tests/
├── benchmarks/
├── tools/
├── types/
├── docs/
├── install.mjs
├── rollback.mjs
├── MANIFEST.json
└── README.md
```

The installer must support:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

Requirements:

* dry-run by default
* backups before modification
* exact manifest
* checksums
* conflict detection
* no overwrite without `--apply`
* syntax verification
* import verification
* test execution
* rollback
* no external dependencies

# 41. Final Acceptance Criteria

The upgrade is complete only when all of the following are true:

1. Every current public export still resolves.
2. Every current direct RNFS method still works.
3. Existing URI formats remain valid.
4. Existing configuration remains valid.
5. Existing driver aliases remain valid.
6. Existing local, memory, S3, GCS, Azure, WebDAV, and HTTP behavior remains available.
7. One canonical RNFS provider implementation exists.
8. Framework aliases resolve to one RNFS instance.
9. Driver capabilities are explicit and testable.
10. Unsupported operations fail predictably.
11. Object-store semantics are not misrepresented as POSIX semantics.
12. All operations carry a stable operation context.
13. All blocking operations support cancellation and deadlines.
14. Operation concurrency and queued bytes are bounded.
15. Stream backpressure is preserved.
16. Large objects are not buffered by default.
17. Retry behavior is bounded and safe.
18. Ambiguous writes are not blindly retried.
19. Delivery state is exposed for partial or unknown outcomes.
20. Local writes remain crash-safe to the documented level.
21. Conditional operations use native provider preconditions where available.
22. Metadata drift is detectable.
23. Partial commits produce reconciliation records.
24. Cross-driver move does not falsely claim atomicity.
25. Multipart uploads can resume safely.
26. Stale multipart sessions can be inspected and cleaned.
27. Transfer jobs support progress, cancellation, and verification.
28. Metadata searches are bounded and cursor-based.
29. RawMongo metadata has appropriate indexes.
30. Metadata updates support optimistic concurrency.
31. Encryption remains backward compatible.
32. Keys can rotate without data loss.
33. Integrity verification is available.
34. ETags are not universally treated as content hashes.
35. Traversal and encoded traversal fail closed.
36. Symlink and mount-escape defenses are tested.
37. HTTP and WebDAV mounts are SSRF-hardened.
38. XML parsing is bounded and safe.
39. Credentials never appear in logs or diagnostics.
40. Presigned URLs are policy-controlled and redacted.
41. Tenant namespaces cannot collide.
42. Authorization fails closed in production.
43. Quotas are enforceable.
44. Public/private visibility remains coherent.
45. Storage links are safe and idempotent.
46. Fluent APIs are additive.
47. Convenience reads require explicit memory limits.
48. Batch operations use bounded concurrency.
49. Events have versioned, redacted payloads.
50. Durable post-commit events use an outbox or documented equivalent.
51. Audit logging has bounded backpressure behavior.
52. Metrics avoid high-cardinality object labels.
53. Health reports distinguish ready, degraded, and unavailable mounts.
54. Health probes clean up their objects.
55. Background work respects invocation lifecycle policy.
56. Finite FS commands start no server or background worker.
57. Finite FS commands leave no active handles.
58. Shutdown is idempotent.
59. No listener, timer, stream, descriptor, socket, or worker leak remains.
60. Machine-readable CLI output is valid.
61. Type declarations match runtime behavior.
62. Driver-conformance tests pass.
63. Security tests pass.
64. Fault-injection tests pass.
65. Compatibility tests pass.
66. Source and import checks pass.
67. Benchmarks are reproducible.
68. Performance claims are evidence-based.
69. No external dependency is introduced.
70. No current working feature is broken.

The final result should make RNFS feel as elegant and approachable as Laravel Storage while providing much stronger streaming, driver, consistency, security, observability, multi-cloud, and operational capabilities—entirely through primitive Node.js and the RawNode ecosystem.
