# Changelog

## 2.0.0 — Enterprise convergence

### Added

- Canonical enterprise `ConfigKernel`, snapshot cell, immutable views, and copy-on-write transactions.
- Compatibility profiles: `compat`, `strict`, and `production`.
- Recursive schema compiler, schema registry, migrations, sensitive-path metadata, and generated declarations.
- Bounded worker validation with queue, byte, deadline, abort, and shutdown controls.
- HMAC-SHA-256 and Ed25519 patch key rings, envelope v2, base hash/version checks, expiry, sequence, and replay protection.
- Atomic nonce stores, distributed rollout coordination, and dry-run validation.
- Tamper-evident bounded audit history, bounded rollback history, and hash-verified rollback.
- Signed atomic last-known-good artifacts and recovery APIs.
- Secret provider registry with caching, stale-while-revalidate, and single-flight resolution.
- Trusted tenant resolution and request-local overlays.
- Structured errors, diagnostics, metrics, health snapshots, and Prometheus formatting.
- Environment audit, sanitization, schema generation, parser parity, and rotation diagnostics.
- Enterprise CLI, package subpaths, first-party declarations, manifest tooling, and installed-consumer tests.

### Fixed

- Namespace `has()` token lookup.
- Reload candidate publication and diff ordering.
- JavaScript config cache invalidation during reload.
- Duplicate advanced `loadSnapshot()` class method collision.
- Worker bootstrap, deadline, exit, and termination behavior.
- Atomic persistence through `FileHandle.sync()` and rename.
- Primitive secret redaction.
- Audit-chain field collisions.
- Create-time enterprise option loss.
- Secret-provider divergence between compatibility and kernel registries.
- Schema-free transaction cloning that defeated structural sharing.
- Duplicate initial history insertion.
- Production tenant configuration no longer boots without a trusted resolver.
- Retained non-public source syntax traps.

### Compatibility

- The callable default export and named `config` singleton remain.
- `compat` remains the default profile.
- Existing root export types are preserved, including the historical `HttpService` module object.
- Existing precedence, filename namespaces, array replacement, and opt-in runtime mutation remain under `compat`.
