# Enterprise Multi-Tenant Storage Vault

A production-oriented RawNode/RNFS application for private, encrypted, tenant-scoped objects.

## Features

- hashed tenant namespaces;
- local development, memory test, and S3/S3-compatible production mounts;
- RawMongo metadata and migration/index contract;
- AES-256-GCM objects with a key-ID resolver;
- conditional create-only writes;
- multipart create/upload/complete;
- private streamed reads and production presigned downloads;
- cross-driver archival with destination verification and `atomic: false`;
- default-deny policy plus application Auth/Access middleware;
- operation context, deadlines, cancellation, audit, events, metrics, health, execution, and reconciliation diagnostics;
- idempotent shutdown.

## Tree

```text
app/
├── Console/VaultDoctorCommand.js
├── Http/
│   ├── Controllers/
│   │   ├── VaultUploadController.js
│   │   ├── VaultDownloadController.js
│   │   └── VaultArchiveController.js
│   ├── Middleware/
│   │   ├── AuthenticateVaultUser.js
│   │   ├── AuthorizeVaultAction.js
│   │   └── ResolveTenant.js
│   └── Requests/VaultUploadRequest.js
├── Listeners/VaultStorageSubscriber.js
├── Providers/VaultServiceProvider.js
├── Security/VaultKeyResolver.js
└── Services/VaultStorageService.js
bootstrap/app.js
config/filesystem.js
database/migrations/20260731000000_create_rnfs_objects.js
routes/api.js
tests/multipart-archive.test.js
tests/policies-shutdown.test.js
tests/tenant-isolation.test.js
.env.example
```

## Run

From the cookbook root:

```bash
node --test applications/enterprise-storage-vault/tests/*.test.js
node examples/fs/enterprise-storage-vault/run.mjs
```

Expected: three passing integration tests and a wrapper result with `ok: true`. Tests use a multipart-capable memory extension, a memory archive, fake RawMongo, and deterministic keys; all are closed after each test.

## Production boundary

Supply bucket coordinates in the committed production configuration, credentials only in a higher-precedence secret layer, a real RawMongo client, an external key service through `fs.keyResolver`, protected diagnostics, durable reconciliation/outbox behavior, and live provider conformance. Cross-provider archive/move remains non-atomic.

## Validation status

The complete test profile is source-verified, test-verified, and executed. S3/S3-compatible, production RawMongo, external identity, and key-service deployments remain external validation requirements.
