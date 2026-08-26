# RNFS API-to-Example Index

This index maps the current v3.0.1 public runtime to the numbered, executable cookbook examples. A method is considered covered only when an included example invokes it directly or verifies the exact delegation layer.

## Direct `RNFS` engine

| Method | Examples |
|---|---|
| `mount` | 4, 16 |
| `init` | 2, 9 |
| `close` | 2, 61 |
| `read` | 6, 15, 26 |
| `write` | 2, 5, 25, 30 |
| `append` | 13 |
| `copy` | 31, 32 |
| `move` | 33 |
| `remove` | 2, 13 |
| `mkdir` | 13 |
| `exists` | 2, 13 |
| `stat` | 2, 13 |
| `list` | 14 |
| `presign` | 27, 28 |
| `setMetadata` | 19 |
| `getMetadata` | 19 |
| `search` | 20, 21 |
| `setPermissions` | 22 |
| `getPermissions` | 22 |
| `checkAccess` | 22, 23 |
| `createMultipart` | 29 |
| `uploadPart` | 29 |
| `completeMultipart` | 29 |
| `abortMultipart` | 29 |
| `verify` | 18, 32 |
| `getBuffer` | 7 |
| `getText` | 7 |
| `capabilities` | 16, 41–48 |
| `snapshotMetrics` | 51 |
| `prometheusMetrics` | 51 |
| `executionSnapshot` | 37, 53 |
| `reconciliationStatus` | 34 |
| `health` | 52 |

## `RawNodeStorageManager`

| Method | Examples |
|---|---|
| `engine` | 8 |
| `config` | 9, 11 |
| `defaultDisk` | 11 |
| `mountUri` | 8, 10 |
| `disk` | 10, 11 |
| `forTenant` | 12 |
| `read` | 8, 10 |
| `get` | 8, 10 |
| `write` | 8, 10 |
| `put` | 8, 10 |
| `append` | 13 |
| `copy` | 31 |
| `move` | 33 |
| `remove` | 13 |
| `delete` | 13 |
| `mkdir` | 13 |
| `exists` | 13 |
| `stat` | 13 |
| `list` | 14 |
| `presign` | 27 |
| `temporaryUrl` | 27 |
| `setMetadata` | 19 |
| `getMetadata` | 19 |
| `search` | 20 |
| `searchPage` | 20 |
| `verify` | 18 |
| `getBuffer` | 7 |
| `getText` | 7 |
| `capabilities` | 16 |
| `execution` | 53 |
| `reconciliation` | 34 |
| `metrics` | 51 |
| `health` | 52 |

## `RawNodeStorageDisk`

| Method | Examples |
|---|---|
| `uri` | 10, 12 |
| `read / get` | 10 |
| `write / put` | 10 |
| `append` | 13 |
| `remove` | 13 |
| `delete` | 13 |
| `mkdir` | 13 |
| `exists` | 13 |
| `stat` | 13 |
| `list` | 14 |
| `presign` | 27 |
| `temporaryUrl` | 27 |
| `setMetadata` | 19 |
| `getMetadata` | 19 |
| `copy` | 31 |
| `move` | 33 |
| `verify` | 18 |
| `getBuffer` | 7 |
| `getText` | 7 |
| `capabilities` | 16 |

## `RawNodeTenantStorageManager`

| Method | Examples |
|---|---|
| `disk(name)` | 12; Complete Enterprise Storage Vault |

## Package subpaths

| Import | Examples |
|---|---|
| `rawnode-fs` | 1–61 |
| `rawnode-fs/provider` | 9 |
| `rawnode-fs/drivers` | 16, 41–48, 60 |
| `rawnode-fs/contracts` | 16, 38 |
| `rawnode-fs/operation` | 35–38, 53 |
| `rawnode-fs/metadata` | 19–21 |
| `rawnode-fs/security` | 22, 39, 40, 48 |
| `rawnode-fs/observability` | 49–53 |
| `rawnode-fs/consistency` | 34 |
| `rawnode-fs/http` | 46–48 |
| `rawnode-fs/testing` | 58–60 |
| `rawnode-fs/config` | 9, 11, 24, 41–48 |
| `rawnode-fs/drivers/HttpReadOnlyDriver.js` | 47 |
| `rawnode-fs/drivers/HttpReadonlyDriver.js` | 47 |
| `rawnode-fs/package.json` | 1 |

## Compatibility aliases and framework bindings

| Surface | Resolves to | Examples |
|---|---|---|
| `fs`, `rnfs`, `RNFS`, `filesystem`, `FileSystem` | One canonical RNFS engine | 1, 9 |
| `storage`, `storage.manager`, `Storage`, `files`, `Files` | One canonical Storage manager | 1, 8, 9 |
| `app.fs()` | Canonical engine | 9 |
| `app.storage()` | Canonical manager | 9 |
| `app.disk(name)` | Named disk | 9, 10 |
| `Storage` facade | `storage` binding | 9, 10 |
| `Files` facade | `storage` binding | 9 |
| `FileSystem` facade | `fs` binding | 9 |

## Drivers

| Driver family | Examples |
|---|---|
| Local | 2, 41, 59 |
| Memory | 3, 58 |
| S3 | 42 |
| S3-compatible provider aliases | 43 |
| GCS | 44 |
| Azure Blob | 45 |
| WebDAV | 46 |
| HTTP/HTTPS/CDN read-only | 47 |
| Application multipart driver | 29, 60 |

## Cross-cutting contracts

| Contract | Examples |
|---|---|
| URI normalization and traversal defense | 4 |
| Streams and backpressure | 5, 6, 25, 26, 30, 32 |
| Bounded reads and listings | 7, 14, 20 |
| Conditional writes | 17 |
| Integrity | 18, 32 |
| RawMongo metadata | 21 |
| Policy/Auth/Access | 22, 23 |
| Encryption/key resolution | 39, 40 |
| Delivery state | 38 |
| Partial commit and reconciliation | 33, 34 |
| Deadlines/cancellation | 36 |
| Admission control | 37 |
| Audit/events/metrics/health | 49–53 |
| Standalone/framework console | 54, 55 |
| Faker integration | 56, 57 |
| Driver conformance and shutdown | 60, 61 |

## Coverage rule

The package test `tests/api-index.test.mjs` reflects the current prototypes and fails when a public method loses its mapping. New public methods therefore require a new or expanded executable example and an index update.
