# Changelog

## 3.0.1 — Portable package path fix

### Fixed

- Removed the case-colliding `HttpReadOnlyDriver.js` / `HttpReadonlyDriver.js` file pair that cannot coexist on default macOS and Windows filesystems.
- Kept `HttpReadonlyDriver.js` as the single physical implementation while preserving both `HttpReadonlyDriver` and `HttpReadOnlyDriver` named exports.
- Added explicit package and internal-import aliases for both historical spellings without duplicating physical files.
- Added case-fold and Unicode-normalization collision checks to source validation, tests, release packaging, and installer preflight.

## 3.0.0 — Enterprise execution foundation

### Added

- Explicit, immutable driver capability descriptors and stable unsupported-operation errors.
- Immutable operation contexts with parent/child identity, correlation, cancellation, deadlines, delivery state, and redacted serialization.
- Bounded admission control for concurrent operations, queued operations, in-flight bytes, and queued bytes.
- Operation execution metrics, versioned events, stream-lifetime tracking, and observability isolation.
- Partial-commit errors and reconciliation records for object/metadata finalization failures.
- Bounded metadata adapters with cursor pagination, optimistic metadata revisions, batch methods, health, and RawMongo indexes.
- SSRF/DNS-pinning policy, bounded XML parsing, stronger URI/path validation, and local symlink defenses.
- Bounded audit queue with overflow policy, redaction, optional fsync, and tamper-evident hash chaining.
- `verify`, bounded `getBuffer`/`getText`, capability, execution, reconciliation, and richer health APIs.
- Strict NodeNext declarations, package subpaths, compatibility probes, fuzz tests, fault-injection tests, and reproducible benchmarks.

### Changed

- `src/fs/RNFSServiceProvider.js` is canonical; Foundation provider files now re-export it.
- `Storage` resolves the storage manager; `FileSystem` resolves the RNFS engine.
- HTTP/CDN drivers explicitly report read-only capability state.
- Ambiguous streamed mutations are not automatically retried.
- Encrypted append is rejected for the legacy whole-object AES-GCM format rather than producing corrupt ciphertext.

### Fixed

- Linux case-sensitive import failure between `HttpReadOnlyDriver.js` and `HttpReadonlyDriver.js`.
- Read operation accounting completing before the returned stream settled.
- Local `ifNoneMatch: '*'` being ignored.
- Metadata projection/cursor failures and unbounded RawMongo `toArray()` behavior.
- Deadline promises that could remain unresolved after unref'ed operational timers.
- Stale hashes after append and metadata/finalization failures being reported as ordinary success.
