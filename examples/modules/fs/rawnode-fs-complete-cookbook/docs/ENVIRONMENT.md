# RawNode FS Environment and Dotenv Handbook

## Source ownership

The environment block used by this cookbook contains two independent namespaces:

| Namespace | Owner | Purpose |
|---|---|---|
| `FAKER_*` | RawNode Faker | Deterministic synthetic records, uniqueness, cache, events, metrics, and generation-stream budgets. |
| `FS_*`, `FILESYSTEM_DISK` | RNFS / RawNode application integration | Storage mounts, limits, policies, metadata, encryption, observability, network policy, and public-link behavior. |

Faker is never imported by RNFS Core. Examples 56 and 57 compose the two modules at the application boundary: Faker produces a lazy record stream; RNFS stores the encoded records and assets. Removing Faker does not change the RNFS runtime or package dependencies.

## RawNode Dotenv precedence

The current RawNode Dotenv source planner loads files transactionally from lowest to highest precedence:

```text
bootstrap (.env)
    → fragments (.env.d/*)
    → environment (.env.<environment>)
    → local (.env.local)
    → environment-local (.env.<environment>.local)
    → secrets (.env.secrets.local)
    → process environment
```

Later layers override earlier layers. The process environment wins unless `processEnvPrecedence` is explicitly disabled. A practical split is:

```text
.env                         shared bootstrap defaults
.env.d/70-faker-fs.env       committed non-secret Faker/RNFS defaults
.env.production              committed production policy and sizing
.env.local                   workstation-only non-secret overrides
.env.production.local        host-specific production overrides
.env.secrets.local           uncommitted credentials and encryption keys
process environment          deployment control-plane override
```

Never duplicate a key across layers without a deliberate override reason. The source planner can report the winning file; use that report rather than guessing which assignment is active.

## Why cloud credentials belong in the secret layer

Provider credentials authorize mutations outside the application process. They must not be embedded in `config/filesystem.js`, examples, committed `.env` files, logs, diagnostics, manifests, or test fixtures. Place these only in `.env.secrets.local`, a protected process environment, or an application secret provider that binds `fs.keyResolver` and provider credentials before RNFS boot.

Secret-layer examples include:

```dotenv
FS_ENCRYPTION_KEY=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_SESSION_TOKEN=
DO_SPACES_KEY=
DO_SPACES_SECRET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
GCS_CLIENT_EMAIL=
GCS_PRIVATE_KEY=
AZURE_STORAGE_ACCOUNT_KEY=
WEBDAV_USERNAME=
WEBDAV_PASSWORD=
MINIO_ACCESS_KEY=
MINIO_SECRET_KEY=
```

The checked-in files intentionally leave values empty.

## Faker values

The supplied Faker values mean:

| Key | Meaning |
|---|---|
| `FAKER_LOCALE`, `FAKER_FALLBACK_LOCALE` | Primary and fallback data locales. |
| `FAKER_SEED`, `FAKER_MODE=deterministic` | Reproducible fixture sequence. The same seed and call order produce the same records. |
| `FAKER_ALLOW_SENSITIVE=false` | Blocks sensitive generators unless explicitly allowed. |
| `FAKER_SYNTHETIC_MARKERS=true` | Marks generated records as synthetic. |
| `FAKER_CACHE_*` | Bounds the in-process Faker cache by count, bytes, and TTL. |
| `FAKER_MEMO_PREFIX` | Namespace for optional memo integration. |
| `FAKER_UNIQUE_*` | Unique-value store, namespace, expiration, retry ceiling, and item ceiling. |
| `FAKER_METRICS*`, `FAKER_SLOW_MS` | Faker’s own metrics namespace and slow-operation threshold. |
| `FAKER_EVENT_HISTORY` | Bounded Faker event history. |
| `FAKER_STREAM_*` | Backpressure/high-water mark plus cooperative generation budget and per-slice record cap. |

None of these keys configures RNFS storage.

## RNFS public storage-link values

The three path/URL values are related but not interchangeable:

```dotenv
FS_LINK_STORAGE_SOURCE=public/storage
FS_LINK_STORAGE_TARGET=public/assets/images
FS_LINK_STORAGE_URL=/assets/images
```

- **Source** is the real filesystem directory where the RNFS `public` disk writes objects.
- **Target** is the browser-serving path created as a symlink or copy.
- **URL** is the HTTP path prefix emitted by application code. It is not a filesystem path and RNFS does not infer a web host from it.

For `products/p1/hero.svg`, the relationship is:

```text
RNFS URI:        local://public/products/p1/hero.svg
source file:     <app>/public/storage/products/p1/hero.svg
target file:     <app>/public/assets/images/products/p1/hero.svg
browser URL:     /assets/images/products/p1/hero.svg
```

## Relative symlink mode

With `FS_LINK_RELATIVE=true`, the symlink payload is computed relative to the target’s parent rather than storing an absolute machine path. The link therefore survives moving the entire application tree, provided the source and target keep the same relative relationship. RNFS resolves and validates both paths against the application root before mutation.

## Copy fallback

`FS_LINK_COPY_ON_UNSUPPORTED=true` allows the link command to copy the source tree when the operating system or host denies symlink creation. This is useful on locked-down shared hosting and some Windows policies.

Copy fallback is **not live synchronization**. Files written after the copy do not appear automatically in the target, deleted files may remain, and concurrent changes can diverge. Treat it as an explicit publication snapshot and rerun a controlled publish process when content changes. Production systems that require live publication should use a supported symlink, serve the RNFS source directory directly, or deploy through an explicit asset publication pipeline.

## Safe link lifecycle

The current framework command catalog is:

```text
storage:doctor {link}   aliases: fs:doctor, rnfs:doctor
storage:link {link}     aliases: fs:link, rnfs:link, storage:publish
storage:links {link}    aliases: fs:links, rnfs:links, storage:link-status
storage:unlink {link}   aliases: fs:unlink, rnfs:unlink
```

A safe workflow is:

```bash
# Inspect all filesystem and link prerequisites.
node raw storage:doctor storage --json

# Inspect current state without changing it.
node raw storage:links storage --json

# Create the configured link.
node raw storage:link storage

# Re-inspect target/source resolution.
node raw storage:links storage --json

# Remove only the managed link. This must not delete the source directory.
node raw storage:unlink storage
```

The standalone cookbook reproduces and verifies the command source in Example 55. Destructive target replacement requires explicit force/backup policy; paths outside the application root are rejected unless an operator deliberately opts into that risk.

## Diagnosing link failures

Check, in order:

1. The source resolves inside the application root.
2. The target resolves inside the application root.
3. `FS_LINK_CREATE_SOURCE=true` when the source may not exist yet.
4. The target does not contain an unrelated directory or file.
5. The process can create the target parent.
6. The platform permits symlinks.
7. Copy fallback is acceptable and enabled when symlinks are unavailable.
8. The configured URL matches the HTTP server’s static mount.

Never “fix” a link by recursively deleting an unknown target.

## Development profile

Use `env/.env.dev.example`. Development permits local/private roots, memory metadata, non-fsync writes, loopback HTTP, and deterministic Faker. It does not relax path traversal or null-byte protection.

## Test profile

Use `env/.env.test.example`. Tests default to memory storage and metadata, deterministic Faker, no file audit, no heartbeat, and temporary local roots where POSIX behavior is being tested. Tests still enforce byte limits, cancellation, policies, and cleanup.

## Production profile

Use `env/.env.production.example` plus an uncommitted secret layer. Production should use `FS_PROFILE=production`, fail-fast/strict configuration, default deny, hashed tenant paths, durable metadata, durable audit policy, encryption with a key resolver, explicit network allowlists, no HTTP redirects, and live provider conformance before deployment.

## Included environment artifacts

```text
env/.env.example
env/.env.dev.example
env/.env.test.example
env/.env.production.example
env/.env.secrets.local.example
```

All files are examples only. The package’s validation scans them for accidental literal secrets.
